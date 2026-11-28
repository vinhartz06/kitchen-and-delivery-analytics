"""Orchestrator script to generate all hybrid data sources sequentially.

Runs:
1. scripts/generate_csv.py  -> data/raw/combined_orders.csv
2. scripts/generate_json.py -> data/raw/kitchen_telemetry_logs.json & customer_reviews.json
3. scripts/generate_pdfs.py -> data/raw/settlement_pdfs/settlement_week_XX.pdf
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import generate_csv
import generate_json
import generate_pdfs


def main(sample: int | None = None) -> None:
    """Run CSV, JSON, and PDF source generators in sequence."""
    generate_csv.main(sample=sample)
    generate_json.main(sample=sample)
    generate_pdfs.main(sample=sample)
    print("[generate_sources] All hybrid data sources generated successfully.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Orchestrate all hybrid data source generators.")
    parser.add_argument("--sample", type=int, default=None, help="Optional row limit per CSV for dry-run.")
    args = parser.parse_args()
    main(sample=args.sample)
