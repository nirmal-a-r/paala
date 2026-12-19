# backtest/ — proxy validation of the Paala engine

**This section ("Pre-registered rules") was written and committed before any backtest
forecast or truth data was downloaded or looked at.** Check the git history: the commit
that adds this file comes before the commit that adds `run.py` results.

Everything here is **proxy validation**. It is not proof that Paala saves crops.

---

## Pre-registered rules (written 2026-12-19, before results)

### Nights and fields
- Fields: `valley-01` and `slope-01` from `engine/fields.json` (illustrative locations).
- Night D = 18:00 IST on day D to 08:00 IST on day D+1 (same window as the engine).
- Fit winter: **2024-12-01 → 2025-02-28** (90 nights). Test winter: **2025-12-01 → 2026-02-28** (90 nights).
  Both fields → 180 field-nights per winter.
- A night with missing forecast or missing truth is dropped and counted in the results.

### Forecast used for each night
- ECMWF IFS HRES 9 km (`ecmwf_ifs`), **00 UTC run of day D** (05:30 IST, available before the 4 PM alert),
  from the Open-Meteo Single Runs API, downscaled to the field's elevation (`elevation=` parameter).
- GFS is not used: its archived runs start 2026-04-02.
- The engine runs exactly as live (`tonight_risk(field, D, forecasts=...)`), with no change to any constant in
  `engine/config.py` after this file was committed.

### "Frost happened" rule (truth)
The plan's primary truth (MODIS night surface temperature + IMD reports) needs a NASA Earthdata login we do not
have in this environment, so the plan's fallback is used: **ERA5-Land reanalysis**.

> **A field-night is a damage-level frost night if the ERA5-Land hourly 2 m air temperature at the field
> (Open-Meteo archive, `models=era5_land`, downscaled to the field's elevation) is ≤ 0.0 °C at any hour
> between 18:00 IST on D and 08:00 IST on D+1.**

Why 0 °C at 2 m: the engine's damage temperature for potato is −3 °C at leaf level (Lindstrom, Olson & Carter 1992,
HortScience 27(3):244), and on frost nights the grass-level minimum runs about 3 °C below the 2 m screen minimum
(CSIRO, https://publish.csiro.au/an/EA9750818). So a 2 m minimum of 0 °C ≈ leaf −3 °C on a radiation night.

- If `era5_land` has no value for a night, `era5` is used for that night, and the count is reported.
- Sensitivity (reported, not used for fitting): the same rule at ≤ −1.0 °C and ≤ +1.0 °C.

### Known limits of this truth, stated in advance
- ERA5-Land is a ~9 km reanalysis. It cannot see a 1 km cold-air pool, so it **cannot validate the terrain step**;
  the two fields differ in ERA5-Land only through elevation. Terrain needs the satellite check (plan section 8).
- ERA5 comes from an older version of the same ECMWF model family as the forecast, so forecast and truth share some
  model biases. The test is "does the forecast + engine catch freezing nights as seen by the reanalysis".
- A 2 m temperature rule partly favours methods that use 2 m temperature. This is why a plain air-temperature rule
  is included as a baseline below.

### Methods compared
1. **Paala (+ surface cooling)**: the engine as built (surface cooling from cloud and wind, plus terrain on clear calm nights).
2. **Forecast-only**: the same engine with `surface_cooling=False` (estimated surface = forecast 2 m air temperature).
   This is what an ordinary weather app shows.
3. **Simple air-temperature rule**: alert if the forecast 2 m minimum ≤ 0 °C. No calibration.
4. **Protect every night** and **never protect**.
5. **Follow the district warnings**: protect on every night a GBPUAT Nainital bulletin warned of ground frost.
   Only the bulletins listed in `district_warnings.json` are used, so this baseline is **incomplete** and labelled so.

### Calibration
- For methods 1 and 2: logistic regression of the truth on the risk score, both fields pooled,
  **fitted on 2024-25 only**, then frozen and applied to 2025-26 with no retuning.
- If the fit is degenerate (no frost nights, or perfect separation), we say so and keep `"calibrated": false`.
- The fitted Paala coefficients are written to `engine/calibration.json`, which turns `"calibrated": true` on in the live engine.

### Alert rule for the tables
- Alert when calibrated `p_damage` > break-even, for two reference farmers (plan section 6 assumptions):
  electric pump C = ₹200 → break-even 4%; diesel C = ₹1,500 → break-even 30% (L = ₹10,000, E = 0.5 both).

### Result tables
1. **Detection** (test winter): caught / missed / false alarms / correct quiet, hit rate, false-alarm ratio,
   for methods 1–3 (+ Brier score and ROC AUC for 1–2).
2. **Decision** (test winter): nights protected, cost of unnecessary protection (C × false alarms), estimated losses
   on missed frost nights (L × missed), losses on protected frost nights (L × (1 − E) × caught), total; for all methods.
   L and E are labelled assumptions, so this table is a **scenario**, not savings.
3. **Control nights** (test winter): false-alarm rate on cloudy nights (ECMWF night-mean effective cloud ≥ 60%),
   windy nights (night-mean 10 m wind ≥ 3 m/s) and cold-but-no-frost nights (truth minimum between 0 and 3 °C).
4. **Candidate frost dates** from bulletins and IMD (warnings are not observations): Paala's score and decision on those nights.

### Headline number (template, filled only from results)
"In winter 2025-26 the district bulletins we checked warned on N nights. Paala would have alerted on M nights for the
valley field, catching X of Y nights that froze in the ERA5-Land proxy."

---

## Result of the pre-registered ERA5-Land rule (2026-12-19)

**Zero frost nights in both winters, at both fields** (`results/results.json` from that run, kept as
`results/era5_land_rule_results.json`). ERA5-Land's night minimum at 2 m stayed between about +0.2 °C and +6.5 °C
(slope-01 coldest night +0.2 °C, valley-01 +1.4 °C). The ≤ +1 °C sensitivity rule found 2 field-nights per winter.
So the logistic fit was **degenerate** and, as pre-registered, the engine stays `"calibrated": false` on this truth.

This is a real finding, not a bug: at 1,650–1,840 m the 2 m air on winter nights is often several degrees above freezing
(inversions over the valleys/plains below), while ECMWF's own 0 cm surface temperature in the same forecasts fell to ≤ 0 °C
on 61–80 nights per winter. Ground frost in these hills is a **surface** phenomenon that a 2 m air-temperature rule cannot see,
which is the engine's starting point (leaf-level cooling, not air temperature).

## Addendum 1 — satellite surface-freezing truth (written after the ERA5-Land result, before downloading any MODIS data)

This switches to the plan's **primary** truth (plan section 7), which was unavailable at first (no Earthdata login).
NASA MODIS LST is now read from Microsoft Planetary Computer (`modis-11A1-061`, no login needed).
No engine constant was changed.

> **A field-night D is a surface-freezing night if Aqua MODIS MYD11A1 v061 `LST_Night_1km` for the 1 km pixel containing
> the field, from the product dated D+1 (night overpass around 01:30 local solar time, inside night D's window), is ≤ 0.0 °C**
> (°C = raw × 0.02 − 273.15).

- Usable only when `QC_Night` bits 0–1 are `00` (good) or `01` (other quality) **and** bits 6–7 (LST error) are `00` (≤ 1 K)
  or `01` (≤ 2 K). Raw 0 = no retrieval (usually cloud) → the night is **missing, not frost-free**, and is dropped.
- Sensitivity (reported, not fitted): ≤ −3.0 °C (the potato damage temperature reached by overpass time) and ≤ +2.0 °C.
- Calibration, tables and baselines are exactly as pre-registered above, on the usable (clear-at-overpass) field-nights.
- Limits stated in advance: (1) 1 km pixels → valley-zone level, not the field itself; (2) only clear nights at overpass are
  scored, so the fit is conditioned on clear skies; (3) LST is a surface-freezing indicator, not crop damage; (4) the
  overpass is ~5 h before the dawn minimum, so it underestimates how cold the night got; (5) neither field has water
  within ~500 m (ESA WorldCover), so no lake mask is needed for these two pixels; snow cover is not masked.
