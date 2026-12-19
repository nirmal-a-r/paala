"""CLI: python -m engine [--date YYYY-MM-DD] [--fields engine/fields.json] [--out DIR]

Runs tonight_risk for every field and prints one JSON per field (and saves them with --out).
"""
import argparse
import datetime as dt
import json
import os
import sys

from . import tonight_risk


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", default=dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))).date().isoformat())
    ap.add_argument("--fields", default=os.path.join(os.path.dirname(__file__), "fields.json"))
    ap.add_argument("--out", default=None, help="directory to save <field_id>.json")
    ap.add_argument("--brief", action="store_true", help="omit the 'detail' block")
    a = ap.parse_args(argv)
    fields = json.load(open(a.fields))
    for f in fields:
        res = tonight_risk(f, a.date)
        if a.brief:
            res.pop("detail", None)
        print(json.dumps(res, indent=2))
        if a.out:
            os.makedirs(a.out, exist_ok=True)
            with open(os.path.join(a.out, f"{f['field_id']}.json"), "w") as fh:
                json.dump(res, fh, indent=2)
    return 0


if __name__ == "__main__":
    sys.exit(main())
