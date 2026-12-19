"""Replay the engine on past nights from the cached archived ECMWF 00 UTC runs.

Tonight's live forecast is QUIET, so the demos (Hindi voice alert, cost slider) need a real ALERT.
This writes the exact JSON the engine would have produced at 4 PM on a past night, from the ECMWF run
issued at 05:30 IST that day (Open-Meteo Single Runs archive, cached by backtest/fetch.py).
No number is typed by hand.

  python -m backtest.replay                          # default demo nights
  python -m backtest.replay 2026-01-07 2026-01-04

Writes predictions/replay/<night>/<pump>/<field_id>.json for an electric-pump and a diesel-pump
farmer on each demo field (same weather, different break-even), plus RUN_INFO.txt.
GFS has no archived runs before 2026-04-02, so model_range is ECMWF only (both ends equal).
The extra "replay" key says what was seen afterwards: the MODIS surface-freezing proxy and whether
a district bulletin we checked had warned. Proxy validation only.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys

from engine import config
from engine.core import tonight_risk

from .fetch import CACHE, HERE, WINTERS, nights
from .run import truth_modis

# 2026-01-07: both demo fields froze in the MODIS proxy; valley score sits between the electric (4%)
#             and diesel (30%) break-evens, so the cost slider flips it.
# 2026-01-04: a bulletin we checked warned; slope froze in the MODIS proxy.
DEFAULT_NIGHTS = ["2026-01-07", "2026-01-04"]
OUT = os.path.join(os.path.dirname(HERE), "predictions", "replay")


def winter_of(night: str) -> str:
    for w in WINTERS:
        if night in set(nights(w)):
            return w
    raise ValueError(f"{night} is outside the backtest winters {WINTERS}")


def replay(night: str) -> list[str]:
    with open(os.path.join(CACHE, "fields_used.json")) as f:
        fields = json.load(f)
    with open(os.path.join(HERE, "district_warnings.json")) as f:
        warned = {n for w in json.load(f)["warnings"] for n in w["nights"]}
    winter = winter_of(night)
    lines = []
    for field in fields:
        with open(os.path.join(CACHE, "forecast", field["field_id"], f"{night}.json")) as f:
            fc = json.load(f)
        truth = truth_modis(field["field_id"], winter)[night]
        for pump, cost in config.DEFAULT_PROTECT_COST_INR.items():
            row = {k: v for k, v in field.items() if not k.startswith("_")}
            row.update(pump_type=pump, protect_cost_inr=cost)
            res = tonight_risk(row, night, forecasts=fc, calibration=None)
            res["replay"] = {
                "forecast_run": f"ECMWF IFS HRES 00 UTC run of {night} (05:30 IST), Open-Meteo Single Runs archive",
                "gfs": "no archived GFS runs before 2026-04-02, so model_range is ECMWF only",
                "modis_night_lst_c": truth["tmin"],
                "modis_surface_freezing": None if truth["tmin"] is None else truth["tmin"] <= 0.0,
                "modis_note": "Aqua MODIS MYD11A1 ~01:30 view of the field's 1 km pixel; surface-freezing "
                              "indicator, not crop damage; None = no clear view (cloud), not frost-free",
                "district_warned": night in warned,
            }
            d = os.path.join(OUT, night, pump)
            os.makedirs(d, exist_ok=True)
            with open(os.path.join(d, f"{field['field_id']}.json"), "w", encoding="utf-8") as f:
                json.dump(res, f, indent=2, ensure_ascii=False)
            lines.append(f"{night}  {field['field_id']:9s}  {pump:8s}  score {res['risk_score']:3d}  "
                         f"p {res['p_damage']:.3f}  break-even {res['break_even']:.2f}  {res['decision']:5s}  "
                         f"MODIS {truth['tmin'] if truth['tmin'] is not None else 'no clear view'}")
    return lines


def main(argv=None) -> int:
    todo = (argv if argv is not None else sys.argv[1:]) or DEFAULT_NIGHTS
    lines = [line for n in todo for line in replay(n)]
    info = os.path.join(OUT, "RUN_INFO.txt")
    os.makedirs(OUT, exist_ok=True)
    with open(info, "w", encoding="utf-8") as f:
        f.write(f"generated {dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')} by python -m backtest.replay\n"
                "Replays of past nights from archived ECMWF 00 UTC runs (what Paala would have said at 4 PM).\n"
                "These are not live predictions. Truth column = MODIS surface-freezing proxy, seen afterwards.\n\n")
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
