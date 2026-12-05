#!/usr/bin/env python3
"""
Fetch daily closing prices by ISIN or WKN and save a CSV into data/markets/.

Filename format:
    YYYY-MM-DD_HHMMSS_<SHAREID>.csv

Uses only the Python 3 standard library (no pip packages required):
  - ISIN resolution via Yahoo Finance Search (fallback: OpenFIGI)
  - WKN resolution via OpenFIGI (ID_WERTPAPIER) -> Yahoo Finance ticker
  - Daily close history via Yahoo Finance Chart API

Examples:
    python3 scripts/fetch_market_csv.py
    python3 scripts/fetch_market_csv.py --id IE00B4L5Y983 --start 2025-12-31
    python3 scripts/fetch_market_csv.py --id 870747 --start 2025-12-31 --end 2026-12-05
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"

# Map OpenFIGI exchange codes to Yahoo Finance ticker suffixes
EXCH_TO_YAHOO_SUFFIX: dict[str, str] = {
    "US": "",
    "UN": "",
    "UQ": "",
    "UA": "",
    "UP": "",
    "UC": "",
    "UW": "",
    "GY": ".DE",
    "GR": ".DE",
    "GF": ".F",
    "GD": ".DU",
    "GM": ".MU",
    "GH": ".HM",
    "GS": ".SG",
    "GB": ".BE",
    "NA": ".AS",
    "LN": ".L",
    "SW": ".SW",
    "SE": ".SW",
    "FP": ".PA",
    "IM": ".MI",
    "SM": ".MC",
    "BB": ".BR",
    "AV": ".VI",
    "SS": ".ST",
    "DC": ".CO",
    "FH": ".HE",
    "NO": ".OL",
    "CN": ".TO",
    "AU": ".AX",
    "JP": ".T",
    "HK": ".HK",
}

# Prefer regulated primary exchanges (XETRA, NYSE, NASDAQ, Euronext, LSE) over generic US composite ("US", which includes illiquid OTC Pink Sheets)
PREFERRED_EXCH_ORDER = ["GY", "GR", "UN", "UW", "UQ", "NA", "LN", "SW", "FP", "GF", "UA", "UP", "US"]
WKN_PREFERRED_EXCH_ORDER = ["GY", "GR", "NA", "LN", "SW", "FP", "GF", "UW", "UQ", "UN", "US"]
OTC_EXCHANGE_CODES = {"PNK", "OTC", "OTCMKTS", "OTCPK", "OBB", "YHD", "GREY"}

ISIN_RE = re.compile(r"^[A-Z]{2}[A-Z0-9]{9}[0-9]$")
WKN_RE = re.compile(r"^[A-Z0-9]{6}$")


def http_json(
    url: str,
    payload: Any | None = None,
    headers: dict[str, str] | None = None,
    timeout: int = 15,
) -> Any:
    req_headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    if data is not None:
        req_headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=req_headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def parse_iso_date(raw: str) -> dt.date:
    try:
        return dt.date.fromisoformat(raw.strip())
    except ValueError as exc:
        raise ValueError(f'Invalid date "{raw}". Expected YYYY-MM-DD.') from exc


def yahoo_search(query: str) -> list[dict[str, Any]]:
    encoded = urllib.parse.quote(query)
    url = f"https://query2.finance.yahoo.com/v1/finance/search?q={encoded}&quotesCount=8&newsCount=0"
    res = http_json(url)
    quotes = res.get("quotes") or []
    return [q for q in quotes if q.get("symbol") and q.get("quoteType") in {"EQUITY", "ETF", "INDEX", "MUTUALFUND"}]


def openfigi_lookup(id_type: str, id_value: str) -> list[dict[str, Any]]:
    res = http_json(
        "https://api.openfigi.com/v3/mapping",
        payload=[{"idType": id_type, "idValue": id_value}],
    )
    if not isinstance(res, list) or not res:
        return []
    first = res[0]
    if "error" in first or not first.get("data"):
        return []
    return [d for d in first["data"] if d.get("ticker")]


def fetch_yahoo_chart(symbol: str, start: dt.date, end: dt.date) -> dict[str, Any] | None:
    p1 = int(dt.datetime(start.year, start.month, start.day, tzinfo=dt.timezone.utc).timestamp())
    # Add 1 day so the end date itself is included
    end_plus = end + dt.timedelta(days=1)
    p2 = int(dt.datetime(end_plus.year, end_plus.month, end_plus.day, tzinfo=dt.timezone.utc).timestamp())
    encoded = urllib.parse.quote(symbol)
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}?period1={p1}&period2={p2}&interval=1d"
    try:
        data = http_json(url)
    except urllib.error.HTTPError:
        return None
    results = (data.get("chart") or {}).get("result") or []
    if not results:
        return None
    result = results[0]
    timestamps = result.get("timestamp") or []
    quotes = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    closes = quotes.get("close") or []
    if not timestamps or not closes:
        return None
    return result


def candidate_symbols_from_figi(
    records: list[dict[str, Any]],
    prefer_european: bool = False,
) -> list[tuple[str, str]]:
    """Build ordered (yahoo_symbol, figi_name) candidates from OpenFIGI matches."""
    order = WKN_PREFERRED_EXCH_ORDER if prefer_european else PREFERRED_EXCH_ORDER

    def rank(rec: dict[str, Any]) -> tuple[int, int]:
        exch = rec.get("exchCode") or ""
        exch_rank = order.index(exch) if exch in order else 99
        sec_rank = 0 if rec.get("marketSector") == "Equity" else 1
        return (sec_rank, exch_rank)

    ordered = sorted(records, key=rank)
    seen: set[str] = set()
    candidates: list[tuple[str, str]] = []
    for rec in ordered:
        ticker = str(rec.get("ticker", "")).strip().replace(" ", "-")
        exch = str(rec.get("exchCode", "")).strip()
        name = str(rec.get("name", "")).strip()
        if not ticker or exch not in EXCH_TO_YAHOO_SUFFIX:
            continue
        symbol = f"{ticker}{EXCH_TO_YAHOO_SUFFIX[exch]}"
        if symbol not in seen:
            seen.add(symbol)
            candidates.append((symbol, name))
    return candidates


def is_otc_chart(chart: dict[str, Any]) -> bool:
    meta = chart.get("meta") or {}
    exch_code = str(meta.get("exchangeName") or "").upper()
    full_exch = str(meta.get("fullExchangeName") or "").upper()
    return exch_code in OTC_EXCHANGE_CODES or "OTC" in full_exch or "PINK" in full_exch


def resolve_and_fetch(identifier: str, start: dt.date, end: dt.date) -> dict[str, Any]:
    clean_id = re.sub(r"\s+", "", identifier).upper()
    if not clean_id:
        raise ValueError("Please provide an ISIN or WKN.")

    is_isin = bool(ISIN_RE.match(clean_id))
    is_wkn = bool(WKN_RE.match(clean_id))

    candidates: list[tuple[str, str]] = []

    if is_isin:
        # Try Yahoo Finance search directly for ISIN first
        for q in yahoo_search(clean_id):
            sym = str(q["symbol"])
            nm = str(q.get("longname") or q.get("shortname") or sym)
            candidates.append((sym, nm))
        # Also include OpenFIGI primary exchange candidates as fallback
        candidates.extend(candidate_symbols_from_figi(openfigi_lookup("ID_ISIN", clean_id)))
    elif is_wkn:
        # Resolve WKN via OpenFIGI ID_WERTPAPIER first (preferring XETRA/European primary exchanges)
        figi_matches = openfigi_lookup("ID_WERTPAPIER", clean_id)
        candidates.extend(candidate_symbols_from_figi(figi_matches, prefer_european=True))
        # Fallback: search Yahoo directly
        if not candidates:
            for q in yahoo_search(clean_id):
                sym = str(q["symbol"])
                nm = str(q.get("longname") or q.get("shortname") or sym)
                candidates.append((sym, nm))
    else:
        raise ValueError(
            f'"{identifier}" does not look like a valid ISIN (12 characters, e.g. IE00B4L5Y983) '
            f'or WKN (6 alphanumeric characters, e.g. A0RPWH / 870747).'
        )

    if not candidates:
        raise RuntimeError(
            f'Could not resolve "{clean_id}" via Yahoo Finance or OpenFIGI. '
            "Please check the ISIN or WKN and try again."
        )

    # Deduplicate candidate symbols while preserving order
    deduped: list[tuple[str, str]] = []
    seen_syms: set[str] = set()
    for sym, nm in candidates:
        if sym not in seen_syms:
            seen_syms.add(sym)
            deduped.append((sym, nm))

    chosen_chart: dict[str, Any] | None = None
    chosen_symbol = ""
    fallback_name = ""

    otc_fallback: tuple[dict[str, Any], str, str] | None = None

    for sym, nm in deduped[:10]:
        chart = fetch_yahoo_chart(sym, start, end)
        if chart is None:
            continue
        if is_otc_chart(chart):
            if otc_fallback is None:
                otc_fallback = (chart, sym, nm)
            continue
        chosen_chart = chart
        chosen_symbol = sym
        fallback_name = nm
        break

    if chosen_chart is None and otc_fallback is not None:
        chosen_chart, chosen_symbol, fallback_name = otc_fallback

    if chosen_chart is None:
        raise RuntimeError(
            f'Resolved "{clean_id}" (candidates: {", ".join(s for s, _ in deduped[:4])}), '
            f"but no daily closing prices were returned for {start.isoformat()} to {end.isoformat()}."
        )

    meta = chosen_chart.get("meta") or {}
    name = str(meta.get("longName") or meta.get("shortName") or fallback_name or chosen_symbol).strip()
    currency = str(meta.get("currency") or "USD").strip()
    exchange = str(meta.get("fullExchangeName") or meta.get("exchangeName") or "Yahoo Finance").strip()

    timestamps = chosen_chart.get("timestamp") or []
    quotes = ((chosen_chart.get("indicators") or {}).get("quote") or [{}])[0]
    closes = quotes.get("close") or []

    by_date: dict[str, float] = {}
    for ts, close_val in zip(timestamps, closes):
        if close_val is None:
            continue
        close_f = float(close_val)
        if close_f <= 0:
            continue
        day_str = dt.datetime.fromtimestamp(int(ts), tz=dt.timezone.utc).date().isoformat()
        if start.isoformat() <= day_str <= end.isoformat():
            by_date[day_str] = round(close_f, 4)

    points = sorted(by_date.items(), key=lambda x: x[0])
    if len(points) < 2:
        raise RuntimeError(
            f'Only {len(points)} closing price point(s) found for {name} ({chosen_symbol}) '
            f"between {start.isoformat()} and {end.isoformat()}."
        )

    up_days = 0
    down_days = 0
    unchanged_days = 0
    for i in range(1, len(points)):
        prev_c = points[i - 1][1]
        curr_c = points[i][1]
        if curr_c > prev_c:
            up_days += 1
        elif curr_c < prev_c:
            down_days += 1
        else:
            unchanged_days += 1

    if up_days + down_days == 0:
        raise RuntimeError(f"All closing prices for {name} ({chosen_symbol}) were identical.")

    return {
        "identifier": clean_id,
        "idType": "ISIN" if is_isin else "WKN",
        "symbol": chosen_symbol,
        "name": name,
        "currency": currency,
        "source": f"Yahoo Finance ({exchange}, {chosen_symbol})",
        "points": points,
        "startDate": points[0][0],
        "endDate": points[-1][0],
        "evaluatedDays": up_days + down_days,
        "upDays": up_days,
        "downDays": down_days,
        "skippedDays": unchanged_days,
    }


def save_csv(result: dict[str, Any], out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    now = dt.datetime.now()
    safe_id = re.sub(r"[^A-Za-z0-9_-]", "", result["identifier"])
    filename = f"{now.strftime('%Y-%m-%d_%H%M%S')}_{safe_id}.csv"
    filepath = out_dir / filename

    with filepath.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["date", "close", "name", "currency", "identifier", "symbol", "source"])
        for date_str, close_val in result["points"]:
            writer.writerow(
                [
                    date_str,
                    f"{close_val:.4f}".rstrip("0").rstrip("."),
                    result["name"],
                    result["currency"],
                    result["identifier"],
                    result["symbol"],
                    result["source"],
                ]
            )

    return filepath


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    default_out = repo_root / "data" / "markets"
    today_iso = dt.date.today().isoformat()
    default_start = f"{dt.date.today().year - 1}-12-31"

    parser = argparse.ArgumentParser(
        description="Fetch daily closing price CSV by ISIN or WKN for Beat the Market."
    )
    parser.add_argument("--id", dest="identifier", help="ISIN (12 chars) or WKN (6 chars)")
    parser.add_argument(
        "--start",
        default=None,
        help=f"Start date YYYY-MM-DD (default: {default_start})",
    )
    parser.add_argument(
        "--end",
        default=None,
        help=f"End date YYYY-MM-DD (default: today, {today_iso})",
    )
    parser.add_argument(
        "--out-dir",
        default=str(default_out),
        help=f"Output folder for CSV files (default: {default_out})",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print machine-readable JSON result to stdout",
    )

    args = parser.parse_args()

    try:
        identifier = args.identifier
        start_raw = args.start
        end_raw = args.end

        if not identifier:
            print("Beat the Market — Real Market CSV Fetcher")
            print("-" * 44)
            identifier = input("Enter ISIN or WKN (e.g. IE00B4L5Y983 or 870747): ").strip()
            if not start_raw:
                start_raw = (
                    input(f"Start date YYYY-MM-DD [default: {default_start}]: ").strip()
                    or default_start
                )
            if not end_raw:
                end_raw = (
                    input(f"End date   YYYY-MM-DD [default: {today_iso}]: ").strip()
                    or today_iso
                )
        else:
            start_raw = start_raw or default_start
            end_raw = end_raw or today_iso

        start_date = parse_iso_date(start_raw)
        end_date = parse_iso_date(end_raw)
        if start_date >= end_date:
            raise ValueError("Start date must be strictly before end date.")

        result = resolve_and_fetch(identifier, start_date, end_date)
        filepath = save_csv(result, Path(args.out_dir))

        output_payload = {
            "filename": filepath.name,
            "path": os.path.relpath(filepath, repo_root),
            "name": result["name"],
            "identifier": result["identifier"],
            "idType": result["idType"],
            "symbol": result["symbol"],
            "currency": result["currency"],
            "source": result["source"],
            "startDate": result["startDate"],
            "endDate": result["endDate"],
            "evaluatedDays": result["evaluatedDays"],
            "upDays": result["upDays"],
            "downDays": result["downDays"],
            "skippedDays": result["skippedDays"],
        }

        if args.json:
            print(json.dumps(output_payload))
        else:
            print()
            print(f"Resolved : {result['name']} ({result['symbol']}, {result['currency']})")
            print(f"Source   : {result['source']}")
            print(f"Range    : {result['startDate']} -> {result['endDate']}")
            print(
                f"Stats    : T = {result['evaluatedDays']} evaluated days "
                f"(▲ {result['upDays']} up, ▼ {result['downDays']} down, "
                f"{result['skippedDays']} unchanged skipped)"
            )
            print(f"Saved CSV: {output_payload['path']}")

        return 0
    except Exception as exc:  # noqa: BLE001
        if args.json:
            print(json.dumps({"error": str(exc)}), file=sys.stderr)
        else:
            print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
