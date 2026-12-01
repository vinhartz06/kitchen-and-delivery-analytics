# Referensi Detail Skema Database (`database/schema.sql`)

Dokumen ini menjelaskan secara lengkap setiap **tabel, kolom, tipe data, constraint, indeks, view, peran (RBAC), dan kebijakan Row-Level Security (RLS)** pada [`database/schema.sql`](./schema.sql).

---

## 1. Tabel Dimensi (*Dimension Tables*)

### 1.1 `dim_branch` — Data Master Cabang Dapur

Menyimpan identitas unik setiap cabang dapur milik perusahaan beserta tipe wilayah dan koordinatnya.

| Kolom               | Tipe Data         | Constraint                          | Penjelasan                                                                                                |
| :------------------ | :---------------- | :---------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| `branch_key`      | `SERIAL`        | `PRIMARY KEY`                     | ID angka otomatis sebagai kunci utama cabang di Data Warehouse.                                           |
| `restaurant_code` | `VARCHAR(32)`   | `NOT NULL`, `UNIQUE`            | Kode unik cabang yang diekstrak dari `Delivery_person_ID` (contoh: `INDORES13`).                      |
| `city_type`       | `VARCHAR(32)`   | `NOT NULL`, `DEFAULT 'Unknown'` | Kategori wilayah kota cabang (`Metropolitan`, `Urban`, `Semi-Urban`, atau `Unknown` jika kosong). |
| `latitude`        | `NUMERIC(9, 6)` | —                                  | Garis lintang lokasi dapur cabang (untuk pemetaan & jarak Haversine).                                     |
| `longitude`       | `NUMERIC(9, 6)` | —                                  | Garis bujur lokasi dapur cabang.                                                                          |

---

### 1.2 `dim_time` — Data Master Waktu & Shift

Menyimpan atribut waktu pesanan sampai level jam untuk analisis *peak hours* dan tren mingguan.

| Kolom            | Tipe Data       | Constraint                                                        | Penjelasan                                                                                        |
| :--------------- | :-------------- | :---------------------------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| `date_key`     | `INTEGER`     | `PRIMARY KEY`                                                   | Kunci waktu deterministik berformat `YYYYMMDDHH` (contoh: `2022031911` = 19 Mar 2022 jam 11). |
| `order_date`   | `DATE`        | `NOT NULL`                                                      | Tanggal pesanan terjadi (`YYYY-MM-DD`).                                                         |
| `day_of_week`  | `VARCHAR(16)` | `NOT NULL`                                                      | Nama hari (contoh:`Monday`, `Saturday`).                                                      |
| `week_number`  | `INTEGER`     | `NOT NULL`, `CHECK (1..53)`                                   | Nomor minggu ISO dalam setahun; dipakai juga untuk rekonsiliasi PDF mingguan.                     |
| `order_hour`   | `INTEGER`     | `NOT NULL`, `CHECK (0..23)`                                   | Jam pemesanan (0–23) untuk mendeteksi jam sibuk dapur vs kurir.                                  |
| `shift_period` | `VARCHAR(32)` | `NOT NULL`, `CHECK ('Lunch Peak', 'Dinner Peak', 'Off-Peak')` | Pengelompokan periode jam sibuk makan siang, makan malam, atau di luar jam puncak.                |
| `is_festival`  | `BOOLEAN`     | `NOT NULL`, `DEFAULT FALSE`                                   | Penanda apakah pesanan terjadi pada hari libur/festival (`true`/`false`).                     |

---

### 1.3 `dim_environment` — Kondisi Lingkungan & Kendaraan

Menyimpan kombinasi faktor eksternal yang memengaruhi durasi pengiriman kurir.

| Kolom                 | Tipe Data       | Constraint             | Penjelasan                                                                                                        |
| :-------------------- | :-------------- | :--------------------- | :---------------------------------------------------------------------------------------------------------------- |
| `env_key`           | `SERIAL`      | `PRIMARY KEY`        | ID angka otomatis sebagai kunci unik kombinasi lingkungan.                                                        |
| `weather_condition` | `VARCHAR(32)` | `NOT NULL`           | Kondisi cuaca bersih tanpa prefiks (misal `Sunny`, `Stormy`, `Cloudy`, `Fog`, `Windy`, `Sandstorms`). |
| `traffic_density`   | `VARCHAR(32)` | `NOT NULL`           | Tingkat kepadatan lalu lintas (`Low`, `Medium`, `High`, `Jam`, atau `Unknown`).                         |
| `vehicle_type`      | `VARCHAR(32)` | `NOT NULL`           | Jenis kendaraan pengantar (`motorcycle`, `scooter`, `electric_scooter`, `bicycle`).                       |
| *(Constraint)*      | `UNIQUE`      | `uq_dim_environment` | Menjamin kombinasi `(weather_condition, traffic_density, vehicle_type)` tidak terduplikasi.                     |

---

## 2. Tabel Fakta & Audit (*Fact & Metadata Tables*)

### 2.1 `fact_orders` — Tabel Fakta Pesanan Utama

Menyimpan seluruh metrik operasional, finansial, dan keluhan per transaksi pesanan yang valid.

| Kolom                     | Tipe Data          | Constraint                                       | Penjelasan                                                                                                                         |
| :------------------------ | :----------------- | :----------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------- |
| `order_id`              | `VARCHAR(32)`    | `PRIMARY KEY`                                  | ID unik pesanan bersih (spasi berlebih dihilangkan dari kolom `ID` CSV).                                                         |
| `date_key`              | `INTEGER`        | `NOT NULL`, `FK -> dim_time(date_key)`       | Penghubung ke tabel waktu `dim_time`.                                                                                            |
| `branch_key`            | `INTEGER`        | `NOT NULL`, `FK -> dim_branch(branch_key)`   | Penghubung ke tabel cabang `dim_branch`.                                                                                         |
| `env_key`               | `INTEGER`        | `NOT NULL`, `FK -> dim_environment(env_key)` | Penghubung ke tabel kondisi lingkungan `dim_environment`.                                                                        |
| `kitchen_prep_mins`     | `NUMERIC(6, 2)`  | `NOT NULL`, `CHECK (>= 0)`                   | Durasi masak di dapur dalam menit (`Time_Order_picked - Time_Orderd`).                                                           |
| `courier_delivery_mins` | `NUMERIC(6, 2)`  | `NOT NULL`, `CHECK (>= 0)`                   | Durasi pengantaran kurir dalam menit (angka bersih dari `Time_taken(min)`).                                                      |
| `distance_km`           | `NUMERIC(8, 2)`  | `NOT NULL`, `CHECK (>= 0)`                   | Jarak tempuh garis lurus restoran ke pelanggan (metode Haversine, km).                                                             |
| `multiple_deliveries`   | `INTEGER`        | `NOT NULL`, `DEFAULT 0`, `CHECK (>= 0)`    | Jumlah pesanan lain yang dibawa kurir secara bersamaan dalam satu perjalanan.                                                      |
| `gross_amount`          | `NUMERIC(12, 2)` | `NOT NULL`, `CHECK (>= 0)`                   | Harga kotor pesanan (dari `kitchen_telemetry_logs.json`). **Khusus `owner`**.                                            |
| `commission_amount`     | `NUMERIC(12, 2)` | `NOT NULL`, `CHECK (>= 0)`                   | Potongan komisi platform (`gross_amount * commission_pct`). **Khusus `owner`**.                                          |
| `net_revenue`           | `NUMERIC(12, 2)` | `NOT NULL`, `CHECK (>= 0)`                   | Pendapatan bersih cabang (`gross_amount - commission_amount`). **Khusus `owner`**.                                       |
| `complaint_category`    | `VARCHAR(64)`    | `NOT NULL`                                     | Kategori keluhan hasil ekstraksi teks ulasan (`Makanan Dingin`, `Kemasan Tumpah`, `Pengiriman Lama`, `Layanan Memuaskan`). |
| `delivery_rating`       | `NUMERIC(3, 1)`  | `CHECK (NULL atau 1.0..5.0)`                   | Rating kepuasan pengantaran kurir (skala 1.0–5.0).                                                                                |
| `kitchen_station`       | `VARCHAR(32)`    | `NOT NULL`                                     | Stasiun dapur yang memproses pesanan (`Grill`, `Fryer`, `Beverage`, `Assembly`).                                           |
| `packaging_type`        | `VARCHAR(64)`    | `NOT NULL`                                     | Jenis kemasan makanan (`Standard Box`, `Thermal Foil`, `Leak-Proof Container`).                                              |

---

### 2.2 `fact_settlement_audit` — Tabel Audit Rekonsiliasi PDF Mingguan

Menyimpan hasil pencocokan pendapatan bersih sistem vs nominal pencairan pada dokumen PDF mingguan. **Tabel ini hanya boleh diakses oleh `owner`.**

| Kolom                  | Tipe Data          | Constraint                                         | Penjelasan                                                                                   |
| :--------------------- | :----------------- | :------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| `audit_id`           | `SERIAL`         | `PRIMARY KEY`                                    | ID otomatis setiap baris hasil audit.                                                        |
| `branch_key`         | `INTEGER`        | `NOT NULL`, `FK -> dim_branch(branch_key)`     | Cabang yang diaudit.                                                                         |
| `week_number`        | `INTEGER`        | `NOT NULL`, `CHECK (1..53)`                    | Nomor minggu laporan pencairan.                                                              |
| `pdf_filename`       | `VARCHAR(128)`   | `NOT NULL`                                       | Nama berkas PDF sumber (misal `settlement_week_11.pdf`).                                   |
| `system_net_revenue` | `NUMERIC(14, 2)` | `NOT NULL`                                       | Total `net_revenue` cabang pada minggu tersebut menurut hitungan sistem (`fact_orders`). |
| `pdf_claimed_payout` | `NUMERIC(14, 2)` | `NOT NULL`                                       | Nominal transfer/pencairan yang tertera di dokumen PDF mitra.                                |
| `variance_amount`    | `NUMERIC(14, 2)` | `NOT NULL`                                       | Selisih nominal (`system_net_revenue - pdf_claimed_payout`).                               |
| `audit_status`       | `VARCHAR(20)`    | `NOT NULL`, `CHECK ('Matched', 'Discrepancy')` | `Matched` jika selisih `0`; `Discrepancy` jika terdapat selisih nominal.               |
| *(Constraint)*       | `UNIQUE`         | `uq_settlement_branch_week`                      | Menjamin hanya ada 1 catatan audit per kombinasi `(branch_key, week_number)`.              |

---

### 2.3 `etl_quality_logs` — Log Kualitas Data ETL

Mencatat metrik evaluasi 5 dimensi *Data Quality* setiap kali pipeline ETL dijalankan.

| Kolom                   | Tipe Data         | Constraint                                    | Penjelasan                                                                                          |
| :---------------------- | :---------------- | :-------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| `run_id`              | `SERIAL`        | `PRIMARY KEY`                               | ID otomatis untuk setiap catatan eksekusi ETL.                                                      |
| `execution_timestamp` | `TIMESTAMPTZ`   | `NOT NULL`, `DEFAULT NOW()`               | Waktu eksekusi pipeline ETL (dengan zona waktu).                                                    |
| `source_name`         | `VARCHAR(128)`  | `NOT NULL`                                  | Nama sumber data atau tahapan yang dievaluasi (misal `combined_orders.csv`, `settlement_pdfs`). |
| `raw_row_count`       | `INTEGER`       | `NOT NULL`, `CHECK (>= 0)`                | Jumlah baris mentah sebelum pembersihan.                                                            |
| `valid_row_count`     | `INTEGER`       | `NOT NULL`, `CHECK (>= 0)`                | Jumlah baris valid yang lolos ke Data Warehouse.                                                    |
| `duplicate_removed`   | `INTEGER`       | `NOT NULL`, `DEFAULT 0`, `CHECK (>= 0)` | Jumlah baris duplikat `order_id` yang dibuang (*Uniqueness*).                                   |
| `null_imputed`        | `INTEGER`       | `NOT NULL`, `DEFAULT 0`, `CHECK (>= 0)` | Jumlah nilai kosong/`'NaN'` yang diisi modus/`Unknown` (*Completeness*).                      |
| `dq_score_pct`        | `NUMERIC(5, 2)` | `NOT NULL`, `CHECK (0..100)`              | Skor kualitas data agregat dalam persen (`0.00` – `100.00`).                                   |

---

## 3. Analytical Indexes

Indeks dibuat agar query filter dan agregasi grafik pada puluhan ribu baris berjalan cepat:

| Nama Indeks                         | Tabel & Kolom                                      | Fungsi                                                                |
| :---------------------------------- | :------------------------------------------------- | :-------------------------------------------------------------------- |
| `idx_fact_orders_date_key`        | `fact_orders(date_key)`                          | Mempercepat join dan filter rentang waktu / jam sibuk.                |
| `idx_fact_orders_branch_key`      | `fact_orders(branch_key)`                        | Mempercepat filter per cabang (`restaurant_code` / `branch_key`). |
| `idx_fact_orders_env_key`         | `fact_orders(env_key)`                           | Mempercepat analisis dampak cuaca dan kepadatan lalu lintas.          |
| `idx_fact_orders_complaint`       | `fact_orders(complaint_category)`                | Mempercepat agregasi grafik distribusi keluhan pelanggan.             |
| `idx_dim_time_order_date`         | `dim_time(order_date)`                           | Mempercepat filter rentang tanggal pada dashboard.                    |
| `idx_dim_time_week`               | `dim_time(week_number)`                          | Mempercepat agregasi mingguan untuk audit keuangan.                   |
| `idx_fact_settlement_branch_week` | `fact_settlement_audit(branch_key, week_number)` | Mempercepat pencarian/sorting tabel audit PDF per cabang & minggu.    |
| `idx_fact_settlement_status`      | `fact_settlement_audit(audit_status)`            | Mempercepat filter status `Matched` vs `Discrepancy`.             |

---

## 4. Governance Database Views

View menyederhanakan query dashboard sekaligus memisahkan hak akses data finansial dan operasional:

| Nama View                                  | Target Peran           | Isi & Batasan                                                                                                                                                                                                                                     |
| :----------------------------------------- | :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`vw_kitchen_supervisor_orders`** | `kitchen_supervisor` | Menggabungkan `fact_orders` dengan `dim_time`, `dim_branch`, dan `dim_environment`. **Secara eksplisit tidak menyertakan** kolom `gross_amount`, `commission_amount`, `net_revenue`, serta `latitude`/`longitude` detail. |
| **`vw_owner_orders`**              | `owner`              | Menggabungkan `fact_orders` dengan seluruh tabel dimensi secara penuh, **termasuk** kolom finansial (`gross_amount`, `commission_amount`, `net_revenue`).                                                                           |
| **`vw_owner_settlement_audit`**    | `owner`              | Menggabungkan `fact_settlement_audit` dengan `dim_branch` untuk menampilkan kode cabang dan tipe kota pada tabel audit rekonsiliasi PDF.                                                                                                      |

---

## 5. RBAC & Row-Level Security (RLS)

### 5.1 Peran Database (*Database Roles*)

- **`eds_owner`**: Memiliki hak `SELECT` penuh pada seluruh 6 tabel Star Schema dan seluruh 3 Governance Views.
- **`eds_kitchen_supervisor`**:
  - Diberi hak `SELECT` pada `dim_branch`, `dim_time`, `dim_environment`, `etl_quality_logs`, dan `vw_kitchen_supervisor_orders`.
  - Pada `fact_orders`, seluruh hak akses dicabut terlebih dahulu (`REVOKE ALL`) lalu hanya diberikan `GRANT SELECT` pada kolom non-finansial (`order_id`, `date_key`, `branch_key`, `env_key`, `kitchen_prep_mins`, `courier_delivery_mins`, `distance_km`, `multiple_deliveries`, `complaint_category`, `delivery_rating`, `kitchen_station`, `packaging_type`).
  - **Tidak memiliki izin** sama sekali ke `fact_settlement_audit` dan `vw_owner_*`.

### 5.2 Kebijakan RLS (*Row-Level Security Policies*)

RLS diaktifkan (`ENABLE ROW LEVEL SECURITY`) pada seluruh 6 tabel utama:

| Tabel                     | Policy                           | Aturan Akses                                                                                                                                                                        |
| :------------------------ | :------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dim_branch`            | `p_dim_branch_read`            | `eds_owner` melihat semua cabang; `eds_kitchen_supervisor` melihat semua atau terkunci ke 1 cabang jika variabel sesi `app.branch_key` diset.                                 |
| `dim_time`              | `p_dim_time_read`              | Terbuka (`USING (true)`) untuk `eds_owner` dan `eds_kitchen_supervisor`.                                                                                                      |
| `dim_environment`       | `p_dim_env_read`               | Terbuka (`USING (true)`) untuk `eds_owner` dan `eds_kitchen_supervisor`.                                                                                                      |
| `etl_quality_logs`      | `p_etl_logs_read`              | Terbuka (`USING (true)`) untuk `eds_owner` dan `eds_kitchen_supervisor`.                                                                                                      |
| `fact_orders`           | `p_fact_orders_owner`          | `eds_owner` dapat membaca seluruh baris pesanan (`USING (true)`).                                                                                                               |
| `fact_orders`           | `p_fact_orders_supervisor`     | `eds_kitchen_supervisor` dapat membaca seluruh baris atau hanya baris milik cabang pada `app.branch_key` (dan tetap terhalang dari kolom uang oleh `GRANT SELECT` per kolom). |
| `fact_settlement_audit` | `p_settlement_owner`           | `eds_owner` dapat membaca seluruh data audit PDF (`USING (true)`).                                                                                                              |
| `fact_settlement_audit` | `p_settlement_supervisor_deny` | `eds_kitchen_supervisor` diblokir total (`USING (false)`).                                                                                                                       |

### 5.3 Dukungan Supabase PostgREST (`authenticated` Only — Strict Zero-Trust)
Untuk koneksi dari frontend React/Vercel ke Supabase tanpa server backend, blok `DO $$ ... END $$;` di akhir `schema.sql` menerapkan keamanan ketat berbasis JWT:
- **Tanpa Akses `anon`**: Seluruh izin `SELECT` untuk `anon` dicabut (`REVOKE ALL`), sehingga request tanpa login Supabase Auth mengembalikan **0 baris / permission denied**.
- **Akses `authenticated` Berbasis `auth.jwt()`**: Hanya user yang berhasil login via Supabase Auth (`authenticated`) yang mendapat `GRANT SELECT`, dan ketiga Governance Views menggunakan `WITH (security_invoker = true)` agar RLS tetap berlaku di level view:
  - `p_supa_dim_branch` & `p_supa_fact_orders`: `owner` dapat melihat seluruh cabang; `kitchen_supervisor` otomatis terfilter hanya pada cabang sesuai `restaurant_code` di metadata JWT-nya.
  - `p_supa_settlement`: Hanya `owner` (`role = 'owner'` pada JWT) yang dapat membaca `fact_settlement_audit`.
  - Jika dijalankan di **PostgreSQL lokal** (tidak ada role `anon`/`authenticated`), blok ini otomatis dilewati tanpa error.
