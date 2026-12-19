"""Surface cooling, hours below the crop threshold, and the 0-100 risk score.

Per hour h of the night (one forecast model at a time):
  cloud_eff(h) = max(low, mid, HIGH_CLOUD_WEIGHT * high)                    [%]
  f(h)         = (1 - cloud_eff/100) * wind_factor(h)          0 = overcast/windy, 1 = clear & calm
  T_surf(h)    = T_2m(h) - f(h) * (SURFACE_COOLING_MAX_C + TERRAIN_EXTRA_MAX_C * terrain)
  D            = sum_h max(0, (threshold + SCORE_BUFFER_C) - T_surf(h))      [degC.h]
  score        = 100 * (1 - exp(-D / SCORE_K_DEGREE_HOURS))

With surface_cooling=False ("forecast-only", used as the backtest baseline) T_surf = T_2m.
All constants are in config.py with their source or ASSUMPTION label.
"""
from __future__ import annotations

import math

import numpy as np

from . import config


def _arr(values) -> np.ndarray:
    return np.array([np.nan if v is None else float(v) for v in values], dtype=float)


def wind_factor(wind_ms: np.ndarray) -> np.ndarray:
    span = config.WIND_MIXED_MS - config.WIND_CALM_MS
    return np.clip((config.WIND_MIXED_MS - wind_ms) / span, 0.0, 1.0)


def effective_cloud(low: np.ndarray, mid: np.ndarray, high: np.ndarray) -> np.ndarray:
    stack = np.vstack([low, mid, config.HIGH_CLOUD_WEIGHT * high])
    return np.nanmax(np.where(np.isnan(stack), -np.inf, stack), axis=0).clip(0, 100)


def score_model(rec: dict, threshold_c: float, terrain: float, surface_cooling: bool = True) -> dict:
    t2m = _arr(rec["t2m"])
    ok = ~np.isnan(t2m)
    if not ok.any():
        raise ValueError("no temperature data in the night window")
    t2m = t2m[ok]
    td = _arr(rec["td2m"])[ok]
    cloud = effective_cloud(_arr(rec["cloud_low"])[ok], _arr(rec["cloud_mid"])[ok], _arr(rec["cloud_high"])[ok])
    cloud = np.where(np.isfinite(cloud), cloud, 100.0)  # unknown cloud -> assume no extra cooling
    wind = _arr(rec["wind_ms"])[ok]
    wind = np.where(np.isnan(wind), config.WIND_MIXED_MS, wind)  # unknown wind -> no extra cooling
    f = (1.0 - cloud / 100.0) * wind_factor(wind)
    if surface_cooling:
        drop = f * (config.SURFACE_COOLING_MAX_C + config.TERRAIN_EXTRA_MAX_C * terrain)
    else:
        drop = np.zeros_like(t2m)
    t_surf = t2m - drop
    deficit = np.clip(threshold_c + config.SCORE_BUFFER_C - t_surf, 0.0, None)
    D = float(deficit.sum())
    score = 100.0 * (1.0 - math.exp(-D / config.SCORE_K_DEGREE_HOURS))
    soil0 = _arr(rec.get("soil0", []))
    return {
        "score": round(score, 1),
        "degree_hours": round(D, 2),
        "t2m_min_c": round(float(t2m.min()), 1),
        "surface_est_min_c": round(float(t_surf.min()), 1),
        "hours_below_threshold": int((t_surf <= threshold_c).sum()),
        "cloud_pct": round(float(cloud.mean()), 0),
        "wind_ms": round(float(wind.mean()), 2),
        "dewpoint_depression_c": round(float(np.nanmean(t2m - td)), 1) if np.isfinite(td).any() else None,
        "clear_calm_factor": round(float(f.mean()), 2),
        "soil0_min_c": round(float(np.nanmin(soil0)), 1) if soil0.size and np.isfinite(soil0).any() else None,
        "n_hours": int(t2m.size),
    }


def combine(per_model: dict, primary: str = config.PRIMARY_MODEL) -> tuple[float, list, str]:
    """Risk score from the primary model (the one the calibration is fitted on);
    model-disagreement range = min..max of all models' scores. Not a confidence interval."""
    if primary in per_model:
        used = primary
    else:
        used = next(iter(per_model))
    scores = [r["score"] for r in per_model.values()]
    return per_model[used]["score"], [round(min(scores)), round(max(scores))], used
