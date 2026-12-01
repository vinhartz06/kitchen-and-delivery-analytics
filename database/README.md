# Dokumentasi Skema Database (`schema.sql`)

File [`schema.sql`](./schema.sql) membangun struktur Data Warehouse **Kitchen & Delivery Analytics** di PostgreSQL (mendukung PostgreSQL lokal maupun Supabase).

---

## 1. Penjelasan Per Konsep

- **Star Schema (Tabel Dimensi & Tabel Fakta)**  
  Memisahkan data deskriptif (*Dimensi*: cabang, waktu, lingkungan) dari data metrik transaksi (*Fakta*: durasi masak/antar, nominal uang, hasil audit) agar query analitik dashboard lebih cepat dan rapi.
- **Analytical Indexes**  
  Indeks pada kolom kunci (`date_key`, `branch_key`, `env_key`, `complaint_category`, `order_date`, `week_number`, `audit_status`) untuk mempercepat proses filter dan agregasi grafik di dashboard.
- **Governance Database Views**  
  Tabel virtual (*View*) yang menggabungkan tabel fakta & dimensi siap pakai sesuai peran pengguna, sehingga aplikasi cukup membaca view tanpa menulis `JOIN` berulang dan tanpa membocorkan kolom sensitif.
- **RBAC & Row-Level Security (RLS)**  
  Pengamanan data di level database menggunakan peran (`eds_owner` dan `eds_kitchen_supervisor`). `eds_owner` memiliki akses penuh ke seluruh data termasuk finansial dan audit PDF, sedangkan `eds_kitchen_supervisor` diblokir dari kolom uang serta tabel audit PDF dan dapat dikunci per cabang (`app.branch_key`).  
  Untuk koneksi frontend React/Vercel ke Supabase (tanpa backend), akses baca hanya diberikan ke role **`authenticated`** (pengguna yang login resmi via Supabase Auth) dengan kebijakan RLS berbasis `auth.jwt()`. Akses **`anon`** (tanpa login) dicabut total sehingga data tidak dapat dibaca tanpa autentikasi.

---

## 2. Penjelasan Per Tabel & Komponen

### A. Tabel Dimensi (*Dimension Tables*)
| Nama Tabel | Fungsi Singkat |
| :--- | :--- |
| **`dim_branch`** | Menyimpan daftar cabang dapur (`restaurant_code` dari `Delivery_person_ID`), tipe kota (`Metropolitan`, `Urban`, `Semi-Urban`), serta koordinat lokasi cabang. |
| **`dim_time`** | Menyimpan dimensi waktu pesanan (`date_key` format `YYYYMMDDHH`), tanggal, hari, nomor minggu, jam pesan, periode shift (`Lunch Peak`, `Dinner Peak`, `Off-Peak`), dan status hari festival. |
| **`dim_environment`** | Menyimpan kombinasi kondisi eksternal saat pengiriman: kondisi cuaca (`weather_condition`), kepadatan lalu lintas (`traffic_density`), dan jenis kendaraan kurir (`vehicle_type`). |

### B. Tabel Fakta & Audit (*Fact & Metadata Tables*)
| Nama Tabel | Fungsi Singkat |
| :--- | :--- |
| **`fact_orders`** | Tabel fakta utama per pesanan (`order_id`): mencatat durasi masak dapur (`kitchen_prep_mins`), durasi antar kurir (`courier_delivery_mins`), jarak tempuh (`distance_km`), metrik finansial (`gross_amount`, `commission_amount`, `net_revenue`), kategori keluhan, rating, stasiun dapur, dan jenis kemasan. |
| **`fact_settlement_audit`** | Tabel hasil rekonsiliasi keuangan mingguan per cabang: membandingkan `system_net_revenue` dengan nominal transfer di laporan PDF (`pdf_claimed_payout`), selisihnya (`variance_amount`), dan status (`Matched` / `Discrepancy`). |
| **`etl_quality_logs`** | Tabel log tata kelola data: mencatat statistik setiap kali pipeline ETL berjalan (`raw_row_count`, `valid_row_count`, `duplicate_removed`, `null_imputed`, dan skor kualitas data `dq_score_pct`). |

### C. Governance Views
| Nama View | Fungsi Singkat |
| :--- | :--- |
| **`vw_kitchen_supervisor_orders`** | View operasional untuk `kitchen_supervisor` (menggabungkan pesanan & dimensi, **tanpa** kolom uang). |
| **`vw_owner_orders`** | View lengkap untuk `owner` (mencakup seluruh metrik operasional + kolom finansial). |
| **`vw_owner_settlement_audit`** | View khusus `owner` untuk menampilkan tabel audit rekonsiliasi PDF beserta kode & tipe kota cabang. |


---

## 3. File `users.sql` (Akun Lokal & `verify_local_login`)

File [`users.sql`](./users.sql) dipakai untuk autentikasi **PostgreSQL lokal** (saat berjalan offline via `scripts/local_api.py`):
- Membuat tabel **`app_users`** (`user_id`, `email`, `password_hash`, `display_name`, `role`, `restaurant_code`, `is_active`).
- Mengisi 4 akun awal dengan hash bcrypt (`pgcrypto`): `owner@kitchen.local` (`owner123`), `supervisor.indores13@kitchen.local` (`supervisor123`), `supervisor.bangres18@kitchen.local` (`supervisor123`), dan `supervisor.chenres12@kitchen.local` (`supervisor123`).
- Membuat fungsi **`verify_local_login(p_email, p_password)`** untuk memverifikasi password di sisi PostgreSQL tanpa membocorkan `password_hash`.

---

## 4. Cara Menjalankan

- **Via Supabase**: Buka **SQL Editor** → **New Query** → tempel seluruh isi `database/schema.sql` → klik **Run** *(untuk mode online, akun dikelola via Supabase Authentication)*.
- **Via `psql` Lokal**:
  ```bash
  psql "<DATABASE_URL>" -f database/schema.sql
  psql "<DATABASE_URL>" -f database/users.sql
  ```
