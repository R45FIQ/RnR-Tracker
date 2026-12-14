# Quarterly R&R Management System (AIESEC in UMM)

Aplikasi web full-stack berbasis **Next.js (App Router) + TypeScript + Tailwind CSS + Supabase (PostgreSQL, Auth, Storage, RLS) + ExcelJS / SheetJS + pdf-lib + Recharts** untuk mengotomatisasi pengolahan data Quarterly Reward & Recognition (R&R) AIESEC in UMM, kompatibel untuk pengembangan lokal maupun produksi di **Vercel**.

---

## 1. Instalasi Lokal

Prasyarat:
- Node.js 18.18+ atau 20+ (disarankan 20 LTS atau 22/24)
- npm 9+
- Akun dan proyek [Supabase](https://supabase.com)

Langkah instalasi:

```bash
git clone <url-repository-anda>
cd "RnR Tracker Project"
npm install
```

---

## 2. Setup Proyek Supabase

1. Masuk ke [Supabase Dashboard](https://supabase.com/dashboard) dan buat proyek baru (**New Project**).
2. Pilih region terdekat (misalnya `ap-southeast-1` Singapore), tentukan Database Password yang kuat, lalu tunggu proses provisioning selesai.
3. Dari menu **Project Settings -> API**, catat tiga nilai berikut:
   - `Project URL` (`NEXT_PUBLIC_SUPABASE_URL`)
   - `anon public key` (`NEXT_PUBLIC_SUPABASE_ANON_KEY`)
   - `service_role secret key` (`SUPABASE_SERVICE_ROLE_KEY`, hanya untuk server)
4. Pada menu **Authentication -> Providers -> Email**, pastikan Email provider aktif. Untuk tim internal AIESEC in UMM, Anda dapat mengaktifkan atau menonaktifkan *Confirm email* sesuai kebijakan internal.
5. Pada **Authentication -> URL Configuration**, tambahkan URL lokal (`http://localhost:3000/auth/callback`) dan URL produksi Vercel (`https://<nama-app>.vercel.app/auth/callback`) ke daftar **Redirect URLs**.

---

## 3. Skema Database & Instruksi Migrasi

Aplikasi menggunakan 14+ tabel PostgreSQL dengan Row Level Security (RLS) dan bucket Storage privat `rnr-uploads`.

Jalankan dua file migrasi berikut secara berurutan melalui **Supabase SQL Editor** (atau Supabase CLI `supabase db push`):

1. Buka **SQL Editor -> New query**, salin isi `supabase/migrations/001_initial_schema.sql`, lalu klik **Run**.
   - Membuat seluruh tabel (`users`, `system_settings`, `departments`, `functionals`, `members`, `member_aliases`, `distinct_name_pairs`, `quarterly_evaluations`, `monthly_reports`, `monthly_scores`, `indicator_mappings`, `manual_indicator_values`, `exclusion_records`, `quarterly_scores`, `quarterly_results`, `nominations`, `nomination_notes`, `evaluation_history`).
   - Memasang trigger `handle_new_auth_user()` agar pengguna baru dari Supabase Auth otomatis terdaftar di `public.users`.
   - Mengisi template global `indicator_mappings` dengan status awal `NEEDS_CONFIGURATION` (tanpa data dummy atau skor buatan).
2. Buat query baru, salin isi `supabase/migrations/002_rls_and_storage.sql`, lalu klik **Run**.
   - Mengaktifkan Row Level Security pada seluruh tabel `public`.
   - Memasang fungsi `public.is_active_evaluator()` dan kebijakan akses khusus pengguna terautentikasi.
   - Membuat bucket Storage privat `rnr-uploads` (maksimal 50 MB per file) beserta kebijakan RLS `storage.objects`.

---

## 4. Konfigurasi Environment Variable

Salin `.env.example` menjadi `.env.local` untuk pengembangan lokal:

```bash
cp .env.example .env.local
```

Isi nilai dari Supabase Project Settings:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-secret-key
```

Catatan keamanan:
- Jangan pernah mengunggah `.env.local` atau credential asli ke GitHub.
- `SUPABASE_SERVICE_ROLE_KEY` hanya dipakai oleh Route Handlers server (`src/lib/supabase/admin.ts` dengan guard `server-only`) untuk membuat signed upload/download URL Supabase Storage, dan tidak pernah dikirim ke browser.

---

## 5. Perintah Pengembangan Lokal

```bash
# Menjalankan development server Next.js (http://localhost:3000)
npm run dev

# Menjalankan pengujian unit & integrasi (parser CSV/XLSX, matching, formula, ranking, ExcelJS, pdf-lib)
npm test

# Memeriksa tipe TypeScript
npm run typecheck

# Memeriksa lint ESLint
npm run lint

# Build produksi lokal (verifikasi kompatibilitas Vercel)
npm run build
npm run start
```

---

## 6. Setup Repository GitHub

1. Inisialisasi atau verifikasi status Git lokal (`.gitignore` sudah mengecualikan `node_modules/`, `.next/`, dan `.env*.local`):

```bash
git init
git add .
git commit -m "feat: Vercel-ready Quarterly R&R Management System with Next.js and Supabase"
```

2. Buat repository baru di GitHub, lalu hubungkan dan push branch utama:

```bash
git remote add origin https://github.com/<username-atau-org>/quarterly-rnr-management.git
git branch -M main
git push -u origin main
```

---

## 7. Instruksi Deployment ke Vercel

1. Login ke [Vercel Dashboard](https://vercel.com) dan klik **Add New... -> Project**.
2. Pilih repository GitHub yang sudah di-push (**Import**).
3. Framework Preset otomatis terdeteksi sebagai **Next.js**. Biarkan Build Command (`npm run build`) dan Output Directory default.
4. Buka bagian **Environment Variables**, lalu tambahkan ketiga variabel untuk environment **Production**, **Preview**, dan **Development**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
5. Klik **Deploy**. File `vercel.json` sudah mengonfigurasi `maxDuration: 60` detik untuk endpoint proses upload, kalkulasi, dan ekspor Excel/PDF.
6. Setelah URL produksi aktif, tambahkan `https://<domain-vercel-anda>/auth/callback` ke **Supabase Authentication -> URL Configuration -> Redirect URLs**.

---

## 8. Checklist Pengujian Produksi

Setelah deployment selesai di Vercel, verifikasi langkah-langkah berikut:

- [ ] Akses URL produksi `/login` dan daftarkan / masuk dengan akun evaluator Supabase Auth.
- [ ] Verifikasi redirect otomatis ke `/` (Dashboard) berjalan tanpa error console atau HTTP 500.
- [ ] Uji pembuatan evaluasi baru (misalnya `Q2` `2026`), verifikasi slot bulan otomatis (`Mei`, `Juni`, `Juli 2026`).
- [ ] Uji upload spreadsheet `.xlsx` / `.csv` melalui direct-to-Supabase Storage (`rnr-uploads`), periksa preview dan deteksi validasi (nilai invalid, duplikasi, sel kosong).
- [ ] Konfirmasi laporan dan periksa tab **2. Member & Dept Matching** (termasuk deteksi nama ambigu tanpa auto-merge).
- [ ] Konfigurasi seluruh formula pada tab **3. Mapping Formula & Input Manual**, lalu uji kalkulasi preview dan simpan final pada tab **4. Kalkulasi & Audit Trace**.
- [ ] Buka **Exclusion Management**, konfirmasi cakupan aturan (`ALL_CATEGORIES` atau `SPECIFIC_CATEGORIES`), dan verifikasi kandidat excluded tetap muncul di **Ranking & Nomination** dengan status `EXCLUDED`.
- [ ] Uji pembuatan rekomendasi otomatis, nominasi manual (termasuk `BEST VP`, `BEST GB`, `BEST MB`, `BEST DEPART`, `BEST FUNCTIONAL`), dan review status.
- [ ] Buka **Export Reports** dan unduh file `.xlsx` (4 sheet) serta `.pdf`, pastikan file terbuka sempurna dan mempertahankan seluruh kategori.
- [ ] Buka **Settings** dan unduh snapshot backup JSON PostgreSQL untuk memastikan persistensi lintas deployment.
