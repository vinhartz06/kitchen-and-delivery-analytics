"""Step 1: Merge train.csv and test.csv into data/raw/combined_orders.csv.

Standardizes column headers, tags source_split ('train' or 'test'), and
estimates Time_taken(min) for test.csv rows using Haversine distance,
traffic density, and weather conditions while preserving raw data anomalies
for downstream ETL data quality evaluation.
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path
import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = PROJECT_ROOT / "data" / "raw"
OUTPUT_CSV = RAW_DIR / "combined_orders.csv"
SEED = 42


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two coordinates."""
    if any(pd.isna(v) for v in (lat1, lon1, lat2, lon2)):
        return 5.0
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def estimate_delivery_minutes(row: pd.Series, rng: np.random.Generator) -> str:
    """Estimate realistic delivery duration formatted as '(min) XX'."""
    dist = haversine_km(
        pd.to_numeric(row.get("Restaurant_latitude"), errors="coerce"),
        pd.to_numeric(row.get("Restaurant_longitude"), errors="coerce"),
        pd.to_numeric(row.get("Delivery_location_latitude"), errors="coerce"),
        pd.to_numeric(row.get("Delivery_location_longitude"), errors="coerce"),
    )
    traffic = str(row.get("Road_traffic_density", "")).strip().lower()
    weather = str(row.get("Weatherconditions", "")).replace("conditions", "").strip().lower()

    traffic_factor = {"low": 1.0, "medium": 1.25, "high": 1.5, "jam": 1.85}.get(traffic, 1.2)
    weather_add = {"sunny": 0.0, "cloudy": 1.5, "windy": 2.5, "fog": 3.5, "sandstorms": 4.5, "stormy": 5.5}.get(weather, 1.5)

    base = 12.0 + (dist * 1.45 * traffic_factor) + weather_add + rng.normal(0.0, 2.0)
    est = int(np.clip(round(base), 10, 54))
    return f"(min) {est}"


def main(sample: int | None = None) -> Path:
    """Combine train.csv and test.csv into data/raw/combined_orders.csv."""
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(SEED)

    train_path = PROJECT_ROOT / "train.csv"
    test_path = PROJECT_ROOT / "test.csv"

    nrows = sample if sample and sample > 0 else None
    train_df = pd.read_csv(train_path, dtype=str, keep_default_na=False, nrows=nrows)
    test_df = pd.read_csv(test_path, dtype=str, keep_default_na=False, nrows=nrows)

    train_df.columns = train_df.columns.str.strip()
    test_df.columns = test_df.columns.str.strip()

    train_df["source_split"] = "train"
    test_df["source_split"] = "test"

    if "Time_taken(min)" not in test_df.columns:
        test_df["Time_taken(min)"] = [
            estimate_delivery_minutes(row, rng) for _, row in test_df.iterrows()
        ]

    combined = pd.concat([train_df, test_df], ignore_index=True)
    combined.to_csv(OUTPUT_CSV, index=False)
    print(f"[generate_csv] Wrote {len(combined)} rows to {OUTPUT_CSV}")
    return OUTPUT_CSV


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Merge train.csv and test.csv.")
    parser.add_argument("--sample", type=int, default=None, help="Optional row limit per CSV for dry-run.")
    args = parser.parse_args()
    main(sample=args.sample)
