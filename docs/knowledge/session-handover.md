# Session Handover Log — CAN-Freelance

Dokumen ini hanya memuat **status aktif** dan keputusan yang masih berlaku, agar murah dibaca di awal sesi (LLM: Claude, Gemini, GPT; editor: Claude Code, Cursor, VS Code, Antigravity).

**Riwayat lengkap** ada di [`archive/session-handover-through-2026-10-16.md`](archive/session-handover-through-2026-10-16.md) dan [`archive/session-handover-from-2026-10-17.md`](archive/session-handover-from-2026-10-17.md) (deploy VPS 2026-10-17). Jangan dibaca utuh; cari dengan `grep` bila butuh detail suatu fitur.

**Aturan menulis di sini**: simpan maksimal ±5 KB. Tambahkan entri sesi baru di bagian "Sesi Terakhir", lalu pindahkan entri lama ke `archive/` bila sudah melewati batas itu.

---

## 📌 Status Aktif

* **Branch**: `main` = **kode di VPS** (rilis 2026-12-09 ±14:40, BUILD_ID `fX2DyzyB3UAy5qeTtcbgc`, `f93e763`): PR #16 (production lokal + kolom Kanban per production) + PR #15 (designer AI webhook + Agent API, dirilis lebih dulu 2026-12-09 ±14:05, BUILD_ID `vk8-GAuXBMgfK4TiKULrz`) di atas PR #14/#13 + `d0214be`. **PR terbuka: #17** (`fix/local-production-brand`, brand production lokal + SQL data agent_element; belum dirilis). Rollback: `.next/standalone.prev` = `vk8-…` (kode lama mengabaikan kolom/tabel baru). **Selalu deploy dari `main`** · **Peran terakhir**: `🛡️ [DevOps & Release]`
* **Multi-Production**: Fase 1–8 sebagian besar selesai (Production Hub, platform per production, Dropbox File Request untuk Envato Elements, Bundle & Order Bundle, tarif per platform). Detail rencana: [`multi-production-plan.md`](multi-production-plan.md).
* **User Role Fase 1**: login ID + **PIN 4 digit** (sejak 2026-11-16, belum di-commit/rilis; PIN 6 angka lama masih bisa masuk lewat tautan "PIN saya masih 6 angka" lalu wajib ganti, `src/lib/pin-rules.ts`), role berbasis permission, Membership per ProductionUnit, "Lihat sebagai", halaman `/user-role`, `/profile`. Spec: [`user-role-spec.md`](user-role-spec.md). `AUTH_MODE=session` aktif di `.env` lokal dan VPS Biznet GIO.
* **Sidebar**: pindah ke `layout.tsx` (`AppSidebar`), grup dropdown gaya pohon. Pola baku: [`sidebar-dropdown-pattern.md`](sidebar-dropdown-pattern.md).

## ⏳ Belum Selesai / Menunggu

* **Domain**: app di `https://portal.meetimpro.site` sejak 2026-11-25; domain lama redirect 308 (kecuali ingest extension). Detail: [`domain-migration-meetimpro.md`](domain-migration-meetimpro.md), `grep "meetimpro" archive/`.

* Extension 1.4.0 belum di-reload di 5 profil Canva; setelah semua 1.4.0, hapus pengecualian `/api/insights` di vhost `portal.fatchurbeny.com.conf`.

* Ganti PIN admin `FT-001` (menunggu user). DB lokal: Postgres 16 Homebrew; VPS: Postgres 16 Ubuntu (lihat arsip 2026-11-09).
* Tab Email Notifications & Overview di production Elements masih konten Canva. Kanban per platform: kolom per production (lihat `local-production.md`).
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

### 2026-12-09 — Fix "Kirim tes" webhook Orca 401 (Claude Code, `🔄 [API & Notion Integration]`)
* Penyebab (cek read-only VPS): baris `agent_webhooks` production `agent-element` → `hooks.orca.dev` menjawab `401 {"error":"unauthorized"}`. Awalnya tanpa secret; lalu secret tersimpan = **URL webhook itu sendiri** (bukan `whsec_…`). Orca memeriksa Standard Webhooks, portal hanya mengirim `x-agent-signature`.
* Branch `fix/agent-webhook-standard-signing`: pilihan **Tanda tangan** (Portal / Standard Webhooks; kunci dengan/tanpa `whsec_`), body respons penerima disimpan + panel "Hasil tes", secret berupa URL ditolak, autofill dimatikan, URL disimpan persis. Kolom baru `agent_webhooks.signing_scheme` → jalankan `prisma/sql/2026-12-09-agent-webhook-signing-scheme.sql` **sebelum** deploy. Tanpa env baru.
* **Menunggu**: pemilik mencoba pengirim "key di URL" di Orca (tanpa perubahan portal); bila memilih Standard Webhooks: merge + SQL + deploy, lalu tempel secret yang sama di Orca dan Secret / key.

### 2026-12-09 — Brand production lokal tidak muncul di task (PR #17) (Claude Code, `🔄 [API & Notion Integration]` + `🎨 [Frontend & UI/UX]`)
* Akar masalah: brand milik **platform**; `agent_element` di platform `envato_element`, `Templatejson` dibuat di platform mirip `Envato Elements` → dropdown kosong. Bukan Notion. Detail & UI baru: [`local-production.md`](local-production.md) › Brand.
* Deploy: backup → `prisma/sql/2026-12-09-agent-element-brand.sql` (idempoten) → deploy `main`. Belum dijalankan.
* Celah lain (belum dikerjakan): 2 platform Envato bernama mirip (gabungkan/ganti nama, `Envato Elements` belum berkontrak); `agent_webhooks` di VPS masih kosong (URL webhook belum diisi); `taskUrl` webhook memakai domain portal walau `APP_URL` lokal.

### 2026-12-09 — Rilis `main` (PR #15 + #16) ke VPS (`🛡️ [DevOps & Release]`)
* BUILD_ID `fX2DyzyB3UAy5qeTtcbgc`; backup `…-20261209-143316-pre-local-production.dump`. Detail lengkap dipindah ke `archive/session-handover-from-2026-10-17.md`.
* Gotcha: worktree tanpa `.env` → `next build` gagal di "Collecting page data"; salin `.env` atau set `DATABASE_URL`.
* **Menunggu pemilik**: board Notion dengan login; `AGENT_API_KEY` ke bot; uji production lokal (Alur designer AI).

---

## Catatan untuk LLM / Editor Selanjutnya

* **Awal sesi**: baca `index.md`, file ini, lalu hanya modul yang relevan dengan tugas.
* **Akhir sesi**: perbarui file ini (status, keputusan, hal belum selesai) dan jaga ukurannya kecil.
