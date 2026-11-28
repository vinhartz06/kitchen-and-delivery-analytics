"""Step 2: Generate semi-structured & unstructured JSON sources.

Reads data/raw/combined_orders.csv and creates:
- data/raw/kitchen_telemetry_logs.json (1-to-1 via cleaned order_id)
- data/raw/customer_reviews.json (review_text correlated with prep/delivery)
"""

from __future__ import annotations

import argparse
import json
import re
from datetime import datetime
from pathlib import Path
import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = PROJECT_ROOT / "data" / "raw"
INPUT_CSV = RAW_DIR / "combined_orders.csv"
TELEMETRY_JSON = RAW_DIR / "kitchen_telemetry_logs.json"
REVIEWS_JSON = RAW_DIR / "customer_reviews.json"
SEED = 42

STATIONS = ["Grill", "Fryer", "Beverage", "Assembly"]
PACKAGING_TYPES = ["Standard Box", "Thermal Foil", "Leak-Proof Container"]
COMMISSION_RATES = [0.15, 0.18, 0.20, 0.22, 0.25]

REVIEW_TEMPLATES = {
    "Makanan Dingin": [
        "Makanan sampai sudah dingin karena proses tunggu terlalu lama.",
        "Suhu makanan menurun saat diterima, perlu kemasan penahan panas lebih baik.",
        "Pesanan lengkap namun makanan sudah tidak hangat ketika kurir tiba.",
    ],
    "Kemasan Tumpah": [
        "Kuah sedikit tumpah di dalam kantong, kemasan kurang rapat saat diantar.",
        "Kotak kemasan penyok dan sebagian isi makanan bocor di perjalanan.",
        "Packaging kurang aman untuk kondisi jalanan ramai, ada bagian yang tumpah.",
    ],
    "Pengiriman Lama": [
        "Waktu pengantaran jauh lebih lama dari estimasi, kurir terjebak macet.",
        "Pesanan datang terlambat lebih dari setengah jam dari waktu pemesanan.",
        "Proses pengiriman sangat lambat sehingga harus menunggu lama.",
    ],
    "Layanan Memuaskan": [
        "Pesanan cepat sampai, makanan masih hangat dan kemasan rapi.",
        "Pelayanan dapur dan kurir sangat baik, pengiriman tepat waktu.",
        "Rasa terjaga, pengemasan aman, dan durasi antar sesuai harapan.",
    ],
}


def _parse_mins_diff(order_time: str, picked_time: str) -> float:
    """Compute minutes between Time_Orderd and Time_Order_picked, fallback 10."""
    try:
        t1 = datetime.strptime(order_time.strip(), "%H:%M:%S")
        t2 = datetime.strptime(picked_time.strip(), "%H:%M:%S")
        diff = (t2 - t1).total_seconds() / 60.0
        if diff < 0:
            diff += 24 * 60
        return diff if 0 <= diff <= 120 else 10.0
    except Exception:
        return 10.0


def _parse_delivery_mins(val: str) -> float:
    """Extract numeric minutes from '(min) XX', fallback 25."""
    match = re.search(r"(\d+(?:\.\d+)?)", str(val))
    return float(match.group(1)) if match else 25.0


def _pick_station(order_type: str, rng: np.random.Generator) -> str:
    otype = order_type.strip().lower()
    if "drink" in otype:
        probs = [0.05, 0.05, 0.80, 0.10]
    elif "snack" in otype:
        probs = [0.30, 0.45, 0.05, 0.20]
    elif "buffet" in otype or "meal" in otype:
        probs = [0.40, 0.20, 0.05, 0.35]
    else:
        probs = [0.25, 0.25, 0.25, 0.25]
    return str(rng.choice(STATIONS, p=probs))


def _pick_gross_amount(order_type: str, multi_deliv: str, rng: np.random.Generator) -> float:
    otype = order_type.strip().lower()
    base = {"drinks": 45000, "snack": 65000, "meal": 115000, "buffet": 185000}.get(otype, 90000)
    try:
        mult = max(1, int(float(multi_deliv.strip())))
    except Exception:
        mult = 1
    amount = base * (1.0 + 0.15 * (mult - 1)) * rng.uniform(0.8, 1.35)
    return float(round(amount / 500.0) * 500.0)


def _pick_review_text(
    prep_mins: float,
    delivery_mins: float,
    packaging: str,
    weather: str,
    multi_deliv: str,
    rng: np.random.Generator,
) -> str:
    w_clean = weather.replace("conditions", "").strip().lower()
    try:
        mult = int(float(multi_deliv.strip()))
    except Exception:
        mult = 0

    if packaging == "Standard Box" and (w_clean in {"stormy", "windy"} or mult >= 2) and rng.random() < 0.55:
        cat = "Kemasan Tumpah"
    elif delivery_mins > 30 and packaging != "Thermal Foil" and rng.random() < 0.5:
        cat = "Makanan Dingin"
    elif delivery_mins > 30 or prep_mins > 15:
        cat = "Pengiriman Lama"
    else:
        cat = "Layanan Memuaskan"

    return str(rng.choice(REVIEW_TEMPLATES[cat]))


def main(sample: int | None = None) -> tuple[Path, Path]:
    """Generate kitchen_telemetry_logs.json and customer_reviews.json."""
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(SEED)

    nrows = sample if sample and sample > 0 else None
    df = pd.read_csv(INPUT_CSV, dtype=str, keep_default_na=False, nrows=nrows)

    df["order_id"] = df["ID"].str.strip()
    df = df.drop_duplicates(subset=["order_id"], keep="first").reset_index(drop=True)

    telemetry_records = []
    review_records = []

    for _, row in df.iterrows():
        oid = row["order_id"]
        station = _pick_station(row.get("Type_of_order", ""), rng)
        packaging = str(rng.choice(PACKAGING_TYPES, p=[0.45, 0.35, 0.20]))
        gross = _pick_gross_amount(row.get("Type_of_order", ""), row.get("multiple_deliveries", "1"), rng)
        comm_pct = float(rng.choice(COMMISSION_RATES))

        prep_mins = _parse_mins_diff(row.get("Time_Orderd", ""), row.get("Time_Order_picked", ""))
        deliv_mins = _parse_delivery_mins(row.get("Time_taken(min)", ""))
        review_text = _pick_review_text(
            prep_mins,
            deliv_mins,
            packaging,
            row.get("Weatherconditions", ""),
            row.get("multiple_deliveries", "0"),
            rng,
        )

        telemetry_records.append(
            {
                "order_id": oid,
                "kitchen_station": station,
                "packaging_type": packaging,
                "gross_amount": gross,
                "commission_pct": comm_pct,
            }
        )
        review_records.append({"order_id": oid, "review_text": review_text})

    with TELEMETRY_JSON.open("w", encoding="utf-8") as f:
        json.dump(telemetry_records, f, ensure_ascii=False, indent=2)

    with REVIEWS_JSON.open("w", encoding="utf-8") as f:
        json.dump(review_records, f, ensure_ascii=False, indent=2)

    print(f"[generate_json] Wrote {len(telemetry_records)} records to {TELEMETRY_JSON} and {REVIEWS_JSON}")
    return TELEMETRY_JSON, REVIEWS_JSON


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Generate kitchen telemetry and customer review JSON files.")
    parser.add_argument("--sample", type=int, default=None, help="Optional row limit for dry-run.")
    args = parser.parse_args()
    main(sample=args.sample)
