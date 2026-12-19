"""Crop damage temperature by crop and growth stage.

Reads data/crop_thresholds.json (owned by Member B, each value with a source link)
when it exists. Accepted shapes, per crop:
  {"potato": {"damage_temp_c": -3.0, "source": "..."}}
  {"potato": {"stages": {"vegetative": {"damage_temp_c": -3.0, "source": "..."}}, "default_stage": "vegetative"}}
Falls back to config.DEFAULT_THRESHOLDS (cited) otherwise.
"""
from __future__ import annotations

import json
import os

from . import config

DATA_PATH = os.environ.get(
    "PAALA_CROP_THRESHOLDS",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "crop_thresholds.json"),
)


def damage_threshold(crop: str, stage: str | None = None) -> tuple[float, str]:
    crop = (crop or "potato").lower()
    if os.path.exists(DATA_PATH):
        try:
            with open(DATA_PATH) as f:
                table = json.load(f)
            entry = table.get(crop)
            if isinstance(entry, dict):
                if "stages" in entry:
                    st = stage or entry.get("default_stage") or next(iter(entry["stages"]))
                    s = entry["stages"].get(st)
                    if s and s.get("damage_temp_c") is not None:
                        return float(s["damage_temp_c"]), s.get("source", "data/crop_thresholds.json")
                elif entry.get("damage_temp_c") is not None:
                    return float(entry["damage_temp_c"]), entry.get("source", "data/crop_thresholds.json")
        except (OSError, ValueError, StopIteration):
            pass
    d = config.DEFAULT_THRESHOLDS.get(crop) or config.DEFAULT_THRESHOLDS["potato"]
    return d["damage_temp_c"], d["source"]
