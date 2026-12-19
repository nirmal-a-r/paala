# notebooks/ — satellite check of the terrain step (stretch goal, plan section 8)

**The test design below was written and committed before any regional MODIS data was downloaded.**
(The two-field pixel values used in the backtest were already seen; they cannot test terrain, see backtest README.)

## Question
Does Paala's terrain susceptibility explain colder night surface temperatures **beyond plain elevation**?

## Data
- Aqua MODIS MYD11A1 v061 `LST_Night_1km`, `QC_Night`, `Night_view_time` (Microsoft Planetary Computer,
  collection `modis-11A1-061`). °C = raw × 0.02 − 273.15. Night D uses the product dated D+1.
- Same winters as the backtest: fit 2024-12-01 → 2025-02-28, test 2025-12-01 → 2026-02-28.
- Elevation and terrain susceptibility: Terrain Tiles zoom 13 (~17 m), terrain susceptibility computed with the engine's
  own formula (`engine/terrain.py`, constants in `engine/config.py`), then averaged over each MODIS pixel.
- Lakes: ESA WorldCover 2021 water class. Snow: Aqua MODIS MYD10A1 v061 `NDSI_Snow_Cover`.
- Night weather: the cached ECMWF 00 UTC forecast for valley-01 (from the backtest), clear-calm factor f (engine formula)
  at the forecast hour nearest the night's median satellite view time.

## Pre-registered rules
- Region: lon 79.40–79.75, lat 29.28–29.52 (Nainital hill zone around Nainital, Bhimtal, Bhowali, Ramgarh, Dhari).
  Keep pixels whose mean elevation is 1,000–2,600 m.
- Pixel-night usable if `QC_Night` bits 0–1 ∈ {00, 01} and bits 6–7 ∈ {00, 01}, raw ≠ 0; not a lake pixel
  (WorldCover water > 2% of the pixel); not snow (any of the 4 MYD10A1 500 m sub-pixels with NDSI_Snow_Cover 10–100 on the
  product date; if the snow product is missing, no snow mask that night).
- Night usable if ≥ 30% of region pixels are usable. Anomaly = pixel LST − median of usable pixels that night.
- Models (ordinary least squares on pixel-nights; z = pixel mean elevation in km, S = pixel mean terrain susceptibility):
  - M0 (weather + elevation): anomaly = a + b·z + c·z·f
  - M1 (+ terrain):            anomaly = M0 + d·S + e·S·f
- Fit on 2024-25, test on 2025-26 with no refit. **Terrain helps** only if M1's test RMSE is lower than M0's **and** the
  95% bootstrap interval of the RMSE difference (resampling nights, 1,000 draws, seed 0) is entirely below zero.
  Expected signs if the idea is right: d < 0 and/or e < 0 (susceptible pixels colder, more so on clear calm nights).
- Report: usable nights, pixels, coefficients, test RMSE for M0 and M1 with the interval, and where it fails.

## Honest claims (from the plan)
LST is a surface-freezing indicator, not crop damage. 1 km pixels → valley-zone level, not single farms.
Cloudy nights are missing, not frost-free. If terrain does not help, we say so.

Hard stop: Dec 20, 12:00 PM IST.
