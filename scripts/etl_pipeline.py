"""Task 4: Hybrid ETL Pipeline & 5-Dimension Data Quality Evaluation.

Extracts:
  - data/raw/combined_orders.csv (structured)
  - data/raw/kitchen_telemetry_logs.json (semi-structured)
  - data/raw/customer_reviews.json (unstructured text)
  - data/raw/settlement_pdfs/settlement_week_XX.pdf (unstructured PDF via pdfplumber)

Transforms & Evaluates Data Quality:
  - Uniqueness, Completeness, Validity, Consistency, Timeliness & Accuracy
  - Derived metrics: kitchen_prep_mins, courier_delivery_mins, distance_km (Haversine),
    commission_amount, net_revenue, complaint_category
  - Weekly PDF settlement reconciliation (Matched vs Discrepancy)

Loads:
  - PostgreSQL / Supabase Star Schema (dim_branch, dim_time, dim_environment,
    fact_orders, fact_settlement_audit, etl_quality_logs)
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = PROJECT_ROOT / "data" / "raw"
COMBINED_CSV = RAW_DIR / "combined_orders.csv"
TELEMETRY_JSON = RAW_DIR / "kitchen_telemetry_logs.json"
REVIEWS_JSON = RAW_DIR / "customer_reviews.json"
PDF_DIR = RAW_DIR / "settlement_pdfs"

CITY_NORMALIZATION = {
    "metropolitian": "Metropolitan",
    "metropolitan": "Metropolitan",
    "urban": "Urban",
    "semi-urban": "Semi-Urban",
}

COMPLAINT_RULES = [
    ("Kemasan Tumpah", ("tumpah", "bocor", "kemasan", "penyok", "packaging")),
    ("Makanan Dingin", ("dingin", "tidak hangat", "suhu makanan")),
    ("Pengiriman Lama", ("lama", "terlambat", "macet", "lambat")),
]


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in km between restaurant and delivery location."""
    if any(pd.isna(v) for v in (lat1, lon1, lat2, lon2)):
        return 0.0
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    return round(2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a)), 2)


def extract_restaurant_code(delivery_person_id: str) -> str:
    """Extract branch code (e.g., INDORES13) from Delivery_person_ID."""
    cleaned = str(delivery_person_id).strip().upper()
    match = re.match(r"^([A-Z0-9]+?)DEL\d+", cleaned)
    return match.group(1) if match else (cleaned[:10] or "UNKNOWN")


def classify_complaint(review_text: str) -> str:
    """Map unstructured customer review text into standardized complaint categories."""
    text = str(review_text).lower()
    for category, keywords in COMPLAINT_RULES:
        if any(kw in text for kw in keywords):
            return category
    return "Layanan Memuaskan"


def compute_shift_period(hour: int) -> str:
    """Assign operational shift period based on order_hour."""
    if 11 <= hour <= 14:
        return "Lunch Peak"
    if 18 <= hour <= 21:
        return "Dinner Peak"
    return "Off-Peak"


def extract_pdf_settlements(pdf_dir: Path) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Extract weekly branch settlement payouts from PDF reports using pdfplumber."""
    import pdfplumber

    pdf_files = sorted(pdf_dir.glob("settlement_week_*.pdf"))
    records: list[dict[str, Any]] = []

    for pdf_path in pdf_files:
        with pdfplumber.open(pdf_path) as pdf:
            for page in pdf.pages:
                for table in page.extract_tables() or []:
                    for row in table:
                        if not row or len(row) < 5:
                            continue
                        code = str(row[0] or "").strip()
                        if not code or code.lower().startswith("restaurant"):
                            continue
                        week_str = str(row[1] or "").strip()
                        payout_str = str(row[4] or "").replace(",", "").strip()
                        try:
                            records.append(
                                {
                                    "restaurant_code": code.upper(),
                                    "week_number": int(week_str),
                                    "pdf_filename": pdf_path.name,
                                    "pdf_claimed_payout": round(float(payout_str), 2),
                                }
                            )
                        except ValueError:
                            continue

    pdf_df = pd.DataFrame(records)
    log_meta = {
        "source_name": "settlement_pdfs",
        "raw_row_count": len(pdf_df),
        "valid_row_count": len(pdf_df),
        "duplicate_removed": 0,
        "null_imputed": 0,
    }
    return pdf_df, log_meta


def extract_sources(sample: int | None = None) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, dict[str, Any]]:
    """Extract CSV, JSON, and PDF sources."""
    nrows = sample if sample and sample > 0 else None
    orders_df = pd.read_csv(COMBINED_CSV, dtype=str, keep_default_na=False, nrows=nrows)

    with TELEMETRY_JSON.open("r", encoding="utf-8") as f:
        telemetry_df = pd.DataFrame(json.load(f))
    with REVIEWS_JSON.open("r", encoding="utf-8") as f:
        reviews_df = pd.DataFrame(json.load(f))

    pdf_df, pdf_meta = extract_pdf_settlements(PDF_DIR)
    print(
        f"[Extract] CSV={len(orders_df)} rows | Telemetry={len(telemetry_df)} | "
        f"Reviews={len(reviews_df)} | PDF rows={len(pdf_df)}"
    )
    return orders_df, telemetry_df, reviews_df, pdf_df, pdf_meta


def clean_and_measure_dq(
    orders_df: pd.DataFrame, telemetry_df: pd.DataFrame, reviews_df: pd.DataFrame
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    """Clean anomalies and measure Uniqueness, Completeness, Validity, Consistency."""
    quality_logs: list[dict[str, Any]] = []

    # 1. Consistency: strip whitespace & normalize 'NaN' strings to actual NaN
    raw_csv_count = len(orders_df)
    df = orders_df.copy()
    for col in df.columns:
        df[col] = df[col].astype(str).str.strip()
        df[col] = df[col].replace({"NaN": np.nan, "nan": np.nan, "": np.nan, "conditions NaN": np.nan})

    df["order_id"] = df["ID"]
    df = df.dropna(subset=["order_id"]).copy()

    # 2. Uniqueness: deduplicate CSV and JSON on order_id
    before_dedup = len(df)
    df = df.drop_duplicates(subset=["order_id"], keep="first").copy()
    csv_dups = before_dedup - len(df)

    tel_raw = len(telemetry_df)
    telemetry_clean = telemetry_df.copy()
    telemetry_clean["order_id"] = telemetry_clean["order_id"].astype(str).str.strip()
    telemetry_clean = telemetry_clean.drop_duplicates(subset=["order_id"], keep="first")
    tel_dups = tel_raw - len(telemetry_clean)

    rev_raw = len(reviews_df)
    reviews_clean = reviews_df.copy()
    reviews_clean["order_id"] = reviews_clean["order_id"].astype(str).str.strip()
    reviews_clean = reviews_clean.drop_duplicates(subset=["order_id"], keep="first")
    rev_dups = rev_raw - len(reviews_clean)

    # 3. Completeness: drop rows missing mandatory timestamps; impute categorical & numeric nulls
    before_time_drop = len(df)
    df = df.dropna(subset=["Order_Date", "Time_Orderd", "Time_Order_picked"]).copy()
    dropped_missing_time = before_time_drop - len(df)

    null_imputed = 0
    df["Weatherconditions"] = (
        df["Weatherconditions"].astype(str).str.replace(r"^conditions\s+", "", regex=True).str.strip()
    )
    df["Weatherconditions"] = df["Weatherconditions"].replace({"nan": np.nan, "NaN": np.nan, "": np.nan})

    for col in ["Weatherconditions", "Road_traffic_density", "City", "Type_of_vehicle"]:
        missing_cnt = int(df[col].isna().sum())
        if missing_cnt > 0:
            mode_vals = df[col].dropna().mode()
            fill_val = str(mode_vals.iloc[0]) if len(mode_vals) > 0 else "Unknown"
            df[col] = df[col].fillna(fill_val)
            null_imputed += missing_cnt

    df["City"] = df["City"].str.lower().map(CITY_NORMALIZATION).fillna("Unknown")

    for num_col, default_val in [("multiple_deliveries", "0"), ("Festival", "No")]:
        missing_cnt = int(df[num_col].isna().sum())
        if missing_cnt > 0:
            df[num_col] = df[num_col].fillna(default_val)
            null_imputed += missing_cnt

    # 4. Validity: parse dates, times, delivery minutes, and ratings (1.0 - 5.0)
    df["parsed_date"] = pd.to_datetime(df["Order_Date"], format="%d-%m-%Y", errors="coerce")
    t_ord = pd.to_datetime(df["Time_Orderd"], format="%H:%M:%S", errors="coerce")
    t_pick = pd.to_datetime(df["Time_Order_picked"], format="%H:%M:%S", errors="coerce")

    prep_mins = (t_pick - t_ord).dt.total_seconds() / 60.0
    prep_mins = prep_mins.where(prep_mins >= 0, prep_mins + 24 * 60)
    df["kitchen_prep_mins"] = prep_mins.round(2)

    df["courier_delivery_mins"] = (
        df["Time_taken(min)"].astype(str).str.extract(r"(\d+(?:\.\d+)?)")[0].astype(float)
    )

    ratings = pd.to_numeric(df["Delivery_person_Ratings"], errors="coerce")
    df["delivery_rating"] = ratings.where((ratings >= 1.0) & (ratings <= 5.0), np.nan).round(1)

    valid_mask = (
        df["parsed_date"].notna()
        & t_ord.notna()
        & t_pick.notna()
        & df["kitchen_prep_mins"].between(0, 180)
        & df["courier_delivery_mins"].notna()
        & (df["courier_delivery_mins"] >= 0)
    )
    df = df[valid_mask].copy()
    df["order_hour"] = t_ord.loc[df.index].dt.hour.astype(int)

    # Merge JSON sources on order_id
    merged = df.merge(telemetry_clean, on="order_id", how="inner").merge(
        reviews_clean, on="order_id", how="inner"
    )

    uniqueness_pct = ((raw_csv_count - csv_dups) / max(raw_csv_count, 1)) * 100.0
    validity_pct = (len(merged) / max(raw_csv_count - csv_dups, 1)) * 100.0
    csv_dq_score = round((uniqueness_pct + validity_pct) / 2.0, 2)

    quality_logs.extend(
        [
            {
                "source_name": "combined_orders.csv",
                "raw_row_count": raw_csv_count,
                "valid_row_count": len(merged),
                "duplicate_removed": csv_dups,
                "null_imputed": null_imputed,
                "dq_score_pct": min(100.0, csv_dq_score),
            },
            {
                "source_name": "kitchen_telemetry_logs.json",
                "raw_row_count": tel_raw,
                "valid_row_count": len(telemetry_clean),
                "duplicate_removed": tel_dups,
                "null_imputed": 0,
                "dq_score_pct": round(((tel_raw - tel_dups) / max(tel_raw, 1)) * 100.0, 2),
            },
            {
                "source_name": "customer_reviews.json",
                "raw_row_count": rev_raw,
                "valid_row_count": len(reviews_clean),
                "duplicate_removed": rev_dups,
                "null_imputed": 0,
                "dq_score_pct": round(((rev_raw - rev_dups) / max(rev_raw, 1)) * 100.0, 2),
            },
        ]
    )
    print(
        f"[Quality] Raw={raw_csv_count}, Valid={len(merged)}, "
        f"DroppedTime={dropped_missing_time}, NullImputed={null_imputed}, DQ={csv_dq_score}%"
    )
    return merged, quality_logs


def transform_metrics(df: pd.DataFrame) -> pd.DataFrame:
    """Compute derived operational, financial, and dimensional attributes."""
    out = df.copy()
    out["restaurant_code"] = out["Delivery_person_ID"].apply(extract_restaurant_code)
    out["city_type"] = out["City"]

    for col in ["Restaurant_latitude", "Restaurant_longitude", "Delivery_location_latitude", "Delivery_location_longitude"]:
        out[col] = pd.to_numeric(out[col], errors="coerce")

    out["distance_km"] = [
        haversine_km(r_lat, r_lon, d_lat, d_lon)
        for r_lat, r_lon, d_lat, d_lon in zip(
            out["Restaurant_latitude"],
            out["Restaurant_longitude"],
            out["Delivery_location_latitude"],
            out["Delivery_location_longitude"],
        )
    ]
    out["multiple_deliveries"] = pd.to_numeric(out["multiple_deliveries"], errors="coerce").fillna(0).astype(int)
    out["gross_amount"] = pd.to_numeric(out["gross_amount"], errors="coerce").fillna(0.0).round(2)
    out["commission_pct"] = pd.to_numeric(out["commission_pct"], errors="coerce").fillna(0.20)
    out["commission_amount"] = (out["gross_amount"] * out["commission_pct"]).round(2)
    out["net_revenue"] = (out["gross_amount"] - out["commission_amount"]).round(2)
    out["complaint_category"] = out["review_text"].apply(classify_complaint)

    out["order_date"] = out["parsed_date"].dt.date
    out["day_of_week"] = out["parsed_date"].dt.day_name()
    out["week_number"] = out["parsed_date"].dt.isocalendar().week.astype(int)
    out["date_key"] = (
        out["parsed_date"].dt.strftime("%Y%m%d").astype(int) * 100 + out["order_hour"]
    )
    out["shift_period"] = out["order_hour"].apply(compute_shift_period)
    out["is_festival"] = out["Festival"].str.strip().str.lower().eq("yes")

    out["weather_condition"] = out["Weatherconditions"].str.title()
    out["traffic_density"] = out["Road_traffic_density"].str.title()
    out["vehicle_type"] = out["Type_of_vehicle"].str.lower()
    return out


def reconcile_pdfs(
    orders_df: pd.DataFrame, pdf_df: pd.DataFrame, pdf_meta: dict[str, Any]
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Reconcile weekly system net_revenue per branch against PDF payouts."""
    sys_agg = (
        orders_df.groupby(["restaurant_code", "week_number"], as_index=False)
        .agg(system_net_revenue=("net_revenue", "sum"))
    )
    sys_agg["system_net_revenue"] = sys_agg["system_net_revenue"].round(2)

    audit_df = sys_agg.merge(pdf_df, on=["restaurant_code", "week_number"], how="inner")
    audit_df["variance_amount"] = (audit_df["system_net_revenue"] - audit_df["pdf_claimed_payout"]).round(2)
    audit_df["audit_status"] = np.where(
        audit_df["variance_amount"].abs() < 0.01, "Matched", "Discrepancy"
    )

    matched_cnt = int((audit_df["audit_status"] == "Matched").sum())
    timeliness_accuracy_pct = round((matched_cnt / max(len(audit_df), 1)) * 100.0, 2)
    pdf_log = {
        **pdf_meta,
        "valid_row_count": len(audit_df),
        "dq_score_pct": timeliness_accuracy_pct,
    }
    print(
        f"[Reconcile] Audited={len(audit_df)} branch-weeks | "
        f"Matched={matched_cnt} | Discrepancy={len(audit_df) - matched_cnt}"
    )
    return audit_df, pdf_log


def get_db_connection():
    """Create PostgreSQL connection using DATABASE_URL or PG* env vars from .env."""
    import psycopg2
    from dotenv import load_dotenv

    load_dotenv(PROJECT_ROOT / ".env")
    db_url = os.getenv("DATABASE_URL")
    if db_url:
        return psycopg2.connect(db_url)
    return psycopg2.connect(
        host=os.getenv("PGHOST", "localhost"),
        port=os.getenv("PGPORT", "5432"),
        dbname=os.getenv("PGDATABASE", "kitchen_delivery_eds"),
        user=os.getenv("PGUSER", "postgres"),
        password=os.getenv("PGPASSWORD", "postgres"),
    )


def load_to_postgres(
    orders_df: pd.DataFrame, audit_df: pd.DataFrame, quality_logs: list[dict[str, Any]]
) -> None:
    """Bulk-load Star Schema dimensions, facts, audit, and DQ logs into PostgreSQL."""
    from psycopg2.extras import execute_values

    conn = get_db_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                # 1. dim_branch
                branches = (
                    orders_df.groupby("restaurant_code", as_index=False)
                    .agg(
                        city_type=("city_type", "first"),
                        latitude=("Restaurant_latitude", "first"),
                        longitude=("Restaurant_longitude", "first"),
                    )
                )
                execute_values(
                    cur,
                    """
                    INSERT INTO dim_branch (restaurant_code, city_type, latitude, longitude)
                    VALUES %s
                    ON CONFLICT (restaurant_code) DO UPDATE SET
                        city_type = EXCLUDED.city_type,
                        latitude = COALESCE(EXCLUDED.latitude, dim_branch.latitude),
                        longitude = COALESCE(EXCLUDED.longitude, dim_branch.longitude)
                    """,
                    [
                        (
                            r.restaurant_code,
                            r.city_type,
                            None if pd.isna(r.latitude) else float(r.latitude),
                            None if pd.isna(r.longitude) else float(r.longitude),
                        )
                        for r in branches.itertuples(index=False)
                    ],
                )
                cur.execute("SELECT restaurant_code, branch_key FROM dim_branch")
                branch_map = dict(cur.fetchall())

                # 2. dim_time
                times = orders_df[
                    ["date_key", "order_date", "day_of_week", "week_number", "order_hour", "shift_period", "is_festival"]
                ].drop_duplicates(subset=["date_key"])
                execute_values(
                    cur,
                    """
                    INSERT INTO dim_time (date_key, order_date, day_of_week, week_number, order_hour, shift_period, is_festival)
                    VALUES %s
                    ON CONFLICT (date_key) DO NOTHING
                    """,
                    [
                        (
                            int(r.date_key),
                            r.order_date,
                            r.day_of_week,
                            int(r.week_number),
                            int(r.order_hour),
                            r.shift_period,
                            bool(r.is_festival),
                        )
                        for r in times.itertuples(index=False)
                    ],
                )

                # 3. dim_environment
                envs = orders_df[["weather_condition", "traffic_density", "vehicle_type"]].drop_duplicates()
                execute_values(
                    cur,
                    """
                    INSERT INTO dim_environment (weather_condition, traffic_density, vehicle_type)
                    VALUES %s
                    ON CONFLICT (weather_condition, traffic_density, vehicle_type) DO NOTHING
                    """,
                    [(r.weather_condition, r.traffic_density, r.vehicle_type) for r in envs.itertuples(index=False)],
                )
                cur.execute("SELECT weather_condition, traffic_density, vehicle_type, env_key FROM dim_environment")
                env_map = {(w, t, v): k for w, t, v, k in cur.fetchall()}

                # 4. fact_orders
                fact_rows = [
                    (
                        r.order_id,
                        int(r.date_key),
                        branch_map[r.restaurant_code],
                        env_map[(r.weather_condition, r.traffic_density, r.vehicle_type)],
                        float(r.kitchen_prep_mins),
                        float(r.courier_delivery_mins),
                        float(r.distance_km),
                        int(r.multiple_deliveries),
                        float(r.gross_amount),
                        float(r.commission_amount),
                        float(r.net_revenue),
                        r.complaint_category,
                        None if pd.isna(r.delivery_rating) else float(r.delivery_rating),
                        r.kitchen_station,
                        r.packaging_type,
                    )
                    for r in orders_df.itertuples(index=False)
                ]
                execute_values(
                    cur,
                    """
                    INSERT INTO fact_orders (
                        order_id, date_key, branch_key, env_key,
                        kitchen_prep_mins, courier_delivery_mins, distance_km,
                        multiple_deliveries, gross_amount, commission_amount, net_revenue,
                        complaint_category, delivery_rating, kitchen_station, packaging_type
                    ) VALUES %s
                    ON CONFLICT (order_id) DO UPDATE SET
                        kitchen_prep_mins = EXCLUDED.kitchen_prep_mins,
                        courier_delivery_mins = EXCLUDED.courier_delivery_mins,
                        net_revenue = EXCLUDED.net_revenue,
                        complaint_category = EXCLUDED.complaint_category
                    """,
                    fact_rows,
                    page_size=2000,
                )

                # 5. fact_settlement_audit
                if not audit_df.empty:
                    audit_rows = [
                        (
                            branch_map[r.restaurant_code],
                            int(r.week_number),
                            r.pdf_filename,
                            float(r.system_net_revenue),
                            float(r.pdf_claimed_payout),
                            float(r.variance_amount),
                            r.audit_status,
                        )
                        for r in audit_df.itertuples(index=False)
                        if r.restaurant_code in branch_map
                    ]
                    execute_values(
                        cur,
                        """
                        INSERT INTO fact_settlement_audit (
                            branch_key, week_number, pdf_filename,
                            system_net_revenue, pdf_claimed_payout, variance_amount, audit_status
                        ) VALUES %s
                        ON CONFLICT (branch_key, week_number) DO UPDATE SET
                            pdf_filename = EXCLUDED.pdf_filename,
                            system_net_revenue = EXCLUDED.system_net_revenue,
                            pdf_claimed_payout = EXCLUDED.pdf_claimed_payout,
                            variance_amount = EXCLUDED.variance_amount,
                            audit_status = EXCLUDED.audit_status
                        """,
                        audit_rows,
                    )

                # 6. etl_quality_logs
                now_ts = datetime.now().astimezone()
                execute_values(
                    cur,
                    """
                    INSERT INTO etl_quality_logs (
                        execution_timestamp, source_name, raw_row_count,
                        valid_row_count, duplicate_removed, null_imputed, dq_score_pct
                    ) VALUES %s
                    """,
                    [
                        (
                            now_ts,
                            log["source_name"],
                            int(log["raw_row_count"]),
                            int(log["valid_row_count"]),
                            int(log["duplicate_removed"]),
                            int(log["null_imputed"]),
                            float(log["dq_score_pct"]),
                        )
                        for log in quality_logs
                    ],
                )
        print(f"[Load] Successfully loaded {len(fact_rows)} orders and {len(audit_df)} audit rows to PostgreSQL.")
    finally:
        conn.close()


def main(sample: int | None = None, dry_run: bool = False) -> None:
    """Run the full Extract -> Clean/DQ -> Transform -> Reconcile -> Load pipeline."""
    orders_raw, telemetry_df, reviews_df, pdf_df, pdf_meta = extract_sources(sample=sample)
    cleaned_df, quality_logs = clean_and_measure_dq(orders_raw, telemetry_df, reviews_df)
    transformed_df = transform_metrics(cleaned_df)
    audit_df, pdf_log = reconcile_pdfs(transformed_df, pdf_df, pdf_meta)
    quality_logs.append(pdf_log)

    if dry_run:
        print("[Dry-Run] Skipping PostgreSQL load. Quality logs summary:")
        for log in quality_logs:
            print(" ", log)
        return

    load_to_postgres(transformed_df, audit_df, quality_logs)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run hybrid ETL pipeline to PostgreSQL Star Schema.")
    parser.add_argument("--sample", type=int, default=None, help="Optional row limit for lightweight dry-run.")
    parser.add_argument("--dry-run", action="store_true", help="Run E-T steps without writing to PostgreSQL.")
    args = parser.parse_args()
    main(sample=args.sample, dry_run=args.dry_run)
