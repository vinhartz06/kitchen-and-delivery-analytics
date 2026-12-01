"""Step 3: Generate weekly settlement PDF reports per branch.

Reads data/raw/combined_orders.csv and data/raw/kitchen_telemetry_logs.json,
aggregates net revenue by (week_number, restaurant_code), and writes
data/raw/settlement_pdfs/settlement_week_XX.pdf with ~10-15% controlled
discrepancy branches for ETL audit testing.
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
import numpy as np
import pandas as pd
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = PROJECT_ROOT / "data" / "raw"
INPUT_CSV = RAW_DIR / "combined_orders.csv"
TELEMETRY_JSON = RAW_DIR / "kitchen_telemetry_logs.json"
PDF_DIR = RAW_DIR / "settlement_pdfs"
SEED = 42


def _extract_restaurant_code(delivery_person_id: str) -> str:
    cleaned = str(delivery_person_id).strip().upper()
    match = re.match(r"^([A-Z0-9]+?)DEL\d+", cleaned)
    return match.group(1) if match else cleaned[:10] or "UNKNOWN"


def _write_week_pdf(pdf_path: Path, week_num: int, rows_df: pd.DataFrame) -> None:
    doc = SimpleDocTemplate(str(pdf_path), pagesize=A4, topMargin=36, bottomMargin=36)
    styles = getSampleStyleSheet()
    elements = [
        Paragraph(f"Weekly Partner Settlement Report - Week {week_num:02d}", styles["Title"]),
        Paragraph("Kitchen & Delivery Analytics | Enterprise Data System", styles["Normal"]),
        Spacer(1, 14),
    ]

    table_data = [["Restaurant Code", "Week", "Orders", "Gross Amount (IDR)", "Net Payout (IDR)"]]
    for _, r in rows_df.iterrows():
        table_data.append(
            [
                r["restaurant_code"],
                f"{int(r['week_number']):02d}",
                str(int(r["order_count"])),
                f"{r['gross_amount']:,.2f}",
                f"{r['pdf_claimed_payout']:,.2f}",
            ]
        )

    table = Table(table_data, repeatRows=1, colWidths=[115, 45, 55, 130, 130])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("ALIGN", (0, 0), (0, -1), "LEFT"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
            ]
        )
    )
    elements.append(table)
    doc.build(elements)


def main(sample: int | None = None) -> Path:
    """Generate weekly settlement PDF files under data/raw/settlement_pdfs/."""
    PDF_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(SEED)

    nrows = sample if sample and sample > 0 else None
    orders_df = pd.read_csv(INPUT_CSV, dtype=str, keep_default_na=False, nrows=nrows)
    orders_df["order_id"] = orders_df["ID"].str.strip()
    orders_df = orders_df.drop_duplicates(subset=["order_id"], keep="first").copy()

    with TELEMETRY_JSON.open("r", encoding="utf-8") as f:
        telemetry_df = pd.DataFrame(json.load(f))

    merged = orders_df.merge(telemetry_df, on="order_id", how="inner")
    merged["restaurant_code"] = merged["Delivery_person_ID"].apply(_extract_restaurant_code)

    # Filter to valid orders matching etl_pipeline.py rules so Matched/Discrepancy aligns
    parsed_dates = pd.to_datetime(merged["Order_Date"].str.strip(), format="%d-%m-%Y", errors="coerce")
    t_ord = pd.to_datetime(merged["Time_Orderd"].str.strip(), format="%H:%M:%S", errors="coerce")
    t_pick = pd.to_datetime(merged["Time_Order_picked"].str.strip(), format="%H:%M:%S", errors="coerce")
    prep_mins = (t_pick - t_ord).dt.total_seconds() / 60.0
    prep_mins = prep_mins.where(prep_mins >= 0, prep_mins + 24 * 60)
    deliv_mins = pd.to_numeric(
        merged["Time_taken(min)"].astype(str).str.extract(r"(\d+(?:\.\d+)?)")[0],
        errors="coerce",
    )

    valid_mask = (
        parsed_dates.notna()
        & t_ord.notna()
        & t_pick.notna()
        & prep_mins.between(0, 180)
        & deliv_mins.notna()
        & (deliv_mins >= 0)
    )
    merged = merged[valid_mask].copy()
    merged["week_number"] = parsed_dates.loc[merged.index].dt.isocalendar().week.astype(int)

    merged["gross_amount"] = pd.to_numeric(merged["gross_amount"], errors="coerce").fillna(0.0)
    merged["commission_pct"] = pd.to_numeric(merged["commission_pct"], errors="coerce").fillna(0.2)
    merged["net_revenue"] = (merged["gross_amount"] * (1.0 - merged["commission_pct"])).round(2)

    agg = (
        merged.groupby(["week_number", "restaurant_code"], as_index=False)
        .agg(
            order_count=("order_id", "count"),
            gross_amount=("gross_amount", "sum"),
            system_net_revenue=("net_revenue", "sum"),
        )
        .sort_values(["week_number", "restaurant_code"])
    )

    # Inject controlled discrepancy in ~12% of branch-week records (between 10% and 15%)
    discrepancy_mask = rng.random(len(agg)) < 0.12
    if len(agg) > 0 and not discrepancy_mask.any():
        discrepancy_mask[0] = True

    payouts = agg["system_net_revenue"].to_numpy(dtype=float).copy()
    for idx in np.where(discrepancy_mask)[0]:
        delta = float(rng.choice([-1, 1]) * rng.uniform(0.02, 0.06) * payouts[idx])
        payouts[idx] = max(0.0, round(payouts[idx] + delta, 2))
    agg["pdf_claimed_payout"] = np.round(payouts, 2)

    generated_count = 0
    for week_num, week_df in agg.groupby("week_number"):
        pdf_path = PDF_DIR / f"settlement_week_{int(week_num):02d}.pdf"
        _write_week_pdf(pdf_path, int(week_num), week_df)
        generated_count += 1

    print(f"[generate_pdfs] Generated {generated_count} weekly PDF files in {PDF_DIR}")
    return PDF_DIR


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Generate weekly settlement PDF reports.")
    parser.add_argument("--sample", type=int, default=None, help="Optional row limit for dry-run.")
    args = parser.parse_args()
    main(sample=args.sample)
