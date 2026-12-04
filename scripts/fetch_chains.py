"""Fetch delayed option chains for the simulator's tickers into site/data/.

Writes one compact JSON per ticker plus index.json. A ticker that fails keeps
whatever file is already in site/data/ (the deploy workflow seeds that folder
from the live site first), so a bad fetch never blanks the simulator.
"""

import json
import math
import sys
from datetime import date, datetime, timezone
from pathlib import Path

import yfinance as yf

OUT = Path(__file__).resolve().parent.parent / "site" / "data"

TICKERS = {
    "SPY": "S&P 500 ETF", "QQQ": "Nasdaq 100 ETF", "IWM": "Russell 2000 ETF",
    "AAPL": "Apple", "MSFT": "Microsoft", "NVDA": "Nvidia", "AMZN": "Amazon",
    "META": "Meta", "GOOGL": "Alphabet", "TSLA": "Tesla", "AMD": "AMD",
    "NFLX": "Netflix", "AVGO": "Broadcom", "PLTR": "Palantir", "SOFI": "SoFi",
    "HOOD": "Robinhood", "UBER": "Uber", "F": "Ford", "GM": "General Motors",
    "KO": "Coca-Cola", "PEP": "PepsiCo", "JPM": "JPMorgan Chase",
    "BAC": "Bank of America", "C": "Citigroup", "WFC": "Wells Fargo",
    "T": "AT&T", "VZ": "Verizon", "INTC": "Intel", "PFE": "Pfizer",
    "DIS": "Disney", "NKE": "Nike", "WMT": "Walmart", "COST": "Costco",
    "XOM": "Exxon Mobil", "BA": "Boeing",
}

MAX_DAYS = 120      # furthest expiration offered
NEAR_KEEP = 3       # nearest expirations kept even if weekly
MAX_EXPIRIES = 8
STRIKE_BAND = 0.30  # strikes within +-30% of spot


def num(v, nd=2):
    """Round a float, mapping NaN/None to None."""
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) else round(f, nd)


def is_monthly(d: date) -> bool:
    """Third Friday of the month (standard monthly expiration)."""
    return d.weekday() == 4 and 15 <= d.day <= 21


def pick_expirations(all_dates, today):
    dated = [(s, date.fromisoformat(s)) for s in all_dates]
    dated = [(s, d) for s, d in dated if 1 <= (d - today).days <= MAX_DAYS]
    keep = [s for s, _ in dated[:NEAR_KEEP]]
    for s, d in dated[NEAR_KEEP:]:
        if len(keep) >= MAX_EXPIRIES:
            break
        if is_monthly(d):
            keep.append(s)
    return keep


def rows(frame, spot):
    out = []
    lo, hi = spot * (1 - STRIKE_BAND), spot * (1 + STRIKE_BAND)
    for r in frame.itertuples():
        if not lo <= r.strike <= hi:
            continue
        bid, ask = num(r.bid), num(r.ask)
        if not bid and not ask:
            continue
        oi = 0 if r.openInterest != r.openInterest else int(r.openInterest or 0)
        vol = 0 if r.volume != r.volume else int(r.volume or 0)
        # [strike, bid, ask, last, impliedVol, openInterest, volume]
        out.append([num(r.strike), bid, ask, num(r.lastPrice), num(r.impliedVolatility, 4), oi, vol])
    return out


def risk_free_rate():
    try:
        irx = yf.Ticker("^IRX").history(period="5d")["Close"].dropna()
        return round(float(irx.iloc[-1]) / 100, 4)
    except Exception:  # noqa: BLE001 - a missing rate falls back to a sane default
        return 0.04


def fetch(symbol, name, today, rate):
    t = yf.Ticker(symbol)
    spot = float(t.fast_info["lastPrice"])
    divs = t.dividends
    cutoff = datetime.now(timezone.utc).timestamp() - 365 * 86400
    trailing = float(divs[divs.index.map(lambda i: i.timestamp() >= cutoff)].sum()) if len(divs) else 0.0
    expirations = []
    for exp in pick_expirations(t.options, today):
        chain = t.option_chain(exp)
        expirations.append({"date": exp, "calls": rows(chain.calls, spot), "puts": rows(chain.puts, spot)})
    if not expirations:
        raise RuntimeError("no expirations in range")
    return {
        "ticker": symbol,
        "name": name,
        "spot": num(spot),
        "divYield": num(trailing / spot, 4) if spot else 0,
        "rate": rate,
        "asOf": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "expirations": expirations,
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    today = date.today()
    rate = risk_free_rate()
    failed = []
    for symbol, name in TICKERS.items():
        try:
            data = fetch(symbol, name, today, rate)
        except Exception as e:  # noqa: BLE001 - one bad ticker must not stop the rest
            failed.append(symbol)
            print(f"{symbol}: {e}", file=sys.stderr)
            continue
        (OUT / f"{symbol}.json").write_text(json.dumps(data, separators=(",", ":")))
        print(f"{symbol}: {len(data['expirations'])} expirations, spot {data['spot']}")

    index = []
    for symbol, name in TICKERS.items():
        path = OUT / f"{symbol}.json"
        if path.exists():
            d = json.loads(path.read_text())
            index.append({"ticker": symbol, "name": name, "spot": d["spot"], "asOf": d["asOf"]})
    (OUT / "index.json").write_text(json.dumps({"tickers": index}, separators=(",", ":")))
    print(f"{len(index)} of {len(TICKERS)} tickers on disk, {len(failed)} failed this run")
    # Fail the job only when nothing at all is available to publish.
    return 0 if index else 1


if __name__ == "__main__":
    sys.exit(main())
