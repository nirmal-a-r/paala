"""Download and cache backtest inputs (run once; run.py only reads the cache).

  python -m backtest.fetch            # both winters, both fields

Forecast: archived ECMWF IFS HRES 00 UTC run of each night D (Open-Meteo Single Runs API).
Truth:    ERA5-Land (+ ERA5 as fallback) hourly 2 m temperature (Open-Meteo archive API).
Cache:    backtest/cache/forecast/<field>/<D>.json, backtest/cache/truth/<field>_<winter>.json
"""
from __future__ import annotations

import concurrent.futures as cf
import datetime as dt
import json
import os
import sys

from engine import config, forecast, terrain

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"

WINTERS = {
    "2024-25": ("2024-12-01", "2025-02-28"),
    "2025-26": ("2025-12-01", "2026-02-28"),
}


def nights(winter: str) -> list[str]:
    a, b = (dt.date.fromisoformat(x) for x in WINTERS[winter])
    return [(a + dt.timedelta(days=i)).isoformat() for i in range((b - a).days + 1)]


def load_fields() -> list[dict]:
    with open(os.path.join(os.path.dirname(HERE), "engine", "fields.json")) as f:
        fields = json.load(f)
    for fl in fields:  # compute terrain once, like the Fields table would store it
        s, m = terrain.terrain_susceptibility(fl["lat"], fl["lon"])
        fl.setdefault("terrain_susceptibility", s)
        fl.setdefault("elevation_m", m["elevation_m"])
    return fields


def _fc_path(field_id: str, night: str) -> str:
    return os.path.join(CACHE, "forecast", field_id, f"{night}.json")


def fetch_forecast(field: dict, night: str) -> str:
    p = _fc_path(field["field_id"], night)
    if os.path.exists(p):
        return "cached"
    try:
        fc = forecast.fetch_single_run(field["lat"], field["lon"], field["elevation_m"], night)
    except Exception as e:  # record the failure so it is counted, not hidden
        fc = {"_error": str(e)}
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        json.dump(fc, f)
    return "error" if "_error" in fc else "ok"


def fetch_truth(field: dict, winter: str) -> None:
    p = os.path.join(CACHE, "truth", f"{field['field_id']}_{winter}.json")
    if os.path.exists(p):
        return
    a, b = WINTERS[winter]
    end = (dt.date.fromisoformat(b) + dt.timedelta(days=1)).isoformat()  # last night ends next morning
    params = {
        "latitude": f"{field['lat']:.5f}", "longitude": f"{field['lon']:.5f}",
        "start_date": a, "end_date": end, "hourly": "temperature_2m",
        "models": "era5_land,era5", "timezone": config.TIMEZONE,
        "elevation": f"{field['elevation_m']:.0f}",
    }
    data = forecast._get_json(ARCHIVE_URL, params, timeout=90)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        json.dump(data, f)


def main() -> int:
    fields = load_fields()
    with open(os.path.join(CACHE, "fields_used.json") if os.path.isdir(CACHE) else os.devnull, "w") as f:
        json.dump(fields, f, indent=2)
    for winter in WINTERS:
        for fl in fields:
            fetch_truth(fl, winter)
            print("truth", fl["field_id"], winter, "ok", flush=True)
    jobs = [(fl, n) for w in WINTERS for fl in fields for n in nights(w)]
    counts: dict = {}
    with cf.ThreadPoolExecutor(max_workers=4) as ex:
        for status in ex.map(lambda j: fetch_forecast(*j), jobs):
            counts[status] = counts.get(status, 0) + 1
    print("forecast runs:", counts, flush=True)
    os.makedirs(CACHE, exist_ok=True)
    with open(os.path.join(CACHE, "fields_used.json"), "w") as f:
        json.dump(fields, f, indent=2)
    return 0


if __name__ == "__main__":
    sys.exit(main())
