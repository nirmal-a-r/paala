"""One clean JSON for the dashboard (Member C), built from the result files. No number is typed by hand.

  python -m backtest.export_dashboard     ->  backtest/results/dashboard.json

Why: results/modis/results.json also holds the calibrated variants ("paala", "forecast_only"), which are
empty because the fit winter had no frost nights. Reading those by mistake shows 0 caught. This file
keeps only the rows to show, with display labels, plus the satellite check, the latest live
predictions and the replayed demo nights.

Cost slider: ALERT when p_damage > C / (L x E). L and E are in "assumptions"; p_damage is per prediction.
"""
from __future__ import annotations

import datetime as dt
import glob
import json
import os
import sys

from .fetch import HERE, WINTERS, nights

ROOT = os.path.dirname(HERE)
RES = os.path.join(HERE, "results")
TEST = "2025-26"

LABELS = {
    "paala_uncalibrated": "Paala (surface cooling + terrain)",
    "forecast_only_uncalibrated": "Air-temperature forecast only, same scoring",
    "air_rule_t2m_le_0": "Simple air rule (forecast 2 m min ≤ 0 °C)",
    "district_warnings_incomplete": "District bulletin warnings (only the bulletins we checked)",
    "every_night": "Protect every night",
    "never": "Never protect",
}


def _load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def _brief(pred: dict) -> dict:
    return {k: v for k, v in pred.items() if k != "detail"}


def build() -> dict:
    r = _load(os.path.join(RES, "modis", "results.json"))
    era = _load(os.path.join(RES, "era5_land", "results.json"))
    sat = _load(os.path.join(ROOT, "notebooks", "satellite_results.json"))
    dw = _load(os.path.join(HERE, "district_warnings.json"))
    det, dec = r["detection"], r["decision"]
    n_frost = r["base_rate"][TEST]["primary"]

    detection = []
    for k in ("paala_uncalibrated", "forecast_only_uncalibrated"):
        for farmer in ("electric", "diesel"):
            detection.append({"method": LABELS[k], "key": k, "farmer": farmer, **det[k][farmer],
                              "roc_auc": round(det[k]["auc"], 2) if det[k]["auc"] is not None else None,
                              "roc_auc_95ci": det[k]["auc_95ci_bootstrap"]})
    for k in ("air_rule_t2m_le_0", "district_warnings_incomplete"):
        detection.append({"method": LABELS[k], "key": k, "farmer": "any", **det[k], "roc_auc": None, "roc_auc_95ci": None})

    decision = []
    for k in ("paala_uncalibrated", "forecast_only_uncalibrated", "air_rule", "district_warnings", "every_night", "never"):
        for farmer in ("electric", "diesel"):
            row = dec[f"{k}_{farmer}"]
            label = LABELS.get(k) or LABELS.get(f"{k}_t2m_le_0") or LABELS.get(f"{k}_incomplete")
            decision.append({"strategy": label, "key": k, "farmer": farmer, **row})

    warned_test = sorted({n for w in dw["warnings"] for n in w["nights"] if n in set(nights(TEST))})
    p_el, air = det["paala_uncalibrated"]["electric"], det["air_rule_t2m_le_0"]
    headline = (f"In winter {TEST} the district bulletins we checked warned on {len(warned_test)} nights. "
                f"Across the two demo fields Paala would have alerted on {p_el['alerts']} field-nights "
                f"(electric-pump farmer), catching {p_el['caught']} of the {n_frost} that froze in NASA's "
                f"MODIS satellite surface-temperature proxy (clear nights only); the simple air-temperature "
                f"rule caught {air['caught']}.")

    live_dirs = sorted(d for d in glob.glob(os.path.join(ROOT, "predictions", "20*")) if os.path.isdir(d))
    live = {}
    if live_dirs:
        latest = live_dirs[-1]
        live = {"date": os.path.basename(latest),
                "note": "live engine run (ECMWF + GFS); see RUN_INFO.txt in the same folder",
                "fields": [_brief(_load(p)) for p in sorted(glob.glob(os.path.join(latest, "*.json")))]}

    replays = []
    for p in sorted(glob.glob(os.path.join(ROOT, "predictions", "replay", "*", "*", "*.json"))):
        pump = os.path.basename(os.path.dirname(p))
        replays.append({"pump_type": pump, "file": os.path.relpath(p, ROOT).replace(os.sep, "/"), **_brief(_load(p))})

    return {
        "generated_utc": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "built_from": ["backtest/results/modis/results.json", "backtest/results/era5_land/results.json",
                       "notebooks/satellite_results.json", "predictions/"],
        "wording": "proxy validation; risk score; model-disagreement range; estimated benefit. "
                   "Never '70% chance' or 'proven to save crops'. p_damage is NOT calibrated (calibrated: false).",
        "assumptions": {"L_inr": r["assumptions"]["L_inr"], "E": r["assumptions"]["E"],
                        "C_inr": {k: v["C"] for k, v in r["assumptions"]["farmers"].items()},
                        "slider_rule": "ALERT when p_damage > C / (L × E); break_even = C / (L × E)",
                        "label": "L and E are assumptions; the cost table is a scenario, not savings"},
        "headline": headline,
        "validation": {
            "truth": r["truth"],
            "fit_winter": WINTERS["2024-25"], "test_winter": WINTERS[TEST],
            "scored_field_nights_test": r["n_field_nights"][TEST],
            "frost_field_nights_test": n_frost,
            "frost_field_nights_fit": r["base_rate"]["2024-25"]["primary"],
            "calibration": "not possible: the fit winter had no frost nights under the rule, so p_damage stays a "
                           "placeholder mapping fixed before any backtest data was downloaded",
            "era5_land_rule": f"ERA5-Land 2 m minimum ≤ 0 °C (the first pre-registered truth) found "
                              f"{era['base_rate']['2024-25']['primary']} and {era['base_rate'][TEST]['primary']} frost "
                              f"nights in the two winters, so it could not test anything (reported, not hidden)",
            "per_field_test": {f: {"nights": v["nights"], "frost_nights": v["frost_nights"],
                                   "paala_electric": v["detection"]["paala_uncalibrated"]["electric"]}
                               for f, v in r["per_field"].items()},
        },
        "detection_test": detection,
        "decision_test": decision,
        "control_nights_test": [{"group": g, **v} for g, v in r["controls"].items()],
        "candidate_dates": r["candidate_dates"],
        "satellite_terrain_check": {
            "map": "notebooks/satellite_map.png",
            "terrain_helps_beyond_elevation": sat["terrain_helps"],
            "test_rmse_c": {"weather_plus_elevation": sat["test_rmse_M0_c"], "plus_terrain": sat["test_rmse_M1_c"]},
            "rmse_diff_95ci_c": sat["rmse_diff_95ci"],
            "colder_c_per_0.1_susceptibility_clear_calm": sat["terrain_effect_c_per_0.1_susceptibility_clear_calm"],
            "pixels": sat["pixels"], "usable_nights": sat["usable_nights"],
            "label": "valley-zone check at 1 km; the two demo fields share neighbouring pixels (model demonstration)",
        },
        "live_prediction": live,
        "demo_replays": replays,
    }


def main() -> int:
    out = os.path.join(RES, "dashboard.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(build(), f, indent=2, ensure_ascii=False)
    print(f"wrote {os.path.relpath(out, ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
