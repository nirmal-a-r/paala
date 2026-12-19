"""Score -> P(damage-level frost), the P x L x E > C rule, break-even and reason codes."""
from __future__ import annotations

import json
import math
import os

from . import config

CALIBRATION_PATH = os.path.join(os.path.dirname(__file__), "calibration.json")


def load_calibration(path: str = CALIBRATION_PATH) -> dict | None:
    """Logistic fit from backtest/run.py (fitted on the 2024-25 winter only)."""
    if os.path.exists(path):
        with open(path) as f:
            return json.load(f)
    return None


def p_damage(score: float, calibration: dict | None = None) -> tuple[float, bool]:
    """Returns (probability, calibrated?)."""
    if calibration:
        z = calibration["intercept"] + calibration["slope"] * score
        return 1.0 / (1.0 + math.exp(-z)), True
    z = (score - config.PLACEHOLDER_P_MID) / config.PLACEHOLDER_P_SCALE
    return 1.0 / (1.0 + math.exp(-z)), False


def economics(field: dict) -> dict:
    """C, L, E for this farmer. Field values win; otherwise labelled defaults from config."""
    pump = str(field.get("pump_type") or "electric").lower()
    C = field.get("protect_cost_inr")
    L = field.get("loss_inr")
    E = field.get("protect_effect")
    assumed = []
    if C is None:
        C = config.DEFAULT_PROTECT_COST_INR.get(pump, config.DEFAULT_PROTECT_COST_INR["electric"])
        assumed.append("protect_cost_inr")
    if L is None:
        L = config.DEFAULT_LOSS_INR
        assumed.append("loss_inr")
    if E is None:
        E = config.DEFAULT_PROTECT_EFFECT
        assumed.append("protect_effect")
    C, L, E = float(C), float(L), float(E)
    return {"C": C, "L": L, "E": E, "break_even": C / (L * E), "assumed": assumed}


def decide(p: float, econ: dict) -> str:
    """ALERT when P x L x E > C, i.e. when P > break-even."""
    return "ALERT" if p * econ["L"] * econ["E"] > econ["C"] else "QUIET"


def reasons(m: dict, terrain: float, decision: str) -> list[str]:
    """Fixed reason codes (B turns them into Hindi). Weather codes from the primary model's night means."""
    out = []
    if m["cloud_pct"] <= config.REASON_CLEAR_MAX_PCT:
        out.append("clear_sky")
    if m["wind_ms"] <= config.REASON_CALM_MAX_MS:
        out.append("calm_wind")
    if terrain >= config.REASON_LOW_TERRAIN_MIN:
        out.append("low_terrain")
    dd = m.get("dewpoint_depression_c")
    if dd is not None and dd >= config.REASON_DRY_MIN_DEPRESSION_C:
        out.append("dry_air")
    if m["cloud_pct"] >= config.REASON_CLOUDY_MIN_PCT:
        out.append("cloudy")
    if m["wind_ms"] >= config.REASON_WINDY_MIN_MS:
        out.append("windy")
    if decision == "QUIET":
        out.append("below_break_even")
    return out
