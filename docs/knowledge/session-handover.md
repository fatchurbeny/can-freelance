# Session Handover Log — CAN-Freelance

Dokumen ini hanya memuat **status aktif** dan keputusan yang masih berlaku, agar murah dibaca di awal sesi (LLM: Claude, Gemini, GPT; editor: Claude Code, Cursor, VS Code, Antigravity).

**Riwayat lengkap** ada di [`archive/session-handover-through-2026-10-16.md`](archive/session-handover-through-2026-10-16.md) dan [`archive/session-handover-from-2026-10-17.md`](archive/session-handover-from-2026-10-17.md) (deploy VPS 2026-10-17). Jangan dibaca utuh; cari dengan `grep` bila butuh detail suatu fitur.

**Aturan menulis di sini**: simpan maksimal ±5 KB. Tambahkan entri sesi baru di bagian "Sesi Terakhir", lalu pindahkan entri lama ke `archive/` bila sudah melewati batas itu.

---

## 📌 Status Aktif

* **Branch**: `main` = **kode di VPS** (rilis 2026-12-03 13:0x, BUILD_ID `TAv3A0k4tFd5IvJDYKfz5`): merge PR #14 (Asset Library ringkas, `85adad3`) + PR #13 (extension Firefox/Side Panel 1.4.0 + favicon `landingpages-tools`, `0833736`) + fix `d0214be`. PR #6–#8 ditutup, #11 tercatat merged, PR #12 ditutup (tergantikan `021816e`, parser v2 per baris); **tidak ada PR terbuka**. **Selalu deploy dari `main`** · **Peran terakhir**: `🏛️ [Architecture & Knowledge Ops]`
* **Multi-Production**: Fase 1–8 sebagian besar selesai (Production Hub, platform per production, Dropbox File Request untuk Envato Elements, Bundle & Order Bundle, tarif per platform). Detail rencana: [`multi-production-plan.md`](multi-production-plan.md).
* **User Role Fase 1**: login ID + **PIN 4 digit** (sejak 2026-11-16, belum di-commit/rilis; PIN 6 angka lama masih bisa masuk lewat tautan "PIN saya masih 6 angka" lalu wajib ganti, `src/lib/pin-rules.ts`), role berbasis permission, Membership per ProductionUnit, "Lihat sebagai", halaman `/user-role`, `/profile`. Spec: [`user-role-spec.md`](user-role-spec.md). `AUTH_MODE=session` aktif di `.env` lokal dan VPS Biznet GIO.
* **Sidebar**: pindah ke `layout.tsx` (`AppSidebar`), grup dropdown gaya pohon. Pola baku: [`sidebar-dropdown-pattern.md`](sidebar-dropdown-pattern.md).

## ⏳ Belum Selesai / Menunggu

* **Favicon** = salinan `landingpages-tools/public/favicon.svg` (`ec47492`). **Extension Canva Insights 1.4.0** (Side Panel Chrome + sidebar Firefox) diunduh di Notion Config › Extension. Detail: `grep "Firefox" archive/`.
* **Build VPS & deploy script (2026-11-25)**: favicon/TopBar logo improstd, pembersihan build lama, `deploy-vps.sh` swap folder + `.prev` untuk rollback, perbaikan NFT uploads (`issues-and-fixes.md` #38). Detail: `grep "Favicon" archive/`.
* **Domain**: app di `https://portal.meetimpro.site` sejak 2026-11-25; domain lama redirect 308 (kecuali ingest extension). Detail: [`domain-migration-meetimpro.md`](domain-migration-meetimpro.md), `grep "meetimpro" archive/`.

* Extension 1.4.0 belum di-reload di 5 profil Canva; setelah semua 1.4.0, hapus pengecualian `/api/insights` di vhost `portal.fatchurbeny.com.conf`.

* Freelance boleh ber-ID PRO (Putery `FL-001` → `PRO61`): sudah di-commit (`69859e1`) dan ikut ter-deploy 2026-11-14; tinggal ganti ID di VPS lewat drawer Edit User. Menunggu juga: `SSO_SECRET` + `BRIEF_API_KEY` di VPS untuk Kirim brief ke Deck/Doc (detail `grep "ID login Full-time" archive/`).
* Ganti PIN admin `FT-001` (menunggu user). DB lokal: Postgres 16 Homebrew; VPS: Postgres 16 Ubuntu (lihat arsip 2026-11-09).
* **Kode VPS**: `feat/canva-insights` `3ec9882` dirilis 2026-10-30 12:40 WIB (termasuk kolom F2 `tasks.dropbox_*`; `migrate diff` kosong). Backup: `~/db-backups/can-freelance-20261030-123858-pre-canva-insights-vps.dump`. 5 brand Canva sudah di-seed. Deploy: `VPS_SSH_PORT=2222 npm run deploy:vps`; env app di `.next/standalone/.env`. **Sejak 2026-11-25 app di `https://portal.meetimpro.site` (domain lama `portal.fatchurbeny.com` kini redirect 308, lihat [`domain-migration-meetimpro.md`](domain-migration-meetimpro.md)).**
* **Canva Insights di VPS**: Chital, Antler, UICreative.net, Improstd OK 365 hari (run OK terakhir 2026-11-02); Zahra Art belum dicek. Ingest massal (`3a408e7`) **belum dirilis ke VPS** (deploy ditolak classifier; jalankan `VPS_SSH_PORT=2222 npm run deploy:vps` manual). Setelah rilis: reload extension tiap profil (1.1.2), cocokkan angka tiap brand dengan Canva (`scratch/canva-insights-test/pct-check.ts <brandId> <from> <to>`).
* Tombol "Download all Statement" di `/billing-statement` mengarah ke `/api/billing/download-all` yang tidak ada (dan `<a>` tanpa basePath) → selalu 404.
* Print statement (`/billing-statement/print`) memanggil `window.print()` otomatis.
* Escape saat dropdown terbuka di drawer `/user-role` menutup seluruh drawer (isian hilang).
* Sync `Dropbox Link` ke Notion (perlu file diunggah ke File Request). Dropbox VPS sehat (cek 2026-10-29: refresh token OK, scope termasuk `files.content.write` ada di lokal & VPS).
* Tab Email Notifications & Overview di production Elements masih konten Canva. Kanban per platform masih didiskusikan.
* Impor katalog Notion "Canva Assets" belum dijalankan di VPS (VPS kini 142 aset).
* Backlog: [Role kustom & matriks](../backlog/custom-roles-matrix.md), [Design Brief autosave](../backlog/task-drawer-design-brief-autosave.md). [Master Deck Builder](../backlog/master-deck-builder.md) ⏸️ HOLD setelah F2 (arah: app macOS; detail `grep "Slide Master" archive/`).

## ⚠️ Gotcha yang Masih Berlaku

* **DB lokal dipakai bersama semua branch/worktree.** `db push` dari branch yang skemanya tidak memuat tabel branch lain akan **menghapus** tabel itu (2026-10-28: tabel aset hilang, dipulihkan dari VPS). Sebelum `db push`, cek `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` tidak berisi `DROP`; bila ada, gabungkan branch dulu atau terapkan SQL aditif via `prisma db execute`.
* **Designer task bundle = designer order bundle** (sumber utama). Ganti hanya lewat drawer order di Billing Statement → Order Bundle (`updateBundleOrderDesignerAction`, ikut ubah semua task + Notion). `updateTaskFieldsAction` menolak designer berbeda, task drawer menampilkannya read-only, dan sync Notion tidak menimpa designer task bundle.
* Setelah `db push`, **restart dev server** (client Prisma lama memberi error "Unknown argument"). `deploy:vps` **tidak** menjalankan `db push`.
* Dropdown di dalam container `overflow-*` terpotong; render lewat portal `fixed`.
* Push body Notion memakai antrean in-memory per `pageId` (`src/lib/notion-body-push.ts`); efektif untuk 1 proses PM2, cluster >1 butuh lock DB.
* Ubah UI/role → perbarui wireframe: https://claude.ai/artifact/Fvq1og4yp9W5YTAz298HQL
* **Prisma + timestamptz**: Prisma menulis `DateTime` sebagai waktu tanpa zona yang ditafsirkan di zona sesi DB (Asia/Jakarta) dan membacanya kembali dengan pergeseran yang sama, jadi nilai tersimpan **−7 jam** dari UTC walau lewat Prisma tampak benar. SQL mentah yang menulis kolom ini harus memakai cast `::timestamp` tanpa `Z` (contoh `ensureTemplates` di `canva-insights/ingest.ts`), dan `to_char(... AT TIME ZONE 'UTC')` di SQL mentah menampilkan nilai yang bergeser.
* Env baru di VPS harus ditambahkan ke **`.next/standalone/.env`** (berlaku untuk `INSIGHTS_INGEST_TOKEN`).

## 📝 Sesi Terakhir

### 2026-12-03 — Asset Library ringkas dipulihkan (Claude Code, `🎨 [Frontend]` + `⚙️ [Backend]`)
* Permintaan pemilik: munculkan lagi menu Asset Library (tempel link Canva) **hanya sebagai peta aset untuk designer, tidak ikut terkirim ke deck**. Branch `feat/asset-library-lite` dari `chore/domain-meetimpro` (kode yang jalan di VPS). Commit `6bd7d88`, di-merge ke `main` lewat PR #14 (`85adad3`), **dirilis ke VPS 2026-12-03 ±12:40** (BUILD_ID `6G9b2EcMDreml9_gQUwyI`).
* Dipulihkan dari `9dcf69e^`: `/assets`, `src/components/assets/` (tanpa `AssetPicker`, `BriefAssetsList`, `NotionAssetImport`, `AssetLibraryNotionCard`), `actions/assets.ts`, `lib/asset-library.ts`, `lib/asset-productions.ts`, izin `asset.*` + `canManageAsset`/`canManageAllAssets`, menu sidebar, `asset.manage` di `/api/upload` (cover). Dibuang: Notion (sync/mirror/kolom), `TaskAsset`, Asset Report, sort "Paling dipakai".
* DB lokal: tabel dibuat lewat `scripts/sql/asset-library-lite.sql` (aditif), data 142 aset + 7 kategori dari `npx tsx scripts/import-asset-export.ts`. Diuji di browser (AUTH_MODE=off): grid, drawer detail (embed Canva), form edit; tsc bersih. Simpan form belum diklik-uji. Aset "Aesthetic Window Shadow" embed-nya ditolak Canva (link view tidak publik, masalah data lama).
* **Link edit**: hanya 20/142 aset punya Edit URL; database Notion arsip `798e…69c5` (properti + body page) dicek 2026-12-03 dan isinya sama, jadi tidak ada sumber lain. Link `/design/<ID>/edit` tanpa token ditolak Canva (diuji pemilik). Keputusan: tombol di drawer detail = **Edit di Canva** (ikon pensil, link edit) bila ada, selain itu **Lihat di Canva** (ikon mata, public view link). Link edit dilengkapi manual lewat form Edit Aset.
* **Rilis VPS (selesai 2026-12-03)**: backup `~/db-backups/can-freelance-20261203-123125-pre-asset-library-lite.dump` → `scripts/sql/asset-library-lite.sql` lewat `psql` (prisma CLI tidak ada di standalone) → data disalin dari DB lokal (`pg_dump --data-only` 3 tabel, zona waktu kedua DB Asia/Jakarta) → `deploy:vps`. Cek produksi (login pemilik): `/assets` 141 aktif + 1 arsip, 7 kategori, tanpa error console. Rilis ini juga membawa semua commit `chore/domain-meetimpro`.
* **Insiden rilis (2026-12-03)**: rilis Asset Library dari `feat/asset-library-lite` (basis `chore/domain-meetimpro`) **menimpa** rilis 2026-11-26 dari `feat/canva-insights-firefox-v2` (handover branch saya tidak mencatatnya) → ±30 menit produksi tanpa unduhan Firefox, extension turun versi, favicon lama. Dipulihkan: PR #13 di-merge ke `main` (konflik hanya handover), `main` dideploy. Cek produksi: favicon = repo, Notion Config › Extension Chrome & Firefox v1.4.0 (200), `/assets` 141+1 arsip. Ditemukan juga: deteksi `--no-mac-metadata` di `deploy-vps.sh` (dari `ecbc420`) tidak aktif di macOS → 2.058 file `._*` ikut rilis; diperbaiki `d0214be` (cek `tar --version` bsdtar), dideploy ulang, 0 file `._*`.

---

## Catatan untuk LLM / Editor Selanjutnya

* **Awal sesi**: baca `index.md`, file ini, lalu hanya modul yang relevan dengan tugas.
* **Akhir sesi**: perbarui file ini (status, keputusan, hal belum selesai) dan jaga ukurannya kecil.
