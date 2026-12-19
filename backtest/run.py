"""Backtest + calibration. Reads backtest/cache (made by backtest/fetch.py), follows the
pre-registered rules in backtest/README.md, writes backtest/results/ and engine/calibration.json.

  python -m backtest.run
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import math
import os
import sys

import numpy as np

from engine import config
from engine.core import tonight_risk
from engine.forecast import night_window

from .fetch import CACHE, HERE, WINTERS, nights

FIT, TEST = "2024-25", "2025-26"
RULES = {"primary": 0.0, "strict": -1.0, "loose": 1.0}  # truth: ERA5-Land 2 m min <= value
FARMERS = {"electric": {"C": 200.0}, "diesel": {"C": 1500.0}}
L, E = config.DEFAULT_LOSS_INR, config.DEFAULT_PROTECT_EFFECT
OUT = os.path.join(HERE, "results")


# ----------------------------------------------------------------- truth
def truth_series(field_id: str, winter: str) -> dict:
    with open(os.path.join(CACHE, "truth", f"{field_id}_{winter}.json")) as f:
        d = json.load(f)
    h = d["hourly"]
    times = [dt.datetime.fromisoformat(t) for t in h["time"]]
    res = {}
    for night in nights(winter):
        a, b = night_window(night)
        idx = [i for i, t in enumerate(times) if a <= t <= b]
        land = [h["temperature_2m_era5_land"][i] for i in idx]
        src = "era5_land"
        if not land or any(v is None for v in land):
            land = [h["temperature_2m_era5"][i] for i in idx]
            src = "era5"
        vals = [v for v in land if v is not None]
        res[night] = {"tmin": min(vals) if vals else None, "src": src}
    return res


# ----------------------------------------------------------------- stats
def fit_logistic(x: np.ndarray, y: np.ndarray, ridge: float = 1e-4) -> tuple[float, float]:
    X = np.c_[np.ones_like(x), x / 100.0]  # scale score to 0-1 for conditioning
    w = np.zeros(2)
    for _ in range(100):
        p = 1 / (1 + np.exp(-X @ w))
        g = X.T @ (y - p) - ridge * w
        Hm = -(X.T * (p * (1 - p))) @ X - ridge * np.eye(2)
        step = np.linalg.solve(Hm, g)
        w -= step
        if np.abs(step).max() < 1e-9:
            break
    return float(w[0]), float(w[1] / 100.0)


def auc(score: np.ndarray, y: np.ndarray) -> float | None:
    pos, neg = score[y == 1], score[y == 0]
    if len(pos) == 0 or len(neg) == 0:
        return None
    gt = (pos[:, None] > neg[None, :]).sum() + 0.5 * (pos[:, None] == neg[None, :]).sum()
    return float(gt / (len(pos) * len(neg)))


def confusion(alert: np.ndarray, y: np.ndarray) -> dict:
    tp = int((alert & (y == 1)).sum()); fn = int((~alert & (y == 1)).sum())
    fp = int((alert & (y == 0)).sum()); tn = int((~alert & (y == 0)).sum())
    return {"caught": tp, "missed": fn, "false_alarms": fp, "correct_quiet": tn,
            "hit_rate": round(tp / (tp + fn), 3) if tp + fn else None,
            "false_alarm_ratio": round(fp / (tp + fp), 3) if tp + fp else None,
            "alerts": tp + fp}


def costs(alert: np.ndarray, y: np.ndarray, C: float) -> dict:
    c = confusion(alert, y)
    unnecessary = C * c["false_alarms"]
    missed_loss = L * c["missed"]
    protected_loss = L * (1 - E) * c["caught"]
    protect_cost_frost = C * c["caught"]
    return {"nights_protected": c["alerts"], "unnecessary_protection_inr": unnecessary,
            "protection_on_frost_nights_inr": protect_cost_frost,
            "missed_night_losses_inr": missed_loss, "losses_on_protected_frost_nights_inr": protected_loss,
            "total_inr": unnecessary + protect_cost_frost + missed_loss + protected_loss}


# ----------------------------------------------------------------- main
def main() -> int:
    with open(os.path.join(CACHE, "fields_used.json")) as f:
        fields = json.load(f)
    with open(os.path.join(HERE, "district_warnings.json")) as f:
        dw = json.load(f)
    warned = {n for w in dw["warnings"] for n in w["nights"]}

    rows, dropped = [], []
    for winter in WINTERS:
        for fl in fields:
            truth = truth_series(fl["field_id"], winter)
            for night in nights(winter):
                with open(os.path.join(CACHE, "forecast", fl["field_id"], f"{night}.json")) as f:
                    fc = json.load(f)
                t = truth[night]
                if "_error" in fc or not fc or t["tmin"] is None:
                    dropped.append({"field_id": fl["field_id"], "night": night,
                                    "why": fc.get("_error", "no truth") if isinstance(fc, dict) else "?"})
                    continue
                full = tonight_risk(fl, night, forecasts=fc, surface_cooling=True, calibration=None)
                base = tonight_risk(fl, night, forecasts=fc, surface_cooling=False, calibration=None)
                pm = full["detail"]["per_model"][config.PRIMARY_MODEL]
                rows.append({
                    "winter": winter, "field_id": fl["field_id"], "night": night,
                    "score": pm["score"], "score_forecast_only": base["detail"]["per_model"][config.PRIMARY_MODEL]["score"],
                    "t2m_min_c": pm["t2m_min_c"], "surface_est_min_c": pm["surface_est_min_c"],
                    "hours_below": pm["hours_below_threshold"], "cloud_pct": pm["cloud_pct"], "wind_ms": pm["wind_ms"],
                    "soil0_min_c": pm["soil0_min_c"], "reasons": " ".join(full["reasons"]),
                    "truth_tmin_c": round(t["tmin"], 1), "truth_src": t["src"],
                    **{f"frost_{k}": int(t["tmin"] <= v) for k, v in RULES.items()},
                    "district_warned": int(night in warned),
                })

    def arr(sel, key):
        return np.array([r[key] for r in sel], dtype=float)

    fit = [r for r in rows if r["winter"] == FIT]
    test = [r for r in rows if r["winter"] == TEST]
    results = {"generated_utc": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
               "rules": "backtest/README.md (pre-registered)", "truth": "ERA5-Land 2 m min <= 0.0 C (proxy validation)",
               "assumptions": {"L_inr": L, "E": E, "farmers": FARMERS},
               "n_field_nights": {FIT: len(fit), TEST: len(test)}, "dropped": dropped,
               "truth_source_counts": {w: {s: sum(1 for r in rows if r["winter"] == w and r["truth_src"] == s)
                                           for s in ("era5_land", "era5")} for w in WINTERS},
               "base_rate": {}, "calibration": {}, "detection": {}, "decision": {}, "controls": {},
               "candidate_dates": [], "sensitivity": {}, "per_field": {}}

    for w, sel in ((FIT, fit), (TEST, test)):
        results["base_rate"][w] = {k: int(arr(sel, f"frost_{k}").sum()) for k in RULES}

    # ---- calibration on the fit winter only
    y_fit = arr(fit, "frost_primary")
    cal = {}
    for name, key in (("paala", "score"), ("forecast_only", "score_forecast_only")):
        x = arr(fit, key)
        degenerate = y_fit.sum() == 0 or y_fit.sum() == len(y_fit) or len(np.unique(x)) < 2
        if degenerate:
            cal[name] = None
        else:
            a, b = fit_logistic(x, y_fit)
            cal[name] = {"intercept": a, "slope": b}
        results["calibration"][name] = {
            **(cal[name] or {"degenerate": True}),
            "fit_winter": FIT, "n": len(fit), "n_frost": int(y_fit.sum()),
            "auc_fit": auc(x, y_fit),
        }

    def prob(name, x):
        c = cal[name]
        if c is None:
            return None
        return 1 / (1 + np.exp(-(c["intercept"] + c["slope"] * x)))

    # ---- test winter evaluation
    for label, sel in (("all", test), *[(fl["field_id"], [r for r in test if r["field_id"] == fl["field_id"]]) for fl in fields]):
        y = arr(sel, "frost_primary").astype(int)
        det, dec = {}, {}
        for name, key in (("paala", "score"), ("forecast_only", "score_forecast_only")):
            x = arr(sel, key)
            p = prob(name, x)
            det[name] = {"auc": auc(x, y), "brier": round(float(((p - y) ** 2).mean()), 4) if p is not None else None}
            for farmer, fp in FARMERS.items():
                be = fp["C"] / (L * E)
                alert = (p > be) if p is not None else np.zeros(len(y), bool)
                det[name][farmer] = confusion(alert, y)
                dec[f"{name}_{farmer}"] = costs(alert, y, fp["C"])
        air = arr(sel, "t2m_min_c") <= 0.0
        det["air_rule_t2m_le_0"] = confusion(air, y)
        for farmer, fp in FARMERS.items():
            dec[f"air_rule_{farmer}"] = costs(air, y, fp["C"])
            dec[f"every_night_{farmer}"] = costs(np.ones(len(y), bool), y, fp["C"])
            dec[f"never_{farmer}"] = costs(np.zeros(len(y), bool), y, fp["C"])
            dec[f"district_warnings_{farmer}"] = costs(arr(sel, "district_warned").astype(bool), y, fp["C"])
        det["district_warnings_incomplete"] = confusion(arr(sel, "district_warned").astype(bool), y)
        if label == "all":
            results["detection"], results["decision"] = det, dec
        else:
            results["per_field"][label] = {"detection": det, "decision": dec,
                                           "frost_nights": int(y.sum()), "nights": len(y)}

    # ---- control nights (test winter), Paala electric farmer
    p_test = prob("paala", arr(test, "score"))
    alert_e = p_test > FARMERS["electric"]["C"] / (L * E) if p_test is not None else np.zeros(len(test), bool)
    alert_d = p_test > FARMERS["diesel"]["C"] / (L * E) if p_test is not None else np.zeros(len(test), bool)
    groups = {
        "cloudy (night-mean cloud >= 60%)": arr(test, "cloud_pct") >= config.REASON_CLOUDY_MIN_PCT,
        "windy (night-mean wind >= 3 m/s)": arr(test, "wind_ms") >= config.REASON_WINDY_MIN_MS,
        "cold but no frost (truth min 0-3 C)": (arr(test, "truth_tmin_c") > 0) & (arr(test, "truth_tmin_c") <= 3),
    }
    for g, mask in groups.items():
        n = int(mask.sum())
        results["controls"][g] = {"nights": n,
                                  "frost_nights_in_group": int(arr(test, "frost_primary")[mask].sum()),
                                  "alerts_electric": int((alert_e & mask).sum()),
                                  "alerts_diesel": int((alert_d & mask).sum())}

    # ---- candidate dates from bulletins / IMD
    cands = [(n, "warning", w["source"]) for w in dw["warnings"] for n in w["nights"]] + \
            [(n, o["kind"], o["source"]) for o in dw["observed"] for n in o["nights"]]
    for n, kind, src in sorted(cands):
        for r in rows:
            if r["night"] == n:
                pr = prob("paala", np.array([r["score"]]))
                pv = float(pr[0]) if pr is not None else None
                results["candidate_dates"].append({
                    "night": n, "field_id": r["field_id"], "kind": kind, "score": r["score"],
                    "p_damage": round(pv, 3) if pv is not None else None,
                    "alert_electric": bool(pv is not None and pv > 0.04), "alert_diesel": bool(pv is not None and pv > 0.30),
                    "forecast_t2m_min_c": r["t2m_min_c"], "surface_est_min_c": r["surface_est_min_c"],
                    "truth_tmin_c": r["truth_tmin_c"], "truth_frost": bool(r["frost_primary"])})

    # ---- sensitivity of the truth rule (AUC only, no refit)
    for k in RULES:
        results["sensitivity"][k] = {"threshold_c": RULES[k],
                                     "auc_paala_test": auc(arr(test, "score"), arr(test, f"frost_{k}")),
                                     "auc_forecast_only_test": auc(arr(test, "score_forecast_only"), arr(test, f"frost_{k}")),
                                     "frost_nights_test": int(arr(test, f"frost_{k}").sum())}

    # ---- headline (valley field, electric farmer)
    v = results["per_field"].get("valley-01")
    if v:
        warned_test = sorted({n for n in warned if n in set(nights(TEST))})
        c = v["detection"]["paala"]["electric"]
        results["headline"] = (f"In winter {TEST} the district bulletins we checked warned on {len(warned_test)} nights. "
                               f"Paala would have alerted on {c['alerts']} nights for the valley field, catching "
                               f"{c['caught']} of {v['frost_nights']} nights that froze in the ERA5-Land proxy.")

    # ---- write outputs
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "results.json"), "w") as f:
        json.dump(results, f, indent=2)
    with open(os.path.join(OUT, "nights.csv"), "w", newline="") as f:
        wr = csv.DictWriter(f, fieldnames=list(rows[0]))
        wr.writeheader(); wr.writerows(rows)
    if cal["paala"] is not None:
        with open(os.path.join(os.path.dirname(HERE), "engine", "calibration.json"), "w") as f:
            json.dump({**cal["paala"], "fit_winter": FIT, "n": len(fit), "n_frost": int(y_fit.sum()),
                       "truth": results["truth"], "model": config.PRIMARY_MODEL,
                       "note": "p_damage = 1 / (1 + exp(-(intercept + slope * risk_score))). Proxy validation."}, f, indent=2)
    print(json.dumps({k: results[k] for k in ("n_field_nights", "base_rate", "calibration", "headline") if k in results}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
