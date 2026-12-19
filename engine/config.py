"""Every tunable number in the engine lives here, each labelled SOURCE or ASSUMPTION.

Rule from the project plan: no made-up numbers. A value is either backed by a
cited source, or it is an explicit, labelled assumption that the backtest or the
satellite check is meant to test. Change values here, nowhere else.
"""

TIMEZONE = "Asia/Kolkata"

# ---------------------------------------------------------------- night window
# ASSUMPTION: "tonight" = 18:00 IST on run_date to 08:00 IST the next morning.
# Covers sunset (~17:30 IST in Dec) to after sunrise (~07:10 IST), when the
# radiative minimum normally occurs.
NIGHT_START_HOUR = 18
NIGHT_END_HOUR = 8

# -------------------------------------------------------------------- models
# Open-Meteo model ids. ECMWF IFS HRES 9 km is the primary model because its
# archived 00 UTC runs exist from 2024-03-14 (Open-Meteo Single Runs API), so the
# same model is used live and in the backtest. GFS is the second opinion for the
# model-disagreement range (GFS archived runs only exist from 2026-04-02).
# SOURCE: https://open-meteo.com/en/docs/single-runs-api
PRIMARY_MODEL = "ecmwf_ifs"
SECOND_MODEL = "gfs_seamless"
MODELS = (PRIMARY_MODEL, SECOND_MODEL)

# ------------------------------------------------------------ surface cooling
# SOURCE: grass-level minimum about 3 degC below the screen minimum on frost
# nights (CSIRO, https://publish.csiro.au/an/EA9750818). Used as the full
# leaf/surface depression on a clear, calm night.
SURFACE_COOLING_MAX_C = 3.0

# ASSUMPTION: effective cloud for longwave blocking = max(low, mid, HIGH_CLOUD_WEIGHT * high).
# High cloud is thin and cold, so it blocks less outgoing radiation.
HIGH_CLOUD_WEIGHT = 0.5

# ASSUMPTION: 10 m wind at or below WIND_CALM_MS keeps full cooling; at or above
# WIND_MIXED_MS the boundary layer is mixed and the surface depression is gone.
# Linear in between.
WIND_CALM_MS = 1.0
WIND_MIXED_MS = 4.0

# ---------------------------------------------------------------- terrain
# ASSUMPTION: extra cooling from cold-air pooling for a field with terrain
# susceptibility 1.0 on a fully clear, calm night. Scaled by susceptibility and by
# the clear/calm factor, so it is zero on cloudy or windy nights. To be tested by
# the satellite check (plan section 8); replace if that check disagrees.
TERRAIN_EXTRA_MAX_C = 2.0

# Terrain Tiles (AWS Open Data, terrarium PNG). Zoom 13 is ~16.6 m/pixel at 29.4 N.
# SOURCE: https://registry.opendata.aws/terrain-tiles
TERRAIN_TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
TERRAIN_ZOOM = 13
TERRAIN_RADIUS_M = 1000.0  # plan: surroundings within about 1 km

# ASSUMPTION: a field 150 m or more below the mean of its 1 km surroundings gets
# the full "sits low" score; slopes of 15 deg or more drain cold air (no pooling).
TERRAIN_REL_HEIGHT_FULL_M = 150.0
TERRAIN_SLOPE_DRAIN_DEG = 15.0
# ASSUMPTION: weights of the two parts of terrain susceptibility.
TERRAIN_W_REL = 0.7
TERRAIN_W_FLAT = 0.3

# ------------------------------------------------------------- crop threshold
# Used only when data/crop_thresholds.json (owned by Member B) has no entry.
# SOURCE: Lindstrom, Olson & Carter (1992), HortScience 27(3):244-246:
# "Solanum tuberosum was always killed at -3C or below when ice was formed
# within its tissues." https://journals.ashs.org/downloadpdf/view/journals/hortsci/27/3/article-p244.pdf
DEFAULT_THRESHOLDS = {
    "potato": {
        "damage_temp_c": -3.0,
        "source": "Lindstrom, Olson & Carter 1992, HortScience 27(3):244-246",
    },
}

# ------------------------------------------------------------------- score
# ASSUMPTION (shape only, not a probability): risk score = 100 * (1 - exp(-D / K)),
# where D = degree-hours of the estimated surface temperature below
# (damage threshold + SCORE_BUFFER_C). The buffer gives a graded score for nights
# that come close to the threshold. The logistic calibration (backtest) maps the
# score to a probability, so K and the buffer only set the shape.
SCORE_BUFFER_C = 2.0
SCORE_K_DEGREE_HOURS = 8.0

# ------------------------------------------------------- probability mapping
# PLACEHOLDER until engine/calibration.json exists: p = 1 / (1 + exp(-(score - MID) / SCALE)).
# Flagged in every output as "calibrated": false.
PLACEHOLDER_P_MID = 60.0
PLACEHOLDER_P_SCALE = 10.0

# ------------------------------------------------------------ economics
# ASSUMPTION (plan section 6 example, labelled there as assumptions): used only
# when the field row does not carry its own values.
DEFAULT_LOSS_INR = 10000.0
DEFAULT_PROTECT_EFFECT = 0.5
# ASSUMPTION (plan section 3, "about"): cost of one night of protection by pump type.
DEFAULT_PROTECT_COST_INR = {"electric": 200.0, "diesel": 1500.0}

# ------------------------------------------------------------- reason codes
# ASSUMPTION: cut-offs that decide which reason codes are attached.
REASON_CLEAR_MAX_PCT = 20.0     # clear_sky if night-mean effective cloud <= this
REASON_CLOUDY_MIN_PCT = 60.0    # cloudy if >= this
REASON_CALM_MAX_MS = 1.5        # calm_wind if night-mean 10 m wind <= this
REASON_WINDY_MIN_MS = 3.0       # windy if >= this
REASON_DRY_MIN_DEPRESSION_C = 5.0  # dry_air if mean (T - Td) >= this
REASON_LOW_TERRAIN_MIN = 0.5    # low_terrain if terrain susceptibility >= this

REASON_CODES = ("clear_sky", "calm_wind", "low_terrain", "dry_air", "cloudy", "windy", "below_break_even")

ENGINE_VERSION = "0.1.0"
