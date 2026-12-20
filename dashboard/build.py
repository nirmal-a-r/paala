"""Export all 90 held-out nights. No live APIs, AWS account or credentials required."""
import csv

import json
from pathlib import Path
from importlib.metadata import version

import numpy as np
from aws_lambda_powertools import Logger, Metrics
from aws_lambda_powertools.metrics import MetricUnit
from engine import config, score, tonight_risk

log = Logger(service="paala-replay")
metrics = Metrics(namespace="Paala", service="paala-replay")
ROOT = Path(__file__).resolve().parents[1]


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def hourly(rec, susceptibility):
    cloud = score.effective_cloud(*(np.array(rec['cloud_' + k], float) for k in ('low', 'mid', 'high')))
    factor = (1 - cloud / 100) * score.wind_factor(np.array(rec['wind_ms'],float))
    surface = rec['t2m'] - factor * (config.SURFACE_COOLING_MAX_C + config.TERRAIN_EXTRA_MAX_C * susceptibility)
    return [[t[-5:], a, round(float(b), 1)] for t, a, b in zip(rec['time'],rec['t2m'],surface)]


def mesh():
    with np.load(next(ROOT.glob('**/static.npz'))) as data:
        # Keep the native MODIS grid cells around both locations, without extrapolation.
        sl = np.s_[5:26, 23:46]
        return dict(height=np.rint(data['z_mean'][sl]).astype(int).tolist(),
                    cold=np.round(data['susc_mean'][sl],3).tolist(),
                    fields=(data['field_rc']-[5,23]).tolist())


@metrics.log_metrics
def export(event, context):
    fields = read('backtest/cache/fields_used.json')
    report = read('backtest/results/dashboard.json')
    with (ROOT/'backtest/results/modis/nights.csv').open(encoding='utf8') as f:
        observations = {(row['field_id'],row['night']): row for row in csv.DictReader(f)
                        if row['winter'] == '2025-26'}
    nights = {}
    summary = dict(scored=0, caught=0, missed=0, falseAlarms=0, alerts=0)
    for field in fields:
        fid = field['field_id']
        for src in sorted((ROOT/'backtest/cache/forecast'/fid).glob('*.json')):
            date = src.stem
            if not '2025-12-01' <= date <= '2026-02-28':
                continue
            forecast = read(src)
            row = tonight_risk(field,date,forecasts=forecast,calibration=None)
            detail = row.pop('detail')
            row['hours'] = hourly(forecast['ecmwf_ifs'], field['terrain_susceptibility'])
            raw = detail['per_model']['ecmwf_ifs']['score']
            row['weight'] = score_weight(raw)
            obs = observations.get((fid,date))
            if obs:
                frost = bool(int(obs['frost_primary']))
                row['frozen'] = frost
                row['modis'] = float(obs['truth_tmin_c'])
                alert = row['decision']=='ALERT'
                summary['scored'] += 1
                summary['caught'] += int(alert and frost)
                summary['missed'] += int(not alert and frost)
                summary['falseAlarms'] += int(alert and not frost)
                summary['alerts'] += int(alert)
            nights.setdefault(date, []).append(row)
    check = report['detection_test'][0]
    if (len(nights)!=90 or any(len(rows)!=2 for rows in nights.values())
            or summary != dict(scored=report['validation']['scored_field_nights_test'],
                               caught=check['caught'], missed=check['missed'],
                               falseAlarms=check['false_alarms'], alerts=check['alerts'])):
        raise ValueError(f'Incomplete replay or published results differ: {summary}')
    saved = report['live_prediction']
    nights[saved['date']] = [read(f"predictions/{saved['date']}/{f['field_id']}.json") for f in fields]
    for name, count in summary.items():
        metrics.add_metric(name=name, unit=MetricUnit.Count, value=count)
    log.info("Held-out replay verified", extra=summary)
    return dict(nights=nights, fields=fields, grid=mesh(), summary=summary,
                tools=version("aws-lambda-powertools"), detection=report['detection_test'],
                costs=report['decision_test'], terrain=report['satellite_terrain_check'])


def score_weight(raw):
    from engine.decide import p_damage
    return p_damage(raw, None)[0]


if __name__ == '__main__':
    data = export({}, None)
    (ROOT/'dashboard/archive.js').write_text('window.PAALA='+json.dumps(data, allow_nan=False,
        separators=(',',':'))+';\n', encoding='utf8')
