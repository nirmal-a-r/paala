"""Offline tests. The forecast arrays below are synthetic test fixtures, not data."""
import math

from engine import config, decide, score
from engine.core import tonight_risk


def night(t2m, cloud=0, wind=0.5, td_offset=6.0, n=15):
    return {
        "time": [f"h{i}" for i in range(n)],
        "t2m": [t2m] * n, "td2m": [t2m - td_offset] * n,
        "cloud_low": [cloud] * n, "cloud_mid": [0] * n, "cloud_high": [0] * n,
        "wind_ms": [wind] * n, "soil0": [None] * n, "grid": {},
    }


FIELD = {"field_id": "t", "lat": 29.4, "lon": 79.6, "crop": "potato", "elevation_m": 1650,
         "terrain_susceptibility": 0.7, "protect_cost_inr": 200, "loss_inr": 10000, "protect_effect": 0.5}


def test_clear_calm_is_colder_than_cloudy_windy():
    clear = score.score_model(night(0.0, cloud=0, wind=0.5), -3.0, 0.7)
    cloudy = score.score_model(night(0.0, cloud=100, wind=0.5), -3.0, 0.7)
    windy = score.score_model(night(0.0, cloud=0, wind=5.0), -3.0, 0.7)
    assert clear["surface_est_min_c"] < cloudy["surface_est_min_c"] == 0.0
    assert windy["surface_est_min_c"] == 0.0
    assert clear["score"] > cloudy["score"] and clear["score"] > windy["score"]
    # full cooling = SURFACE_COOLING_MAX_C + TERRAIN_EXTRA_MAX_C * terrain
    assert math.isclose(clear["surface_est_min_c"], -(config.SURFACE_COOLING_MAX_C + config.TERRAIN_EXTRA_MAX_C * 0.7), abs_tol=0.05)


def test_terrain_only_matters_on_clear_calm_nights():
    low = score.score_model(night(-1.0, cloud=100), -3.0, 1.0)
    high = score.score_model(night(-1.0, cloud=100), -3.0, 0.0)
    assert low["score"] == high["score"]
    low = score.score_model(night(-1.0), -3.0, 1.0)
    high = score.score_model(night(-1.0), -3.0, 0.0)
    assert low["score"] > high["score"]


def test_forecast_only_has_no_surface_drop():
    r = score.score_model(night(1.0), -3.0, 0.7, surface_cooling=False)
    assert r["surface_est_min_c"] == r["t2m_min_c"] == 1.0


def test_break_even_matches_plan_examples():
    e = decide.economics({"protect_cost_inr": 200, "loss_inr": 10000, "protect_effect": 0.5})
    assert math.isclose(e["break_even"], 0.04)
    e = decide.economics({"protect_cost_inr": 1500, "loss_inr": 10000, "protect_effect": 0.5})
    assert math.isclose(e["break_even"], 0.30)
    assert decide.decide(0.05, decide.economics({"pump_type": "electric"})) == "ALERT"
    assert decide.decide(0.05, decide.economics({"pump_type": "diesel"})) == "QUIET"


def test_contract_shape():
    out = tonight_risk(FIELD, "2026-01-05", forecasts={"ecmwf_ifs": night(-1.0), "gfs_seamless": night(1.0)}, calibration=None)
    for k in ["field_id", "date", "crop", "risk_score", "model_range", "p_damage", "break_even", "decision", "reasons", "inputs"]:
        assert k in out
    assert set(out["inputs"]) == {"t2m_min_c", "surface_est_min_c", "hours_below_threshold", "wind_ms", "cloud_pct", "terrain_susceptibility"}
    assert out["decision"] in ("ALERT", "QUIET")
    assert set(out["reasons"]) <= set(config.REASON_CODES)
    lo, hi = out["model_range"]
    assert lo <= out["risk_score"] <= hi
    assert out["calibrated"] is False
