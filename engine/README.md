# engine/ — Paala risk engine (Member A)

```python
from engine import tonight_risk
tonight_risk(field_row, "2026-12-19")   # -> JSON contract from Paala_Work_Split.md section 1.1
```
CLI: `python -m engine --date 2026-12-19 --out predictions/2026-12-19` (uses `engine/fields.json`).
Dependencies: Python 3.10+, numpy. Pillow is optional (a built-in PNG decoder is used without it). No `requests`.

| File | Job |
|---|---|
| `forecast.py` | Open-Meteo hourly forecast for the night (18:00 IST → 08:00 IST): ECMWF IFS HRES 9 km (`ecmwf_ifs`) + GFS (`gfs_seamless`), downscaled to the field's elevation. `fetch_single_run` gets archived ECMWF 00 UTC runs for the backtest. |
| `terrain.py` | Terrain Tiles (AWS Open Data) → elevation, height relative to the 1 km surroundings, slope → terrain susceptibility 0–1. |
| `score.py` | Surface cooling (3 °C on clear calm nights, scaled down by cloud and wind, plus terrain pooling), hours below the crop damage temperature, risk score 0–100, model-disagreement range. |
| `decide.py` | Score → `p_damage` (placeholder until `calibration.json` exists), break-even = C ÷ (L × E), ALERT when P × L × E > C, reason codes. |
| `thresholds.py` | Crop damage temperature: reads `data/crop_thresholds.json` (Member B) when present, else potato −3 °C (Lindstrom et al. 1992, HortScience 27(3):244). |
| `config.py` | **Every number**, each labelled SOURCE or ASSUMPTION. |
| `fields.json` | The two illustrative demo fields. |

## Output additions (extra keys only — the agreed contract is unchanged)
- `calibrated`: `false` until `engine/calibration.json` (logistic fit on 2024–25) is present.
- `detail`: per-model numbers, damage temperature and its source, economics used (and which were defaults), terrain metrics, forecast grid point. Safe to ignore.

## Meaning of the fields
- `risk_score` comes from ECMWF (the model the calibration is fitted on). `model_range` = lowest..highest score across ECMWF and GFS. It is **not** a confidence interval.
- `inputs.wind_ms` and `inputs.cloud_pct` are night means (ECMWF). `cloud_pct` is effective cloud = max(low, mid, ½ high).
- `hours_below_threshold` counts hours where the estimated surface temperature is at or below the crop damage temperature.
- GFS has no `soil_temperature_0cm` on Open-Meteo; the engine does not need it (it is only reported for ECMWF in `detail`).

## Demo fields (illustrative locations, not real farms)
Picked by searching Nainital district's hill zone with Terrain Tiles (zoom 13, ~17 m) and ESA WorldCover 2021 (10 m, cropland class): a valley-floor cropland pixel and a slope cropland pixel nearby with a clear height difference.

| field_id | lat, lon | elevation | height vs 1 km surroundings | slope | terrain susceptibility |
|---|---|---|---|---|---|
| valley-01 | 29.39870, 79.63174 | 1,651 m | 102 m below | 2.7° | 0.72 |
| slope-01 | 29.38913, 79.62195 | 1,836 m | 126 m above | 10.0° | 0.10 |

1.4 km apart, 185 m height difference. Potato is kept as the crop: the ICAR-CRIDA Nainital contingency plan lists a potato–wheat system for the high hills and gives potato frost measures for hill areas ("Light irrigation and two spray of Indofill M-45").
