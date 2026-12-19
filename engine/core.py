"""tonight_risk(field, run_date) -> the shared JSON contract (work split section 1.1)."""
from __future__ import annotations

from . import config, decide, forecast, score, terrain, thresholds

_UNSET = object()


def tonight_risk(field: dict, run_date: str, *, forecasts: dict | None = None,
                 surface_cooling: bool = True, calibration=_UNSET) -> dict:
    """Risk for the night of run_date (18:00 IST) to the next morning (08:00 IST).

    field: one row of the Fields table. Uses lat, lon, crop, pump_type and, when present,
           protect_cost_inr, loss_inr, protect_effect, terrain_susceptibility, elevation_m,
           growth_stage.
    forecasts: optional pre-fetched forecast (same structure as forecast.fetch_live);
               the backtest passes archived runs here.
    """
    lat, lon = float(field["lat"]), float(field["lon"])

    # Terrain: use the stored value if the Fields row has it, else compute from Terrain Tiles.
    terr_detail = None
    susc = field.get("terrain_susceptibility")
    elev = field.get("elevation_m")
    if susc is None or elev is None:
        s, terr_detail = terrain.terrain_susceptibility(lat, lon)
        susc = s if susc is None else susc
        elev = terr_detail["elevation_m"] if elev is None else elev
    # float() also turns DynamoDB Decimals into plain numbers, so the output stays JSON-safe.
    susc, elev = float(susc), float(elev)

    crop = (field.get("crop") or "potato").lower()
    thr, thr_source = thresholds.damage_threshold(crop, field.get("growth_stage"))

    if forecasts is None:
        forecasts = forecast.fetch_live(lat, lon, elev, run_date)
    if not forecasts:
        raise RuntimeError("no forecast data for this field and night")

    per_model = {m: score.score_model(rec, thr, susc, surface_cooling) for m, rec in forecasts.items()}
    risk, model_range, used = score.combine(per_model)
    m = per_model[used]

    cal = decide.load_calibration() if calibration is _UNSET else calibration
    p, calibrated = decide.p_damage(risk, cal)
    econ = decide.economics(field)
    decision = decide.decide(p, econ)

    return {
        "field_id": field.get("field_id"),
        "date": run_date,
        "crop": crop,
        "risk_score": round(risk),
        "model_range": model_range,
        "p_damage": round(p, 3),
        "break_even": round(econ["break_even"], 3),
        "decision": decision,
        "reasons": decide.reasons(m, susc, decision),
        "inputs": {
            "t2m_min_c": m["t2m_min_c"],
            "surface_est_min_c": m["surface_est_min_c"],
            "hours_below_threshold": m["hours_below_threshold"],
            "wind_ms": round(m["wind_ms"], 1),
            "cloud_pct": int(m["cloud_pct"]),
            "terrain_susceptibility": round(susc, 2),
        },
        # --- additions to the contract (extra keys only; nothing above changed) ---
        "calibrated": calibrated,
        "detail": {
            "engine_version": config.ENGINE_VERSION,
            "primary_model": used,
            "per_model": per_model,
            "damage_temp_c": thr,
            "damage_temp_source": thr_source,
            "surface_cooling": surface_cooling,
            "economics": econ,
            "elevation_m": elev,
            "terrain": terr_detail,
            "grid": {k: v.get("grid") for k, v in forecasts.items()},
            "night_window_ist": [f"{run_date} {config.NIGHT_START_HOUR:02d}:00", f"+1 day {config.NIGHT_END_HOUR:02d}:00"],
        },
    }
