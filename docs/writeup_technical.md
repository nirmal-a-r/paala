# Paala — technical section (engine, validation, honest limits)

*Member A section for the submission writeup. Every number below comes from files in this repo:
`predictions/`, `backtest/results/RESULTS.md`, `backtest/results/modis/results.json`, `notebooks/satellite_results.json`.*

## 1. The risk engine

`engine/` is a plain Python package (standard library + numpy) that runs unchanged in Lambda, in the bot and in the
backtest. `tonight_risk(field, run_date)` returns one JSON per field per night in the agreed contract.
Every constant lives in `engine/config.py`, labelled **SOURCE** or **ASSUMPTION**.

| Step | What it does | Source / status |
|---|---|---|
| Forecast | Hourly 2 m temperature, dew point, low/mid/high cloud, 10 m wind for 18:00–08:00 IST from **ECMWF IFS HRES 9 km** (primary) and **GFS** (second opinion), via Open-Meteo, downscaled to the field's elevation | ECMWF HRES is used because its archived 00 UTC runs exist from March 2024, so the live model is the backtested model |
| Surface cooling | Surface estimate = air − f × (3 °C + 2 °C × terrain), where f = (1 − effective cloud) × wind factor (full below 1 m/s, none above 4 m/s) | 3 °C: CSIRO grass-minimum study. Cloud/wind shape and 2 °C terrain term: assumptions |
| Terrain susceptibility (0–1) | From Terrain Tiles (AWS Open Data, ~17 m): how far the field sits below its 1 km surroundings (70%) and how flat it is (30%) | Cold-air drainage (Alberta Agriculture). Weights: assumptions, tested by satellite (section 4) |
| Damage temperature | Potato: −3 °C at leaf level | Lindstrom, Olson & Carter 1992, HortScience 27(3):244. Member B's `data/crop_thresholds.json` overrides it when present |
| Risk score (0–100) | 100 × (1 − e^(−D/8)), D = degree-hours of the surface estimate below (damage temperature + 2 °C) | Shape: assumption. Shown with the **model-disagreement range** (ECMWF vs GFS), not a confidence interval |
| Decision | ALERT when P × L × E > C; break-even = C ÷ (L × E) | L = ₹10,000, E = 0.5, C = ₹200 electric / ₹1,500 diesel are labelled assumptions |

`p_damage` comes from a **placeholder** score→probability mapping (fixed before any backtest data) and every output
says `"calibrated": false` (section 3 explains why). Reason codes (`clear_sky`, `calm_wind`, `low_terrain`, `dry_air`,
`cloudy`, `windy`, `below_break_even`) come from fixed cut-offs.

**Demo fields** (illustrative locations, not real farms), picked from Terrain Tiles + ESA WorldCover cropland pixels in
Nainital's hill zone: `valley-01` (29.39870, 79.63174, 1,651 m, 102 m below its surroundings, susceptibility 0.72) and
`slope-01` (29.38913, 79.62195, 1,836 m, 126 m above, susceptibility 0.10), 1.4 km apart.
Night of 19 Dec 2026: both QUIET (risk score 0); estimated surface minimum 0.8 °C in the valley vs 1.9 °C on the slope,
although the valley is 185 m lower.

## 2. Validation design (pre-registered)

The frost rule, methods and tables were committed to `backtest/README.md` **before** any backtest data was downloaded
(see git history). Forecasts: the archived ECMWF 00 UTC run of each night (05:30 IST, before the 4 PM alert).
Fit winter Dec 2024–Feb 2025, test winter Dec 2025–Feb 2026, both fields.

The first truth, ERA5-Land 2 m minimum ≤ 0 °C, found **zero** frost nights in both winters: at 1,650–1,840 m the
coldest 2 m night minimum was +0.2 °C, while ECMWF's own ground temperature fell to ≤ 0 °C on 61–80 nights per winter.
Ground frost in these hills is a surface effect that air temperature misses. We reported this and switched to the plan's
primary truth, written down before that data was downloaded: **Aqua MODIS night land-surface temperature ≤ 0 °C** at the
field's 1 km pixel (NASA MYD11A1, clear nights only).

## 3. Backtest results (proxy validation)

The fit winter had **no** satellite surface-freezing nights at these pixels, so the logistic calibration was impossible
and the engine stays `"calibrated": false`. The test winter had 8 freezing field-nights out of 128 clear ones.

| Test winter 2025-26 | Alerts | Caught | False alarms |
|---|---|---|---|
| Paala, electric pump (break-even 4%) | 5 | 4 of 8 | 1 |
| Paala, diesel pump (break-even 30%) | 4 | 3 of 8 | 1 |
| Air-temperature forecast only, same scoring | 0 | 0 of 8 | 0 |
| Simple air rule (forecast 2 m min ≤ 0 °C) | 1 | 1 of 8 | 0 |
| District bulletin warnings (only the 4 bulletins we checked) | 15 | 3 of 8 | 12 |

- **Ranking skill:** ROC AUC of the risk score 0.79 (bootstrap 95% CI 0.59–0.99) vs 0.50 for air temperature alone.
- **Decision scenario** (assumed L and E, not savings): electric farmer ₹61,000 total cost with Paala vs ₹65,600 protecting
  every night, ₹68,000 following the warnings, ₹80,000 never protecting. Diesel farmer: ₹71,000 with Paala vs ₹232,000
  protecting every night, ₹87,500 following the warnings, ₹80,000 never protecting.
- **Control nights:** no alerts on 12 cloudy nights or on 52 cold-but-not-freezing nights.
- **Headline:** "In winter 2025-26 the district bulletins we checked warned on 8 nights. Across the two demo fields Paala
  would have alerted on 5 field-nights, catching 4 of the 8 that froze in NASA's satellite surface-temperature proxy;
  the simple air-temperature rule (forecast 2 m minimum ≤ 0 °C) caught 1."
- **Demo night (replay, not live):** `python -m backtest.replay` re-runs the engine on the archived 05:30 IST ECMWF run
  of a past night (`predictions/replay/`). On 7 Jan 2026 the valley field scores 51: ALERT for the electric-pump farmer
  (break-even 4%), QUIET for the diesel farmer (break-even 30%), from the same forecast. MODIS saw −0.1 °C at that
  field's pixel that night. The slope field scores 73 (ALERT for both); MODIS saw −0.5 °C.

## 4. Satellite check of the terrain step (`notebooks/satellite.ipynb`)

Design pre-registered in `notebooks/README.md`. 1,018 MODIS pixels across the Nainital hill zone (1,000–2,600 m; lakes and
snow masked), 67 fit and 57 test nights. We asked whether terrain susceptibility explains colder night surface
temperatures **beyond elevation**, fitting on 2024-25 and testing on 2025-26.

- **Yes, slightly.** Test RMSE 1.863 °C (weather + elevation) → 1.839 °C (+ terrain); the 95% bootstrap interval of the
  difference (−0.031 to −0.016 °C) is below zero, so the pre-registered rule says terrain helps.
- On a clear, calm night, at the same elevation, a pixel is about **0.3 °C colder per 0.1 of terrain susceptibility**.
  That is in line with, and a little larger than, the engine's assumed terrain term, which we left unchanged.
- Most pixel-to-pixel spread is a regional pattern neither model explains; terrain helps most below 1.5 km and not above 2 km.
- The two demo fields sit in neighbouring 1 km pixels with almost the same mean elevation, so the satellite cannot
  separate them: the valley-vs-slope comparison is a **model demonstration**.

## 5. Honest limits

- 8 frost events in one test winter; the score→probability mapping is a placeholder, so `p_damage` is not a calibrated
  chance of frost and is never presented as one.
- MODIS sees ~01:30, not the dawn minimum, and only clear nights; cloudy nights are missing, not frost-free.
  Satellite surface temperature is a surface-freezing indicator, not crop damage.
- 1 km pixels work at valley-zone level, not single farms. ERA5 and the forecast share a model family.
- In the test winter's proxy the slope field's pixel froze on 5 nights and the valley's on 3, so the backtest does not
  show the valley field freezing more often; the valley-vs-slope contrast is shown as a model demonstration only.
- The district-warning baseline uses only the bulletins we checked. L and E are assumptions; the cost table is a scenario.
- Wording used throughout: risk score, model-disagreement range, estimated benefit, proxy validation.

## 6. Where AWS fits in the engine

Terrain Tiles and ESA WorldCover are read from **AWS Open Data** (S3). The dashboard's winter replay
(`python -m dashboard.build`) runs the engine on all 180 test field-nights under **AWS Lambda Powertools for Python**
(structured logs and CloudWatch-format metrics), locally. The engine needs only numpy, so it is written to run in
**Lambda** with the AWS SDK for pandas layer: `engine/aws.py` holds a Lambda-style handler (the dashboard's local server
calls it) and the DynamoDB conversions (Decimal in, Decimal out). No cloud deployment (Lambda, scheduler, DynamoDB) is
part of this submission. NASA MODIS was read from Microsoft Planetary Computer's public mirror because no
NASA Earthdata login was available (the plan expected Earthdata on AWS).

## 7. AI tools used (engine part)

The engine, backtest and satellite notebook code and this section were written with **Claude Code** (Anthropic).
