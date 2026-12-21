# Paala (पाला = frost)

Paala helps potato growers in Nainital decide before dark whether frost protection is worth the cost.
The prototype compares two example fields 1.4 km apart using hourly forecasts, terrain and the cost of running a pump.
Built for WeMakeDevs x AWS Winter Hacks 2026.

**[Watch on YouTube](https://youtu.be/eleQuKFBviE) · [Read the Winter Hacks writeup and AI disclosure](docs/writeup.md) · [Download the MP4](https://github.com/nirmal-a-r/paala/raw/refs/heads/main/Paala-Demo.mp4)**

## Try the dashboard

Open [dashboard/index.html](dashboard/index.html) locally after downloading or cloning this repository.
The archived replay works offline. To make one portable file, run `python -m dashboard.pack Paala.html`
from the repository root and open the resulting file in a browser.

1. Start with the valley on 7 January 2026. Play the night and compare air temperature with the estimated surface temperature.
2. Change the protection cost from ₹200 to ₹1,500. The risk score stays at 51 while the decision changes.
3. Rotate the terrain, compare water coverage and cold-air pooling, then open a missed event in the winter report.
4. Try the Hindi alert. Speech depends on device support. The transcript works without a Hindi voice.

The replay uses **AWS Lambda Powertools for Python** locally for structured logging and metrics.
Terrain Tiles and ESA WorldCover on AWS Open Data supply elevation and land cover.
Cloud scheduling and automatic message delivery are outside the running dashboard.
The two landscapes are illustrations. The map uses measured elevation cells and a modelled pooling index.

## Reproduce the AWS replay

With Python 3.10 or newer, run these commands from the repository root. The cached replay needs no cloud credentials.

```bash
python -m pip install -r requirements-app.txt
python -m dashboard.build
```

The builder checks 180 field-nights against the [published report](backtest/results/RESULTS.md).
Powertools prints structured logs and local metrics for 128 usable observations, 5 alerts, 4 catches,
4 misses and 1 false alarm under the ₹200 scenario. The 52 missing observations are excluded.
For the browser tests, run `node --test tests/test_dashboard.cjs tests/test_winter.cjs` with Node.js 20 or newer.

## Repository layout

```
engine/        risk engine: forecast (Open-Meteo ECMWF + GFS), terrain (Terrain Tiles), score, decision
backtest/      pre-registered frost rules, backtest + calibration scripts, cached inputs, results tables
notebooks/     satellite check of the terrain step (NASA MODIS night surface temperature)
predictions/   saved engine outputs (real prediction for the night of 19 Dec 2026; replay/ = past nights re-run
               from archived forecasts, for demos)
docs/          submission writeup, technical appendix and video notes
tests/         offline engine tests
dashboard/     interactive field view, terrain, replay and portable HTML builder
```

## Run the engine

Python 3.10+ and numpy (see `requirements.txt`).

```bash
python -m pip install -r requirements.txt
python -m engine --brief                            # current forecast, needs internet
python -m pytest -q tests                           # offline tests
```

```python
from engine import tonight_risk
tonight_risk(field_row, "2026-12-19")   # one row of the Fields table -> one JSON per field per night
```

Details, sources and every constant (each labelled SOURCE or ASSUMPTION): [`engine/README.md`](engine/README.md),
[`engine/config.py`](engine/config.py). `engine/aws.py` holds a Lambda-style handler (the dashboard's local server,
`python -m dashboard.serve`, calls it for tonight's forecast) and DynamoDB conversions for a later cloud deployment;
see "Wiring into AWS" in [`engine/README.md`](engine/README.md).

## Validation

- Backtest rules were written before any data was downloaded: [`backtest/README.md`](backtest/README.md).
  Tables: [`backtest/results/RESULTS.md`](backtest/results/RESULTS.md). Re-run with
  `python -m backtest.fetch && python -m backtest.modis && python -m backtest.run --truth modis && python -m backtest.report`.
- Satellite check of the terrain step: [`notebooks/satellite.ipynb`](notebooks/satellite.ipynb),
  design in [`notebooks/README.md`](notebooks/README.md), map in `notebooks/satellite_map.png`.
- Technical appendix: [`docs/writeup_technical.md`](docs/writeup_technical.md).
- Dashboard data: `python -m backtest.export_dashboard` writes `backtest/results/dashboard.json` (only the rows to show).
- Demo nights: `python -m backtest.replay` re-runs the engine on archived forecasts of past nights into `predictions/replay/`.

Everything here is **proxy validation** with a small sample (8 frost events in the test winter). The engine output
says `"calibrated": false` because the fit winter had no freezing nights to calibrate on.

## Data sources

Open-Meteo (ECMWF IFS HRES, GFS, ERA5-Land archive) · Terrain Tiles and ESA WorldCover on AWS Open Data ·
NASA MODIS MYD11A1 / MYD10A1 via Microsoft Planetary Computer. Demo fields are illustrative locations, not real farms.
