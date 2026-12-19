"""Paala risk engine. Plain Python package: runs the same in Lambda, the bot and the backtest.

    from engine import tonight_risk
    tonight_risk(field_row, "2026-12-19")
"""
from .core import tonight_risk

__all__ = ["tonight_risk"]
