# Dokumentasi Script Python (`scripts/`)

Folder ini berisi pipeline ETL utama dan kumpulan script pembangkit data hybrid untuk **Kitchen & Delivery Analytics**.

---

## 1. `etl_pipeline.py` — Pipeline ETL & Evaluasi Data Quality

Script utama untuk mengekstrak seluruh data mentah (`CSV`, `JSON`, `PDF`), membersihkan anomali, mengukur **5 dimensi Data Quality**, menghitung metrik turunan, merekonsiliasi laporan PDF mingguan, dan memuat (*Load*) hasilnya ke PostgreSQL / Supabase Star Schema.

### Alur Utama Eksekusi
```python
orders_raw, telemetry_df, reviews_df, pdf_df, pdf_meta = extract_sources(sample=sample)
cleaned_df, quality_logs = clean_and_measure_dq(orders_raw, telemetry_df, reviews_df)
transformed_df = transform_metrics(cleaned_df)
audit_df, pdf_log = reconcile_pdfs(transformed_df, pdf_df, pdf_meta)
load_to_postgres(transformed_df, audit_df, quality_logs)
```

### Penjelasan Detail Per Fungsi

- **`haversine_km(lat1, lon1, lat2, lon2)`**  
  Menghitung jarak garis lurus di permukaan bumi (dalam kilometer, dibulatkan 2 desimal) antara koordinat restoran dan titik pengantaran pelanggan menggunakan rumus Haversine. Jika ada koordinat kosong (`NaN`), mengembalikan `0.0`.

- **`extract_restaurant_code(delivery_person_id)`**  
  Mengambil kode unik cabang dari kolom `Delivery_person_ID` menggunakan pola regex `^([A-Z0-9]+?)DEL\d+` (misalnya `INDORES13DEL02` menjadi `INDORES13`).

- **`classify_complaint(review_text)`**  
  Memetakan teks ulasan bebas ke salah satu dari 4 kategori standar berdasarkan pencocokan kata kunci:
  - `Kemasan Tumpah`: kata kunci `"tumpah"`, `"bocor"`, `"kemasan"`, `"penyok"`, `"packaging"`.
  - `Makanan Dingin`: kata kunci `"dingin"`, `"tidak hangat"`, `"suhu makanan"`.
  - `Pengiriman Lama`: kata kunci `"lama"`, `"terlambat"`, `"macet"`, `"lambat"`.
  - `Layanan Memuaskan`: kategori default jika tidak ada kata kunci keluhan di atas.

- **`compute_shift_period(hour)`**  
  Mengelompokkan `order_hour` (0–23) ke dalam 3 periode shift operasional: `Lunch Peak` (jam 11–14), `Dinner Peak` (jam 18–21), dan `Off-Peak` (selain jam tersebut).

- **`extract_pdf_settlements(pdf_dir)`**  
  Membaca seluruh file `settlement_week_*.pdf` di `data/raw/settlement_pdfs/` memakai `pdfplumber`. Setiap baris tabel pada PDF di-parsing untuk mengambil `restaurant_code`, `week_number`, `pdf_filename`, dan nominal `pdf_claimed_payout` (tanda koma ribuan dihapus sebelum dikonversi ke `float`).
  ```python
  with pdfplumber.open(pdf_path) as pdf:
      for page in pdf.pages:
          for table in page.extract_tables() or []:
              # Ambil kolom: [0] Restaurant Code, [1] Week, [4] Net Payout
  ```

- **`extract_sources(sample=None)`**  
  Tahap **Extract** terpadu: membaca `combined_orders.csv` (sebagai string mentah agar anomali tidak hilang sebelum diukur), `kitchen_telemetry_logs.json`, `customer_reviews.json`, dan memanggil `extract_pdf_settlements()`. Parameter `sample` membatasi jumlah baris CSV untuk keperluan *dry-run*.

- **`clean_and_measure_dq(orders_df, telemetry_df, reviews_df)`**  
  Tahap **Pembersihan & Pengukuran Kualitas Data** pada 4 dimensi awal (dimensi ke-5 diukur saat rekonsiliasi PDF):
  1. **Consistency**: Memangkas spasi berlebih di semua kolom teks dan menyeragamkan penulisan kota (`Metropolitian` → `Metropolitan`), cuaca, lalu lintas, serta kendaraan.
  2. **Uniqueness**: Menghapus duplikat `order_id` pada CSV, telemetry JSON, dan reviews JSON, lalu mencatat jumlah duplikat yang dibuang (`duplicate_removed`).
  3. **Completeness**: Mengonversi string `"NaN"` / `"conditions NaN"` / `""` menjadi `NaN`. Baris tanpa `Order_Date`, `Time_Orderd`, atau `Time_Order_picked` dihapus; sedangkan kolom kategorikal (`Weatherconditions`, `Road_traffic_density`, `City`, `Type_of_vehicle`) diimputasi dengan nilai modus atau `"Unknown"` sambil menghitung `null_imputed`.
  4. **Validity**: Menghapus prefiks `"conditions "` dan `"(min) "`, memvalidasi rentang rating kurir `1.0–5.0`, menghitung `kitchen_prep_mins` (termasuk penanganan lintas tengah malam), serta memastikan durasi masak berada di rentang `0–180` menit.
  ```python
  prep_mins = (t_pick - t_ord).dt.total_seconds() / 60.0
  prep_mins = prep_mins.where(prep_mins >= 0, prep_mins + 24 * 60)
  ```
  Setelah bersih, data CSV digabungkan (`inner join`) dengan kedua JSON berdasarkan `order_id`, dan statistik per sumber dicatat ke `quality_logs`.

- **`transform_metrics(df)`**  
  Tahap **Transform**: menghitung seluruh metrik analitik turunan (`distance_km`, `commission_amount`, `net_revenue`, `complaint_category`) serta membentuk kolom dimensi waktu (`order_date`, `day_of_week`, `week_number`, `date_key` berformat `YYYYMMDDHH`, `shift_period`, `is_festival`).

- **`reconcile_pdfs(orders_df, pdf_df, pdf_meta)`**  
  Tahap **Rekonsiliasi Keuangan Mingguan**: menjumlahkan `net_revenue` dari sistem per `(restaurant_code, week_number)`, lalu menggabungkannya dengan data PDF dari `pdfplumber`.
  - Menghitung `variance_amount = system_net_revenue - pdf_claimed_payout`.
  - Menetapkan `audit_status = "Matched"` jika `abs(variance_amount) < 0.01`, atau `"Discrepancy"` jika ada selisih.
  - Menghitung skor dimensi **Timeliness & Accuracy** (`persentase cabang-minggu Matched`) untuk dicatat ke `etl_quality_logs`.

- **`get_db_connection()`**  
  Membaca konfigurasi `.env` menggunakan `python-dotenv` dan membuka koneksi PostgreSQL/Supabase via `psycopg2`. Prioritas utama memakai `DATABASE_URL`; jika tidak ada, fallback ke `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, dan `PGPASSWORD`.

- **`load_to_postgres(orders_df, audit_df, quality_logs)`**  
  Tahap **Load**: memuat data secara massal (*bulk upsert*) dengan `psycopg2.extras.execute_values` dalam satu transaksi atomik:
  1. Memasukkan `dim_branch`, `dim_time`, dan `dim_environment`, lalu mengambil mapping `branch_key` dan `env_key` dari database.
  2. Memasukkan `fact_orders` secara bertahap (`page_size=2000`) menggunakan `ON CONFLICT (order_id) DO UPDATE`.
  3. Memasukkan `fact_settlement_audit` menggunakan `ON CONFLICT (branch_key, week_number) DO UPDATE`.
  4. Menambahkan catatan statistik eksekusi ke `etl_quality_logs`.

- **`main(sample=None, dry_run=False)`**  
  Mengorkestrasi seluruh pipeline `Extract → Clean/DQ → Transform → Reconcile → Load`. Jika `--dry-run` aktif, proses berhenti sebelum menyentuh database dan mencetak ringkasan `quality_logs` ke terminal.

---

## 2. `generate_sources.py` — Orchestrator Pembangkit Data

Script pembungkus yang menjalankan ketiga generator data hybrid secara berurutan agar data `CSV`, `JSON`, dan `PDF` selalu sinkron lewat `order_id` dan nominal transaksi.

- **`main(sample=None)`**  
  Memanggil `generate_csv.main(sample)`, `generate_json.main(sample)`, dan `generate_pdfs.main(sample)` secara berurutan.
  ```python
  generate_csv.main(sample=sample)
  generate_json.main(sample=sample)
  generate_pdfs.main(sample=sample)
  ```

---

## 3. `generate_csv.py` — Penggabungan Data Terstruktur (`CSV`)

Menggabungkan `train.csv` (45.593 baris) dan `test.csv` (11.399 baris) menjadi `data/raw/combined_orders.csv`. Anomali mentah (seperti spasi berlebih, `'NaN'`, typo `'Metropolitian'`, dan prefiks teks) sengaja **dipertahankan** agar tetap dapat diuji oleh pipeline ETL.

- **`haversine_km(lat1, lon1, lat2, lon2)`**  
  Menghitung jarak Haversine (km) antar koordinat sebagai dasar estimasi waktu antar pada data `test.csv`. Jika koordinat kosong, mengembalikan fallback `5.0` km.

- **`estimate_delivery_minutes(row, rng)`**  
  Karena `test.csv` tidak memiliki kolom `Time_taken(min)`, fungsi ini menghitung estimasi durasi pengantaran yang realistis berdasarkan jarak Haversine, faktor kepadatan lalu lintas (`Low` 1.0x hingga `Jam` 1.85x), penalti cuaca (`Sunny` +0 hingga `Stormy` +5.5 menit), dan sedikit variasi acak, lalu memformatnya menjadi string `"(min) XX"`.

- **`main(sample=None)`**  
  Membaca `train.csv` dan `test.csv`, merapikan spasi pada nama kolom, memberi label `source_split` (`"train"` atau `"test"`), mengisi `Time_taken(min)` untuk `test.csv`, lalu menggabungkan keduanya ke `data/raw/combined_orders.csv`.

---

## 4. `generate_json.py` — Pembangkit Data Log Dapur & Ulasan (`JSON`)

Membaca `data/raw/combined_orders.csv` dan menghasilkan dua file JSON dengan relasi 1-ke-1 menggunakan `order_id` bersih (`ID.strip()`).

- **`_parse_mins_diff(order_time, picked_time)`**  
  Menghitung selisih menit antara `Time_Orderd` dan `Time_Order_picked` (menangani pergantian tengah malam, fallback `10.0` menit jika data waktu kosong).

- **`_parse_delivery_mins(val)`**  
  Mengekstrak angka durasi antar dari format `"(min) XX"` menggunakan regex (fallback `25.0` menit).

- **`_pick_station(order_type, rng)`**  
  Memilih stasiun dapur (`Grill`, `Fryer`, `Beverage`, `Assembly`) dengan probabilitas berbobot sesuai `Type_of_order` (misal pesanan `Drinks` dominan ke `Beverage`, sedangkan `Meal`/`Buffet` dominan ke `Grill` & `Assembly`).

- **`_pick_gross_amount(order_type, multi_deliv, rng)`**  
  Menghasilkan harga kotor pesanan (IDR) yang realistis berdasarkan tipe pesanan (`Drinks` ~45rb, `Snack` ~65rb, `Meal` ~115rb, `Buffet` ~185rb), dikalikan faktor `multiple_deliveries` dan variasi acak, lalu dibulatkan ke kelipatan Rp 500.

- **`_pick_review_text(prep_mins, delivery_mins, packaging, weather, multi_deliv, rng)`**  
  Memilih teks ulasan pelanggan yang berkorelasi nyata dengan kondisi operasional:
  - Kemasan `Standard Box` saat cuaca `Stormy`/`Windy` atau `multiple_deliveries >= 2` → cenderung menghasilkan ulasan `Kemasan Tumpah`.
  - Durasi antar `> 30` menit tanpa `Thermal Foil` → cenderung menghasilkan ulasan `Makanan Dingin`.
  - Durasi antar `> 30` atau masak `> 15` menit → menghasilkan ulasan `Pengiriman Lama`.
  - Sisanya → menghasilkan ulasan `Layanan Memuaskan`.

- **`main(sample=None)`**  
  Menduplikasi-bersihkan `order_id`, membangkitkan seluruh objek untuk setiap pesanan, dan menyimpannya ke `data/raw/kitchen_telemetry_logs.json` serta `data/raw/customer_reviews.json`.

---

## 5. `generate_pdfs.py` — Pembangkit Laporan Pencairan Mingguan (`PDF`)

Membaca `data/raw/combined_orders.csv` dan `data/raw/kitchen_telemetry_logs.json` untuk menyusun laporan pencairan dana mingguan berformat PDF menggunakan `reportlab`.

- **`_extract_restaurant_code(delivery_person_id)`**  
  Mengambil kode cabang (`restaurant_code`) dari `Delivery_person_ID` via regex `^([A-Z0-9]+?)DEL\d+`.

- **`_write_week_pdf(pdf_path, week_num, rows_df)`**  
  Merender dokumen PDF A4 berisi judul laporan mingguan dan tabel berkolom `Restaurant Code`, `Week`, `Orders`, `Gross Amount (IDR)`, dan `Net Payout (IDR)` dengan tata letak bersih agar mudah diekstrak oleh `pdfplumber`.

- **`main(sample=None)`**  
  Menggabungkan order dengan log dapur, menghitung `net_revenue` per `(week_number, restaurant_code)`, lalu menyisipkan selisih terkendali (`±2%–6%`) pada ~12% cabang secara acak namun deterministik (`SEED = 42`) sebagai kasus uji **`Discrepancy`**, sementara ~88% cabang lainnya bernilai sama persis (**`Matched`**). Setiap minggu dicetak menjadi `data/raw/settlement_pdfs/settlement_week_XX.pdf`.

---

## 6. `local_api.py` — Local PostgreSQL Fallback API

Server HTTP ringan khusus lokal menggunakan modul bawaan Python (`http.server` + `psycopg2`, tanpa dependensi tambahan) agar frontend React tetap dapat menarik data asli dari **PostgreSQL lokal** ketika Supabase offline atau belum dikonfigurasi.

- **`_json_default(obj)`**  
  Mengonversi tipe `Decimal` menjadi `float` serta `date`/`datetime` menjadi string ISO agar dapat diserialisasi ke JSON.

- **`get_local_db_connection()`**  
  Membuka koneksi PostgreSQL lokal menggunakan prioritas variabel `.env`: `LOCAL_DATABASE_URL` → `PGHOST`/`PGPORT`/`PGDATABASE`/`PGUSER`/`PGPASSWORD` → `DATABASE_URL`.

- **`LocalApiHandler` (`do_OPTIONS`, `do_GET`, `_run_scoped_query`, `_send_json`)**  
  Menangani permintaan `GET` dari frontend dengan menyuntikkan peran PostgreSQL asli di setiap transaksi sehingga RLS lokal tetap aktif:
  ```python
  pg_role = "eds_owner" if role == "owner" else "eds_kitchen_supervisor"
  cur.execute(f"SET LOCAL ROLE {pg_role}")
  if role == "kitchen_supervisor" and branch_key:
      cur.execute("SET LOCAL app.branch_key = %s", (str(branch_key),))
  ```
  Endpoint yang tersedia:
  - `/api/health`: mengecek koneksi PostgreSQL lokal.
  - `/api/branches`: membaca daftar cabang `dim_branch` (terfilter otomatis oleh RLS jika supervisor).
  - `/api/orders`: membaca `vw_owner_orders` (untuk `owner`) atau `vw_kitchen_supervisor_orders` (untuk `kitchen_supervisor`) dengan filter cabang, tanggal, cuaca, dan lalu lintas.
  - `/api/settlements`: membaca `vw_owner_settlement_audit` (khusus `owner`).
  - `/api/quality-logs`: membaca 50 log terbaru dari `etl_quality_logs`.

- **`main()`**  
  Menjalankan `ThreadingHTTPServer` pada `127.0.0.1:8000` (atau `LOCAL_API_PORT` dari `.env`).