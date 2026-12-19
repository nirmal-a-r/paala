"""Offline tests for engine/aws.py: DynamoDB Decimal rows in, JSON-safe and DynamoDB-safe results out.
Forecast arrays are synthetic test fixtures, not data; network calls are replaced with stubs."""
import json
from decimal import Decimal

import pytest

from engine import aws, forecast, terrain, tonight_risk


def night(t2m, cloud=0, wind=0.5, n=15):
    return {"time": [f"h{i}" for i in range(n)], "t2m": [t2m] * n, "td2m": [t2m - 6.0] * n,
            "cloud_low": [cloud] * n, "cloud_mid": [0] * n, "cloud_high": [0] * n,
            "wind_ms": [wind] * n, "soil0": [None] * n, "grid": {"lat": 29.4, "lon": 79.6, "elevation": 1651.0}}


# A Fields row as boto3 returns it: every number is a Decimal.
DYNAMO_ROW = {"field_id": "valley-01", "farmer_id": "f1", "lat": Decimal("29.39870"), "lon": Decimal("79.63174"),
              "crop": "potato", "pump_type": "electric", "protect_cost_inr": Decimal("200"),
              "loss_inr": Decimal("10000"), "protect_effect": Decimal("0.5"),
              "terrain_susceptibility": Decimal("0.722"), "elevation_m": Decimal("1650.9")}


@pytest.fixture
def offline(monkeypatch):
    monkeypatch.setattr(forecast, "fetch_live",
                        lambda lat, lon, elev, date: {"ecmwf_ifs": night(-1.0), "gfs_seamless": night(1.0)})
    monkeypatch.setattr(terrain, "terrain_susceptibility",
                        lambda lat, lon: (0.5, {"elevation_m": 1700.0}))


def test_decimal_row_gives_json_safe_result(offline):
    # Straight into tonight_risk, no conversion: raised TypeError (Decimal) before the core.py fix.
    json.dumps(tonight_risk(DYNAMO_ROW, "2026-01-07"))
    out = aws.handler({"field": DYNAMO_ROW, "date": "2026-01-07"})
    json.dumps(out)
    assert out["field_id"] == "valley-01" and out["date"] == "2026-01-07"
    assert out["decision"] in ("ALERT", "QUIET")


def test_to_dynamo_has_no_floats_and_round_trips(offline):
    out = aws.handler({"field": DYNAMO_ROW, "date": "2026-01-07"})
    item = aws.to_dynamo(out)

    def walk(o):
        if isinstance(o, dict):
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
        else:
            assert not isinstance(o, float), o
    walk(item)
    assert aws.from_dynamo(item) == json.loads(json.dumps(out))
    assert aws.to_dynamo(float("nan")) is None


def test_boto3_accepts_item(offline):
    types = pytest.importorskip("boto3.dynamodb.types")
    out = aws.handler({"field": DYNAMO_ROW, "date": "2026-01-07"})
    types.TypeSerializer().serialize(aws.to_dynamo(out))


def test_batch_keeps_going_after_a_bad_field(offline):
    bad = {"field_id": "broken"}  # no lat/lon
    res = aws.handler({"fields": [DYNAMO_ROW, bad], "date": "2026-01-07", "brief": True})
    assert [r["field_id"] for r in res["results"]] == ["valley-01"]
    assert "detail" not in res["results"][0]
    assert res["errors"][0]["field_id"] == "broken"


def test_row_without_stored_terrain_uses_terrain_tiles(offline):
    row = {k: v for k, v in DYNAMO_ROW.items() if k not in ("terrain_susceptibility", "elevation_m")}
    out = aws.handler({"field": row, "date": "2026-01-07"})
    assert out["inputs"]["terrain_susceptibility"] == 0.5
    assert aws.field_terrain(29.4, 79.6) == {"terrain_susceptibility": 0.5, "elevation_m": 1700.0}


def test_ist_today_format():
    assert len(aws.ist_today()) == 10
