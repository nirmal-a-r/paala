"""Tonight's hourly forecast from Open-Meteo (ECMWF IFS HRES + GFS).

Standard library only (urllib), so it runs unchanged in Lambda.

Two entry points return the same structure:
  fetch_live(lat, lon, elevation_m, run_date)          -> live Forecast API, ECMWF + GFS
  fetch_single_run(lat, lon, elevation_m, run_date)    -> archived ECMWF 00 UTC run (backtest)

Structure: {model_id: {"time": [...], "t2m": [...], "td2m": [...], "cloud_low": [...],
            "cloud_mid": [...], "cloud_high": [...], "wind_ms": [...], "soil0": [...],
            "grid": {"lat":..,"lon":..,"elevation":..}}}
Only the hours inside the night window (config.NIGHT_START_HOUR on run_date to
config.NIGHT_END_HOUR the next day, IST) are kept.
"""
from __future__ import annotations

import datetime as dt
import json
import time
import urllib.parse
import urllib.request

from . import config

LIVE_URL = "https://api.open-meteo.com/v1/forecast"
SINGLE_RUN_URL = "https://single-runs-api.open-meteo.com/v1/forecast"

HOURLY_VARS = {
    "temperature_2m": "t2m",
    "dew_point_2m": "td2m",
    "cloud_cover_low": "cloud_low",
    "cloud_cover_mid": "cloud_mid",
    "cloud_cover_high": "cloud_high",
    "wind_speed_10m": "wind_ms",
    "soil_temperature_0cm": "soil0",
}


def _get_json(url: str, params: dict, retries: int = 3, timeout: int = 30) -> dict:
    full = url + "?" + urllib.parse.urlencode(params)
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(full, headers={"User-Agent": "paala-engine/0.1"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                data = json.loads(r.read().decode())
            if data.get("error"):
                raise RuntimeError(f"Open-Meteo error: {data.get('reason')}")
            return data
        except Exception as e:  # network blips: retry with backoff
            last = e
            if "not available" in str(e):
                raise
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"Open-Meteo request failed after {retries} tries: {last}")


def night_window(run_date: str) -> tuple[dt.datetime, dt.datetime]:
    d = dt.date.fromisoformat(run_date)
    start = dt.datetime.combine(d, dt.time(config.NIGHT_START_HOUR))
    end = dt.datetime.combine(d + dt.timedelta(days=1), dt.time(config.NIGHT_END_HOUR))
    return start, end


def _split_models(data: dict, models: tuple[str, ...], run_date: str) -> dict:
    hourly = data["hourly"]
    times = [dt.datetime.fromisoformat(t) for t in hourly["time"]]
    start, end = night_window(run_date)
    keep = [i for i, t in enumerate(times) if start <= t <= end]
    out = {}
    for m in models:
        rec = {"time": [hourly["time"][i] for i in keep]}
        for api_name, short in HOURLY_VARS.items():
            key = f"{api_name}_{m}" if len(models) > 1 else api_name
            col = hourly.get(key)
            rec[short] = [col[i] for i in keep] if col is not None else [None] * len(keep)
        rec["grid"] = {"lat": data.get("latitude"), "lon": data.get("longitude"),
                       "elevation": data.get("elevation")}
        if all(v is None for v in rec["t2m"]):
            continue  # model returned nothing for this place/time
        out[m] = rec
    return out


def fetch_live(lat: float, lon: float, elevation_m: float | None, run_date: str,
               models: tuple[str, ...] = config.MODELS) -> dict:
    """Latest available forecast for the night of run_date (IST)."""
    d = dt.date.fromisoformat(run_date)
    params = {
        "latitude": f"{lat:.5f}", "longitude": f"{lon:.5f}",
        "hourly": ",".join(HOURLY_VARS), "models": ",".join(models),
        "timezone": config.TIMEZONE, "wind_speed_unit": "ms",
        "start_date": d.isoformat(), "end_date": (d + dt.timedelta(days=1)).isoformat(),
    }
    if elevation_m is not None:
        params["elevation"] = f"{elevation_m:.0f}"  # lapse-rate downscaling to the field
    return _split_models(_get_json(LIVE_URL, params), models, run_date)


def fetch_single_run(lat: float, lon: float, elevation_m: float | None, run_date: str,
                     model: str = config.PRIMARY_MODEL, run_hour_utc: int = 0) -> dict:
    """Archived run issued at run_hour_utc on run_date (00 UTC = 05:30 IST, before the 4 PM alert)."""
    params = {
        "latitude": f"{lat:.5f}", "longitude": f"{lon:.5f}",
        "hourly": ",".join(HOURLY_VARS), "models": model,
        "run": f"{run_date}T{run_hour_utc:02d}:00",
        "timezone": config.TIMEZONE, "wind_speed_unit": "ms",
        "forecast_hours": 48,
    }
    if elevation_m is not None:
        params["elevation"] = f"{elevation_m:.0f}"
    return _split_models(_get_json(SINGLE_RUN_URL, params), (model,), run_date)
