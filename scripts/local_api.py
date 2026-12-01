"""Local-only HTTP API fallback for querying local PostgreSQL (no cloud/Supabase).

Uses Python's built-in http.server + psycopg2 so no extra dependencies are needed.
Enforces real PostgreSQL RBAC & RLS per request via SET LOCAL ROLE (eds_owner vs
eds_kitchen_supervisor) and app.branch_key.

Run:
    python scripts/local_api.py
"""

from __future__ import annotations

import json
import os
from datetime import date, datetime
from decimal import Decimal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

import psycopg2
from dotenv import load_dotenv
from psycopg2.extras import RealDictCursor

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env")


def _json_default(obj: Any) -> Any:
    if isinstance(obj, Decimal):
        return float(obj)
    if isinstance(obj, (date, datetime)):
        return obj.isoformat()
    raise TypeError(f"Object of type {type(obj).__name__} is not JSON serializable")


def get_local_db_connection():
    """Connect to local PostgreSQL using LOCAL_DATABASE_URL, PG* vars, or DATABASE_URL."""
    local_url = os.getenv("LOCAL_DATABASE_URL")
    if local_url:
        return psycopg2.connect(local_url)
    if os.getenv("PGHOST"):
        return psycopg2.connect(
            host=os.getenv("PGHOST", "localhost"),
            port=os.getenv("PGPORT", "5432"),
            dbname=os.getenv("PGDATABASE", "kitchen_delivery_eds"),
            user=os.getenv("PGUSER", "postgres"),
            password=os.getenv("PGPASSWORD", "postgres"),
        )
    db_url = os.getenv("DATABASE_URL")
    if db_url:
        return psycopg2.connect(db_url)
    return psycopg2.connect("postgresql://postgres:postgres@localhost:5432/kitchen_delivery_eds")


class LocalApiHandler(BaseHTTPRequestHandler):
    """HTTP handler exposing read-only Star Schema endpoints with PostgreSQL RLS."""

    def _send_json(self, status: int, payload: Any) -> None:
        body = json.dumps(payload, default=_json_default).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-EDS-Role, X-EDS-Branch-Key")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self._send_json(204, {})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path != "/api/login":
            self._send_json(404, {"error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            email = str(payload.get("email", "")).strip()
            password = str(payload.get("password", ""))
            conn = get_local_db_connection()
            try:
                with conn:
                    with conn.cursor(cursor_factory=RealDictCursor) as cur:
                        cur.execute(
                            "SELECT user_id, email, display_name, role, restaurant_code FROM verify_local_login(%s, %s)",
                            (email, password),
                        )
                        row = cur.fetchone()
                        if not row:
                            self._send_json(401, {"error": "Invalid email or password."})
                            return
                        self._send_json(200, dict(row))
            finally:
                conn.close()
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})

    def _run_scoped_query(self, role: str, branch_key: str | None, sql: str, params: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
        conn = get_local_db_connection()
        try:
            with conn:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    pg_role = "eds_owner" if role == "owner" else "eds_kitchen_supervisor"
                    cur.execute(f"SET LOCAL ROLE {pg_role}")
                    if role == "kitchen_supervisor" and branch_key:
                        cur.execute("SET LOCAL app.branch_key = %s", (str(branch_key),))
                    cur.execute(sql, params)
                    return [dict(r) for r in cur.fetchall()]
        finally:
            conn.close()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)
        role = self.headers.get("X-EDS-Role", "kitchen_supervisor").strip()
        if role not in ("owner", "kitchen_supervisor"):
            role = "kitchen_supervisor"
        header_branch = self.headers.get("X-EDS-Branch-Key")

        try:
            if parsed.path == "/api/health":
                conn = get_local_db_connection()
                conn.close()
                self._send_json(200, {"ok": True, "message": "Connected to Local PostgreSQL"})
                return

            if parsed.path == "/api/branches":
                code = (qs.get("code") or [None])[0]
                if code:
                    rows = self._run_scoped_query(
                        role,
                        header_branch,
                        "SELECT branch_key, restaurant_code, city_type, latitude, longitude FROM dim_branch WHERE restaurant_code = %s LIMIT 1",
                        (code.strip().upper(),),
                    )
                else:
                    rows = self._run_scoped_query(
                        role,
                        header_branch,
                        "SELECT branch_key, restaurant_code, city_type, latitude, longitude FROM dim_branch ORDER BY restaurant_code ASC",
                    )
                self._send_json(200, rows)
                return

            if parsed.path == "/api/orders":
                view_name = "vw_owner_orders" if role == "owner" else "vw_kitchen_supervisor_orders"
                clauses: list[str] = []
                params: list[Any] = []

                branch_param = (qs.get("branchKey") or [None])[0] or header_branch
                if branch_param:
                    clauses.append("branch_key = %s")
                    params.append(int(branch_param))
                date_from = (qs.get("dateFrom") or [None])[0]
                if date_from:
                    clauses.append("order_date >= %s")
                    params.append(date_from)
                date_to = (qs.get("dateTo") or [None])[0]
                if date_to:
                    clauses.append("order_date <= %s")
                    params.append(date_to)
                weather = (qs.get("weather") or [None])[0]
                if weather and weather != "ALL":
                    clauses.append("weather_condition = %s")
                    params.append(weather)
                traffic = (qs.get("traffic") or [None])[0]
                if traffic and traffic != "ALL":
                    clauses.append("traffic_density = %s")
                    params.append(traffic)

                limit = int((qs.get("limit") or ["10000"])[0])
                where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
                sql = f"SELECT * FROM {view_name} {where_sql} ORDER BY date_key DESC, order_id DESC LIMIT %s"
                params.append(limit)
                rows = self._run_scoped_query(role, header_branch, sql, tuple(params))
                self._send_json(200, rows)
                return

            if parsed.path == "/api/settlements":
                if role != "owner":
                    self._send_json(200, [])
                    return
                branch_param = (qs.get("branchKey") or [None])[0]
                if branch_param:
                    rows = self._run_scoped_query(
                        role,
                        None,
                        "SELECT * FROM vw_owner_settlement_audit WHERE branch_key = %s ORDER BY week_number ASC, restaurant_code ASC",
                        (int(branch_param),),
                    )
                else:
                    rows = self._run_scoped_query(
                        role,
                        None,
                        "SELECT * FROM vw_owner_settlement_audit ORDER BY week_number ASC, restaurant_code ASC",
                    )
                self._send_json(200, rows)
                return

            if parsed.path == "/api/quality-logs":
                rows = self._run_scoped_query(
                    role,
                    header_branch,
                    "SELECT * FROM etl_quality_logs ORDER BY run_id DESC LIMIT 50",
                )
                self._send_json(200, rows)
                return

            self._send_json(404, {"error": "Not found"})
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})


def main() -> None:
    port = int(os.getenv("LOCAL_API_PORT", "8000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), LocalApiHandler)
    print(f"[local_api] Listening on http://127.0.0.1:{port} (Local PostgreSQL fallback)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[local_api] Stopped.")
        server.server_close()


if __name__ == "__main__":
    main()
