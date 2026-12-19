# Paala (पाला = frost)

At 4 PM, Paala tells a hill farmer in Nainital, in Hindi, whether protecting the field from frost tonight is worth
what it costs. On most nights it says nothing. WeMakeDevs × AWS Winter Hacks 2026.

> This README covers the parts in the repo so far (risk engine, backtest, satellite check). The bot, infra and
> dashboard sections are added by their owners.

## Repository layout

```
engine/        risk engine: forecast (Open-Meteo ECMWF + GFS), terrain (Terrain Tiles), score, decision
backtest/      pre-registered frost rules, backtest + calibration scripts, cached inputs, results tables
notebooks/     satellite check of the terrain step (NASA MODIS night surface temperature)
predictions/   saved engine outputs (real prediction for the night of 19 Dec 2026; replay/ = past nights re-run
               from archived forecasts, for demos)
docs/          technical writeup section, 30 s technical video script
tests/         offline engine tests
bot/  data/  infra/  dashboard/   (other streams, added by their owners)
```

## Run the engine

Python 3.10+ and numpy (see `requirements.txt`).

```bash
python -m engine --date 2026-12-19 --brief          # both demo fields, prints the JSON contract
python -m pytest -q tests                           # offline tests
```

```python
from engine import tonight_risk
tonight_risk(field_row, "2026-12-19")   # one row of the Fields table -> one JSON per field per night
```

Details, sources and every constant (each labelled SOURCE or ASSUMPTION): [`engine/README.md`](engine/README.md),
[`engine/config.py`](engine/config.py). Lambda and DynamoDB wiring for the bot and scheduler: `engine/aws.py` and the
"For B and C" section of [`engine/README.md`](engine/README.md).

## Validation

- Backtest rules were written before any data was downloaded: [`backtest/README.md`](backtest/README.md).
  Tables: [`backtest/results/RESULTS.md`](backtest/results/RESULTS.md). Re-run with
  `python -m backtest.fetch && python -m backtest.modis && python -m backtest.run --truth modis && python -m backtest.report`.
- Satellite check of the terrain step: [`notebooks/satellite.ipynb`](notebooks/satellite.ipynb),
  design in [`notebooks/README.md`](notebooks/README.md), map in `notebooks/satellite_map.png`.
- Technical writeup section: [`docs/writeup_technical.md`](docs/writeup_technical.md).
- Dashboard data: `python -m backtest.export_dashboard` writes `backtest/results/dashboard.json` (only the rows to show).
- Demo nights: `python -m backtest.replay` re-runs the engine on archived forecasts of past nights into `predictions/replay/`.

Everything here is **proxy validation** with a small sample (8 frost events in the test winter). The engine output
says `"calibrated": false` because the fit winter had no freezing nights to calibrate on.

## Data sources

Open-Meteo (ECMWF IFS HRES, GFS, ERA5-Land archive) · Terrain Tiles and ESA WorldCover on AWS Open Data ·
NASA MODIS MYD11A1 / MYD10A1 via Microsoft Planetary Computer. Demo fields are illustrative locations, not real farms.
