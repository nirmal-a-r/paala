"""Write backtest/results/RESULTS.md from results/<truth>/results.json (numbers are never typed by hand).

  python -m backtest.report
"""
import json
import os

from .fetch import HERE

R = os.path.join(HERE, "results")
NAMES = {
    "paala_uncalibrated": "Paala (+ surface cooling), live placeholder mapping",
    "forecast_only_uncalibrated": "Forecast-only (air temperature), same mapping",
    "paala": "Paala, calibrated on 2024-25",
    "forecast_only": "Forecast-only, calibrated on 2024-25",
    "air_rule_t2m_le_0": "Simple air rule (forecast 2 m min ≤ 0 °C)",
    "district_warnings_incomplete": "District warnings (only bulletins we checked)",
}


def fmt(x):
    return "–" if x is None else (f"{x:.2f}" if isinstance(x, float) else str(x))


def section(truth: str) -> str:
    p = os.path.join(R, truth, "results.json")
    if not os.path.exists(p):
        return ""
    r = json.load(open(p))
    out = [f"## Truth: {r['truth']}", ""]
    out.append(f"Scored field-nights: fit {r['n_field_nights']['2024-25']}, test {r['n_field_nights']['2025-26']} "
               f"(dropped: {r['dropped_counts']}). Frost field-nights by rule (°C thresholds {r['truth_rules_c']}): "
               f"{json.dumps(r['base_rate'])}.")
    cal = r["calibration"]["paala"]
    out.append("")
    out.append("**Calibration (fit on 2024-25):** " + (
        "degenerate — the fit winter has no frost nights under this rule, so no logistic fit; the engine stays `calibrated: false`."
        if cal.get("degenerate") else f"intercept {cal['intercept']:.3f}, slope {cal['slope']:.4f} (n = {cal['n']}, frost = {cal['n_frost']})."))
    if r.get("headline"):
        out += ["", f"**Headline:** {r['headline']}"]
    det = r["detection"]
    out += ["", "### Table 1 — Detection, test winter 2025-26 (both fields)", "",
            "| Method | Farmer | Alerts | Caught | Missed | False alarms | Hit rate | False-alarm ratio | ROC AUC (95% CI) | Brier |",
            "|---|---|---|---|---|---|---|---|---|---|"]
    degenerate = bool(cal.get("degenerate"))
    for k in ("paala_uncalibrated", "forecast_only_uncalibrated", "paala", "forecast_only"):
        d = det.get(k)
        if not d or (degenerate and k in ("paala", "forecast_only")):
            continue  # calibrated variants have no probabilities when the fit is degenerate
        for farmer in ("electric", "diesel"):
            c = d[farmer]
            ci = d.get("auc_95ci_bootstrap")
            out.append(f"| {NAMES[k]} | {farmer} | {c['alerts']} | {c['caught']} | {c['missed']} | {c['false_alarms']} | "
                       f"{fmt(c['hit_rate'])} | {fmt(c['false_alarm_ratio'])} | {fmt(d['auc'])}"
                       f"{'' if not ci else f' ({ci[0]:.2f}–{ci[1]:.2f})'} | {fmt(d['brier'])} |")
    for k in ("air_rule_t2m_le_0", "district_warnings_incomplete"):
        c = det[k]
        out.append(f"| {NAMES[k]} | any | {c['alerts']} | {c['caught']} | {c['missed']} | {c['false_alarms']} | "
                   f"{fmt(c['hit_rate'])} | {fmt(c['false_alarm_ratio'])} | – | – |")
    if degenerate:
        out.append("")
        out.append("_Calibrated variants are left out: with no frost nights in the fit winter there is no fitted mapping. "
                   "The rows above use the engine's live placeholder score→probability mapping, which was fixed in "
                   "`engine/config.py` before any backtest data was downloaded._")
    out += ["", "### Table 2 — Decision scenario, test winter (L = ₹10,000, E = 0.5 are assumptions; not savings)", "",
            "| Strategy | Farmer | Nights protected | Unnecessary protection ₹ | Protection on frost nights ₹ | Losses on missed nights ₹ | Losses on protected frost nights ₹ | Total ₹ |",
            "|---|---|---|---|---|---|---|---|"]
    order = ["paala_uncalibrated", "forecast_only_uncalibrated", "paala", "air_rule", "district_warnings", "every_night", "never"]
    for s in order:
        for farmer in ("electric", "diesel"):
            c = r["decision"].get(f"{s}_{farmer}")
            if not c or (degenerate and s == "paala"):
                continue
            label = NAMES.get(s, NAMES.get(s + "_incomplete", s.replace("_", " ")))
            if s == "air_rule":
                label = NAMES["air_rule_t2m_le_0"]
            out.append(f"| {label} | {farmer} | {c['nights_protected']} | {c['unnecessary_protection_inr']:,.0f} | "
                       f"{c['protection_on_frost_nights_inr']:,.0f} | {c['missed_night_losses_inr']:,.0f} | "
                       f"{c['losses_on_protected_frost_nights_inr']:,.0f} | **{c['total_inr']:,.0f}** |")
    out += ["", f"### Table 3 — Control nights, test winter ({r['live_mapping_used_for_controls_and_headline']})", "",
            "| Group | Nights | Frost nights in group | Alerts (electric) | Alerts (diesel) |", "|---|---|---|---|---|"]
    for g, c in r["controls"].items():
        out.append(f"| {g} | {c['nights']} | {c['frost_nights_in_group']} | {c['alerts_electric']} | {c['alerts_diesel']} |")
    out += ["", "### Table 4 — Candidate frost dates (bulletin warnings are not observations)", "",
            "| Night | Field | Source kind | Risk score | Alert (electric) | Forecast 2 m min °C | Surface est. min °C | Truth °C | Truth frost |",
            "|---|---|---|---|---|---|---|---|---|"]
    for c in r["candidate_dates"]:
        out.append(f"| {c['night']} | {c['field_id']} | {c['kind'][:40]} | {c['score']:.0f} | {'yes' if c['alert_electric'] else 'no'} | "
                   f"{c['forecast_t2m_min_c']} | {c['surface_est_min_c']} | {c['truth_tmin_c']} | {'yes' if c['truth_frost'] else 'no'} |")
    out += ["", "Sensitivity of the truth threshold (test winter, AUC, no refit): " +
            "; ".join(f"{k} (≤ {v['threshold_c']} °C): {v['frost_nights_test']} frost nights, Paala {fmt(v['auc_paala_test'])}, "
                      f"forecast-only {fmt(v['auc_forecast_only_test'])}" for k, v in r["sensitivity"].items()), ""]
    return "\n".join(out)


def main():
    txt = ["# Backtest results (generated by `python -m backtest.report`; proxy validation only)", "",
           "Rules: see `README.md` (pre-registered rule, then Addendum 1). Per-night rows: `results/<truth>/nights.csv`.", ""]
    txt.append(section("modis"))
    txt.append(section("era5_land"))
    # utf-8 explicitly: the tables contain "≤" and "°", which Windows' default encoding (cp1252) cannot write.
    with open(os.path.join(R, "RESULTS.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(txt))
    print("wrote backtest/results/RESULTS.md")


if __name__ == "__main__":
    main()
