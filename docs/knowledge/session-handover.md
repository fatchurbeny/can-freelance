# Session Handover Log — CAN-Freelance

Dokumen ini hanya memuat **status aktif** dan keputusan yang masih berlaku, agar murah dibaca di awal sesi (LLM: Claude, Gemini, GPT; editor: Claude Code, Cursor, VS Code, Antigravity).

**Riwayat lengkap** ada di [`archive/session-handover-through-2026-10-16.md`](archive/session-handover-through-2026-10-16.md) dan [`archive/session-handover-from-2026-10-17.md`](archive/session-handover-from-2026-10-17.md) (deploy VPS 2026-10-17). Jangan dibaca utuh; cari dengan `grep` bila butuh detail suatu fitur.

**Aturan menulis di sini**: simpan maksimal ±5 KB. Tambahkan entri sesi baru di bagian "Sesi Terakhir", lalu pindahkan entri lama ke `archive/` bila sudah melewati batas itu.

---

## 📌 Status Aktif

* **Branch**: `main` = **kode di VPS** (rilis 2026-12-09 ±15:16, BUILD_ID `LmmDYhFY__Jw_o4QAWhN8`, `e5d71e8`): PR #17 (brand production lokal) + PR #18 (mode tanda tangan webhook Portal/Standard Webhooks) di atas PR #16/#15. Tidak ada PR terbuka. Rollback: `.next/standalone.prev` = `fX2DyzyB3UAy5qeTtcbgc` (kode lama mengabaikan kolom `signing_scheme`). **Selalu deploy dari `main`** · **Peran terakhir**: `🛡️ [DevOps & Release]`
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

### 2026-12-09 — Fix Dropbox Link tidak terisi untuk task approved (Claude Code, `⚙️ [Backend]`, branch `fix/dropbox-output-approved-tasks`)
* Gejala: task "Seed Funding Pitch Deck (Seedline)" (agent_element, dibuat langsung di "Siap Upload") sudah berisi 3 zip di folder File Request, tapi Dropbox Link tetap "Menunggu file diunggah".
* Sebab: `syncDropboxOutputs` + `scanDropboxChecklists` (jalan di akhir sync Notion cron, ±tiap 30 mnt) membuang task `countsAsApproved`; "Siap Upload" = approved. Fix: `src/lib/dropbox-scan-scope.ts` (approved tetap dipindai bila dibuat ≤60 hari), pakai `dropboxFolderPath` tersimpan. Tes: `npm test`. Perlu rilis; sesudahnya sync berikutnya mengisi link otomatis.

### 2026-12-09 — Rilis `main` (PR #17 + #18) ke VPS (Claude Code, `🛡️ [DevOps & Release]`)
* Backup `~/db-backups/can-freelance-20261209-151421-pre-brand-webhook-signing.dump` (87,6 MB, 41 tabel) → `psql -v ON_ERROR_STOP=1 -1`: `2026-12-09-agent-element-brand.sql` (UPDATE 1, `Templatejson` kini di platform `envato_element` = platform `agent-element`) + `2026-12-09-agent-webhook-signing-scheme.sql` (kolom `signing_scheme` default `portal`) → `VPS_SSH_PORT=2222 npm run deploy:vps` (BUILD_ID `fX2DyzyB3UAy5qeTtcbgc` → `LmmDYhFY__Jw_o4QAWhN8`).
* Cek: PM2 online (0 unstable), `/login` 200, gerbang login OK, `/api/agent/tasks` tanpa key 401 / dengan key 200. Log error: hanya ping tes webhook 401 lama (sebelum rilis) + 1 "Failed to find Server Action" dari tab browser build lama (wajar).
* **Menunggu pemilik**: di Notion Config › Agent AI pilih Tanda tangan **Standard Webhooks** dan ganti Secret (sekarang berisi URL webhook, akan ditolak saat disimpan) dengan `whsec_…` yang sama di Orca, lalu "Kirim tes"; cek dropdown Brand task `agent_element`; tetap: 2 platform Envato bernama mirip, `taskUrl` webhook memakai domain portal.
* Riwayat sesi sebelumnya (fix webhook 401, PR #17, rilis PR #15+#16): `archive/session-handover-from-2026-10-17.md`.

---

## Catatan untuk LLM / Editor Selanjutnya

* **Awal sesi**: baca `index.md`, file ini, lalu hanya modul yang relevan dengan tugas.
* **Akhir sesi**: perbarui file ini (status, keputusan, hal belum selesai) dan jaga ukurannya kecil.
