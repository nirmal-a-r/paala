"""Glue for running the engine in AWS Lambda next to DynamoDB (Member C's run_nightly, Member B's bot).

DynamoDB hands numbers back as Decimal and refuses Python floats on put_item, so convert at the edges:

    from engine import tonight_risk
    from engine.aws import from_dynamo, to_dynamo, ist_today

    row = from_dynamo(fields_table.get_item(Key={"field_id": fid})["Item"])
    result = tonight_risk(row, ist_today())
    predictions_table.put_item(Item=to_dynamo(result))      # key: field_id + date, both already in result

At onboarding, store the terrain once so the 4 PM run skips Terrain Tiles:

    row.update(field_terrain(lat, lon))   # adds terrain_susceptibility and elevation_m

handler(event, context) is a ready Lambda entry point. It needs no AWS permissions of its own
(it only calls Open-Meteo, plus Terrain Tiles when a row has no stored terrain):

    {"field": {...one Fields row...}, "date": "2026-12-20"}             -> one result (contract JSON)
    {"fields": [{...}, {...}], "brief": true}                            -> {"date", "results", "errors"}

"date" defaults to today in IST. "brief" drops the "detail" block.
Lambda settings: timeout 60 s and 512 MB are enough for a few fields; the 3 s default is too short
(each field makes one Open-Meteo call, ~1-3 s, plus ~2-5 s for Terrain Tiles if the row has no terrain).
"""
from __future__ import annotations

import datetime as dt
import math
import numbers
from decimal import Decimal

from . import terrain
from .core import tonight_risk

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))


def ist_today() -> str:
    """Today's date in IST (Lambda's clock is UTC)."""
    return dt.datetime.now(IST).date().isoformat()


def from_dynamo(obj):
    """DynamoDB item -> plain Python (Decimal -> int or float), recursively."""
    if isinstance(obj, Decimal):
        return int(obj) if obj == obj.to_integral_value() else float(obj)
    if isinstance(obj, dict):
        return {k: from_dynamo(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [from_dynamo(v) for v in obj]
    if isinstance(obj, (set, frozenset)):
        return {from_dynamo(v) for v in obj}
    return obj


def to_dynamo(obj):
    """Plain Python -> something boto3 will store (float -> Decimal; NaN/inf -> None), recursively."""
    if obj is None or isinstance(obj, (bool, str, Decimal)):
        return obj
    if isinstance(obj, numbers.Integral):
        return int(obj)
    if isinstance(obj, numbers.Real):
        x = float(obj)
        return Decimal(repr(x)) if math.isfinite(x) else None
    if isinstance(obj, dict):
        return {k: to_dynamo(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [to_dynamo(v) for v in obj]
    return obj


def field_terrain(lat: float, lon: float) -> dict:
    """Terrain values to store on a new Fields row (Terrain Tiles, AWS Open Data)."""
    s, m = terrain.terrain_susceptibility(float(lat), float(lon))
    return {"terrain_susceptibility": s, "elevation_m": m["elevation_m"]}


def _run(field: dict, date: str, brief: bool) -> dict:
    res = tonight_risk(from_dynamo(field), date)
    if brief:
        res.pop("detail", None)
    return res


def handler(event, context=None):
    event = from_dynamo(event or {})
    date = event.get("date") or ist_today()
    brief = bool(event.get("brief"))
    if "field" in event:
        return _run(event["field"], date, brief)
    results, errors = [], []
    for f in event.get("fields", []):
        try:
            results.append(_run(f, date, brief))
        except Exception as e:  # one bad field must not stop the 4 PM run for the others
            errors.append({"field_id": f.get("field_id"), "error": f"{type(e).__name__}: {e}"})
    return {"date": date, "results": results, "errors": errors}
