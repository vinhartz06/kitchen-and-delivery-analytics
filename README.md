# 🍽️ Kitchen & Delivery Analytics

*Enterprise Data System — Online Kitchen & Delivery Analytics*  
**Penulis:** Jonathan Vincent H. (24.K1.0065)  
**Live Demo:** [https://kitchen-and-delivery-analytics.vercel.app/](https://kitchen-and-delivery-analytics.vercel.app/)  
**Sumber Dataset:** [https://github.com/vinhartz06/kitchen-and-delivery-analytics](https://github.com/vinhartz06/kitchen-and-delivery-analytics)

---

## Daftar Isi

- [Ringkasan Proyek](#ringkasan-proyek)
- [Cara Menggunakan Proyek](#cara-menggunakan-proyek)
  - [Versi Online (Vercel + Supabase)](#versi-online-vercel--supabase)
  - [Menjalankan Secara Lokal (Dari GitHub — PostgreSQL Lokal)](#menjalankan-secara-lokal-dari-github--postgresql-lokal)
- [Enterprise Data System](#enterprise-data-system)
  - [Star Schema &amp; Governance Views](#star-schema--governance-views)
  - [Data Governance (Kepemilikan &amp; Retensi)](#data-governance-kepemilikan--retensi)
  - [RBAC, Policy, &amp; Row-Level Security (RLS)](#rbac-policy--row-level-security-rls)
  - [Catatan Fallback Autentikasi Lokal](#catatan-fallback-autentikasi-lokal)
- [Alur Data Hybrid &amp; Pipeline ETL](#alur-data-hybrid--pipeline-etl)
- [Cara Kerja Pengambilan Data Frontend](#cara-kerja-pengambilan-data-frontend)
- [Komponen Analitik Dashboard](#komponen-analitik-dashboard)
- [Struktur Folder Proyek](#struktur-folder-proyek)

---

## Ringkasan Proyek

**Kitchen & Delivery Analytics** adalah prototipe *Enterprise Data System (EDS)* *end-to-end* untuk jaringan operasional dapur daring dan layanan pesan-antar makanan multi-cabang (1 brand pusat dengan banyak titik cabang dapur).

Sistem ini menyelesaikan empat permasalahan bisnis utama:

- Memisahkan durasi pemasakan di dapur (`kitchen_prep_mins`) dari durasi pengantaran kurir (`courier_delivery_mins`) untuk menemukan *bottleneck* keterlambatan SLA (`> 30` menit).
- Mengintegrasikan **data hybrid** lintas format: terstruktur (`CSV`), semi-terstruktur (`JSON`), dan tidak terstruktur (teks ulasan & dokumen `PDF` pencairan mingguan).
- Mengukur **5 dimensi Data Quality** secara kuantitatif serta melakukan **audit rekonsiliasi otomatis** antara pendapatan bersih sistem vs nominal transfer pada laporan PDF mingguan (`Matched` vs `Discrepancy`).
- Menerapkan **RBAC & Row-Level Security (RLS)** untuk memisahkan hak akses antara `owner` dan `kitchen_supervisor`.

---

## 🚀 Cara Menggunakan Proyek

### Versi Online (Vercel + Supabase)

Buka tautan Live Demo, lalu masuk menggunakan salah satu akun berikut:

| Peran                            | Email                                  | Password          | Cakupan Akses                                                       |
| :------------------------------- | :------------------------------------- | :---------------- | :------------------------------------------------------------------ |
| **`owner`**              | `owner@kitchen.local`                | `owner123`      | Semua cabang, metrik finansial (`Net Revenue`), & tabel audit PDF |
| **`kitchen_supervisor`** | `supervisor.indores13@kitchen.local` | `supervisor123` | Terkunci ke cabang `INDORES13` (hanya metrik operasional)         |
| **`kitchen_supervisor`** | `supervisor.bangres18@kitchen.local` | `supervisor123` | Terkunci ke cabang `BANGRES18` (hanya metrik operasional)         |
| **`kitchen_supervisor`** | `supervisor.chenres12@kitchen.local` | `supervisor123` | Terkunci ke cabang `CHENRES12` (hanya metrik operasional)         |

---

### 💻 Menjalankan Secara Lokal (Dari GitHub — PostgreSQL Lokal)

Panduan ini sepenuhnya menggunakan **PostgreSQL lokal** di komputer Anda.

#### Prasyarat

- **Python 3.11+**
- **Node.js 18+** & `npm`
- **PostgreSQL 15+** lokal

#### Langkah Instalasi & Eksekusi

1. **Clone Repository**

   ```bash
   git clone https://github.com/vinhartz06/kitchen-and-delivery-analytics.git
   cd kitchen-and-delivery-analytics
   ```
2. **Buat Database Lokal & Siapkan `.env`**

   - Buat database kosong di PostgreSQL lokal (misal `kitchen_delivery_eds`).
   - Salin `.env.example` di root proyek menjadi `.env`, lalu sesuaikan kredensial PostgreSQL lokal Anda:
     ```env
     DATABASE_URL=postgresql://postgres:postgres@localhost:5432/kitchen_delivery_eds
     PGHOST=localhost
     PGPORT=5432
     PGDATABASE=kitchen_delivery_eds
     PGUSER=postgres
     PGPASSWORD=postgres
     LOCAL_API_PORT=8000
     ```
   - Pastikan **tidak** membuat/mengisi `frontend/.env` agar frontend otomatis berjalan dalam mode lokal (`local_fallback`).
3. **Bangun Skema Database (`database/schema.sql` & `database/users.sql`)**

   ```bash
   psql -U postgres -d kitchen_delivery_eds -f database/schema.sql
   psql -U postgres -d kitchen_delivery_eds -f database/users.sql
   ```
4. **Instal Dependensi Python & Cek Folder `data/`**

   ```bash
   pip install -r requirements.txt
   ```

   > **Catatan Folder `data/`:** Folder `data/raw/` (`combined_orders.csv`, `kitchen_telemetry_logs.json`, `customer_reviews.json`, dan `settlement_pdfs/`) sudah tersedia di repository. Anda tetap dapat menjalankan `python scripts/generate_sources.py` jika ingin membangkitkan ulang seluruh sumber hybrid dari `train.csv` & `test.csv` secara bersih. **Langkah 5 (`etl_pipeline.py`) tetap wajib dijalankan** agar seluruh tabel Star Schema serta skor kualitas data (`etl_quality_logs`) terisi di PostgreSQL lokal.
5. **Jalankan Pipeline ETL ke PostgreSQL Lokal**

   ```bash
   python scripts/etl_pipeline.py
   ```
6. **Jalankan Server API Lokal (`local_api.py`)**
   Buka terminal terpisah dan jalankan:

   ```bash
   python scripts/local_api.py
   ```

   Server berjalan di `http://127.0.0.1:8000` untuk melayani query dashboard langsung dari PostgreSQL lokal Anda.
7. **Jalankan Frontend Dashboard (`frontend/`)**

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

   Buka URL yang tampil di terminal (umumnya `http://localhost:5173`), lalu login menggunakan salah satu akun pada tabel di atas.

---

## 🗄️ Enterprise Data System

### Star Schema & Governance Views

Struktur Data Warehouse di [`database/schema.sql`](./database/schema.sql) menggunakan pemodelan **Star Schema** PostgreSQL:

- **`dim_branch`**: Master cabang dapur (`branch_key`, `restaurant_code`, `city_type`, `latitude`, `longitude`).
- **`dim_time`**: Dimensi waktu hingga level jam (`date_key` berformat `YYYYMMDDHH`, `order_date`, `day_of_week`, `week_number`, `order_hour`, `shift_period`, `is_festival`).
- **`dim_environment`**: Kombinasi faktor eksternal pengiriman (`env_key`, `weather_condition`, `traffic_density`, `vehicle_type`).
- **`fact_orders`**: Tabel fakta utama per pesanan (`order_id`, FK ke ketiga dimensi, `kitchen_prep_mins`, `courier_delivery_mins`, `distance_km`, `multiple_deliveries`, `gross_amount`, `commission_amount`, `net_revenue`, `complaint_category`, `delivery_rating`, `kitchen_station`, `packaging_type`).
- **`fact_settlement_audit`**: Hasil rekonsiliasi mingguan per cabang (`audit_id`, `branch_key`, `week_number`, `pdf_filename`, `system_net_revenue`, `pdf_claimed_payout`, `variance_amount`, `audit_status`).
- **`etl_quality_logs`**: Log audit kualitas data setiap eksekusi ETL (`run_id`, `execution_timestamp`, `source_name`, `raw_row_count`, `valid_row_count`, `duplicate_removed`, `null_imputed`, `dq_score_pct`).

Seluruh tabel dilengkapi **Governance Database Views** dengan `WITH (security_invoker = true)` agar kebijakan RLS tetap berlaku saat view di-query:

- **`vw_kitchen_supervisor_orders`**: Menggabungkan fakta & dimensi operasional **tanpa** kolom finansial (`gross_amount`, `commission_amount`, `net_revenue`).
- **`vw_owner_orders`**: Menggabungkan seluruh metrik operasional dan finansial untuk `owner`.
- **`vw_owner_settlement_audit`**: Menampilkan hasil audit PDF mingguan beserta kode cabang dan tipe kota khusus `owner`.

### Data Governance (Kepemilikan & Retensi)

- **Data Owner (`owner` / Head of Operations)**: Pemilik otoritas bisnis atas laporan keuangan, penetapan target SLA dapur, dan persetujuan akses pengguna.
- **Data Steward (Data Engineer / Administrator)**: Penanggung jawab teknis standar skema Star Schema, eksekusi pipeline ETL, dan audit kualitas data pada `etl_quality_logs`.
- **Kebijakan Retensi Data**: Berkas mentah (`CSV`, `JSON`, `PDF`) pada folder staging/arsip disimpan selama 3 bulan untuk keperluan verifikasi selisih audit, sedangkan data matang di Data Warehouse disimpan selama 1 tahun untuk evaluasi operasional dan laporan tahunan.

### RBAC, Policy, & Row-Level Security (RLS)

Semua 6 tabel inti mengaktifkan `ENABLE ROW LEVEL SECURITY` dengan penegakan keamanan di level database:

- **PostgreSQL Lokal (`eds_owner` & `eds_kitchen_supervisor`)**:
  - `eds_owner` memiliki `GRANT SELECT` penuh pada seluruh tabel & view.
  - `eds_kitchen_supervisor` dicabut hak aksesnya pada `fact_orders` lalu hanya diberi `GRANT SELECT` per kolom non-finansial, diblokir total dari `fact_settlement_audit` (`USING (false)`), dan dapat dikunci per cabang melalui variabel sesi `app.branch_key`:
    ```sql
    SET LOCAL ROLE eds_kitchen_supervisor;
    SET LOCAL app.branch_key = '1'; -- Mengunci query hanya ke cabang tersebut
    ```
- **Supabase PostgREST (`authenticated` Only — Zero-Trust)**:
  - Seluruh akses **`anon`** (request tanpa login) dicabut total (`REVOKE ALL`), sehingga request tanpa token login selalu mengembalikan 0 baris / ditolak.
  - Hanya role **`authenticated`** (login resmi via Supabase Auth) yang dapat membaca data, dengan policy berbasis `auth.jwt()`:
    ```sql
    CREATE POLICY p_supa_settlement ON fact_settlement_audit
        FOR SELECT TO authenticated
        USING (
            COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', auth.jwt() -> 'user_metadata' ->> 'role', '') = 'owner'
        );
    ```

### Catatan Fallback Autentikasi Lokal

- Pada mode **online**, autentikasi dikelola oleh **Supabase Auth** (`auth.users` + metadata `role` & `restaurant_code`).
- Pada mode **lokal / offline**, [`database/users.sql`](./database/users.sql) menyediakan tabel `app_users` (hash `pgcrypto`) dan fungsi `verify_local_login` di PostgreSQL lokal yang dipanggil oleh `scripts/local_api.py` (`POST /api/login`)—sehingga `local_api.py` wajib berjalan untuk login lokal.

---

## ⚙️ Alur Data Hybrid & Pipeline ETL

Pipeline di `scripts/` berjalan bertahap:

- **Pembangkitan Sumber (`generate_csv.py`, `generate_json.py`, `generate_pdfs.py`, `generate_sources.py`)**:
  - Menggabungkan `train.csv` (45.593 baris) dan `test.csv` (11.399 baris) ke `data/raw/combined_orders.csv`, menambahkan `source_split`, serta mengestimasi `Time_taken(min)` untuk `test.csv` berbasis jarak Haversine, lalu lintas, dan cuaca.
  - Membangkitkan `kitchen_telemetry_logs.json` dan `customer_reviews.json` (relasi 1-ke-1 via `order_id`), serta laporan `settlement_week_XX.pdf` (~88% `Matched` dan ~12% `Discrepancy`).
- **Pipeline ETL (`etl_pipeline.py`)**:
  - **Extract**: Membaca CSV gabungan, 2 file JSON, dan seluruh PDF mingguan via `pdfplumber`.
  - **Clean & 5 Dimensi Data Quality**: Mengukur *Uniqueness* (deduplikasi `order_id`), *Completeness* (hapus baris tanpa timestamp, imputasi modus/`Unknown`), *Validity* (validasi waktu pesan, rating `1.0–5.0`, pembersihan prefiks `conditions ` & `(min) `), *Consistency* (standarisasi spasi, `restaurant_code`, typo `Metropolitian` → `Metropolitan`), dan *Timeliness & Accuracy* (persentase laporan PDF `Matched`).
  - **Transform & Load**: Menghitung `kitchen_prep_mins`, `courier_delivery_mins`, `distance_km` (Haversine), `commission_amount`, `net_revenue`, `complaint_category`, lalu melakukan *bulk upsert* (`execute_values`) ke PostgreSQL/Supabase. *(Untuk menargetkan Supabase saat menjalankan ETL, isi `DATABASE_URL` dengan Connection String URI dari **Supabase Dashboard → Project Settings → Database**)*.

---

## 🔄 Cara Kerja Pengambilan Data Frontend

Frontend React (`frontend/src/lib/queries.ts`) memilih jalur pengambilan data secara otomatis berdasarkan sumber autentikasi (`session.authSource`):

```ts
// Mode Fallback Lokal: query ke Python local_api.py (PostgreSQL lokal)
if (useFallback || !supabase) {
  return fetchLocalApi(`/api/orders?${params.toString()}`, role, filters.branchKey)
}

// Mode Online: query langsung ke Supabase PostgREST (terpaginasi per 1.000 baris)
const viewName = role === 'owner' ? 'vw_owner_orders' : 'vw_kitchen_supervisor_orders'
const { data } = await client.from(viewName).select('*').range(offset, offset + 999)
```

- **Mode Online (Vercel → Supabase, Tanpa Backend)**: Menggunakan `@supabase/supabase-js` dengan token JWT `authenticated` dan paginasi per 1.000 baris agar tetap akurat pada puluhan ribu data.
- **Mode Lokal (`scripts/local_api.py` → PostgreSQL Lokal)**: Mengirim header `X-EDS-Role` dan `X-EDS-Branch-Key` ke `http://127.0.0.1:8000`, lalu `local_api.py` mengeksekusi query di PostgreSQL lokal dalam transaksi ber-RLS (`SET LOCAL ROLE`).

---

## 📊 Komponen Analitik Dashboard

Dashboard dibangun dengan desain **Light Mode** (*clean editorial*, tipografi *Sans-serif* `Inter` + *Serif* `Source Serif 4`) dan memuat 6 komponen wajib:

- **Panel Kartu KPI Utama**: Total Pesanan Valid, Total Net Revenue (*khusus `owner`*), Rata-rata Durasi Masak Dapur, Persentase Keterlambatan (`> 30` menit), dan Skor Kualitas Data (`%`).
- **Grafik Bottleneck Dapur vs Kurir**: *Stacked Bar Chart* perbandingan `kitchen_prep_mins` vs `courier_delivery_mins` per jam operasional.
- **Analisis Dampak Cuaca & Lalu Lintas**: *Heatmap* matriks rata-rata durasi kirim pada kombinasi cuaca dan kepadatan lalu lintas.
- **Distribusi Kategori Keluhan Pelanggan**: *Horizontal Bar Chart* proporsi keluhan (`Makanan Dingin`, `Kemasan Tumpah`, `Pengiriman Lama`, `Layanan Memuaskan`) beserta rata-rata waktu tunggu.
- **Tabel Audit Rekonsiliasi Keuangan PDF** *(khusus `owner`)*: Cabang, minggu, file PDF, nominal sistem, nominal PDF, selisih, dan badge status (`Matched` / `Discrepancy`).
- **Filter Multi-Dimensi & Panel `etl_quality_logs`**: Filter cabang (terkunci untuk supervisor, bebas pilih untuk `owner`), rentang tanggal, cuaca, lalu lintas, serta tab pemantauan log kualitas data ETL.

---

## 📁 Struktur Folder Proyek

```text
.
├── data/
│   └── raw/
│       ├── combined_orders.csv         # Gabungan train.csv + test.csv (56.992 baris)
│       ├── kitchen_telemetry_logs.json # Log stasiun dapur, kemasan, & nominal (JSON)
│       ├── customer_reviews.json       # Teks ulasan pelanggan (JSON)
│       └── settlement_pdfs/            # Laporan pencairan mingguan (settlement_week_XX.pdf)
├── database/
│   ├── schema.sql                      # Star Schema, index, governance views, & RLS policies
│   ├── users.sql                       # Tabel app_users & verify_local_login untuk mode lokal
│   ├── README.md                       # Ringkasan skema database
│   └── SCHEMA.md                       # Referensi detail per kolom, index, view, & RLS
├── scripts/
│   ├── generate_csv.py                 # Gabung train.csv + test.csv -> combined_orders.csv
│   ├── generate_json.py                # Bangkitkan kitchen_telemetry_logs.json & customer_reviews.json
│   ├── generate_pdfs.py                # Bangkitkan settlement_week_XX.pdf
│   ├── generate_sources.py             # Orchestrator pembangkit data hybrid
│   ├── etl_pipeline.py                 # Pipeline ETL, 5 dimensi Data Quality, & Load ke PostgreSQL
│   ├── local_api.py                    # Server API lokal fallback untuk PostgreSQL lokal
│   └── README.md                       # Dokumentasi detail per script & fungsi
├── frontend/                           # React + TypeScript + Vite + Tailwind + Recharts dashboard
├── train.csv                           # Dataset mentah Kaggle (split train)
├── test.csv                            # Dataset mentah Kaggle (split test)
├── .env.example                        # Template konfigurasi koneksi Python & PostgreSQL lokal
└── requirements.txt                    # Daftar pustaka Python
```
