# Production Lokal (tanpa Notion) & Kolom Kanban per Production

Sejak 2026-12-09 sebuah production bisa berjalan **tanpa Notion** (`production_units.source = 'local'`). Production Notion yang lama (`source = 'notion'`, default semua baris lama) berjalan persis seperti sebelumnya. Kolom Kanban kini dibaca **per production** (tabel `kanban_columns`), juga untuk production Notion ("Kanban per platform").

Kode: `src/lib/production-board.ts` (lingkup status, kolom, seed preset), `src/lib/local-status-presets.ts` (data preset), `src/app/actions/production-board.ts` (CRUD), `src/components/production-board/*` (UI), `src/components/production-wizard/StepSource.tsx` (pilihan sumber di wizard). SQL: `prisma/sql/2026-12-09-local-production.sql`.

## Model data

| Tabel / kolom | Isi |
| :--- | :--- |
| `production_units.source` | `'notion'` (default) atau `'local'`. Production lokal: `notion_task_db_id = ''`, tidak pernah disync. Tidak bisa diubah setelah dibuat. |
| `design_statuses.production_unit_id` | `NULL` = status **global** (dari sync Notion, dipakai semua production Notion). Terisi = status milik **satu production lokal**. |
| `design_statuses.agent_locked` | Bot designer AI (Agent API) tidak boleh men-set status ini → `403`. Saat migrasi diisi = `counts_as_approved`, status baru dari sync Notion juga = approved, jadi production Notion berperilaku sama. Bisa diubah di UI (untuk status global berlaku global). |
| `design_statuses.sort_order` | Urutan status production lokal (dropdown; status teratas = status awal task baru). |
| `kanban_columns` | `production_unit_id`, `key` (unik per production), `title`, `status_keys[]` (notionKey status; yang pertama = tujuan saat kartu di-drop), `color` (kunci palet `COLUMN_COLORS` di `kanban-config.ts`), `empty_message`, `actions` (tombol cepat kartu `[{label,target,doneLabel}]`), `sort_order`. Production tanpa baris → kolom default `COLUMNS`. |

**notionKey status lokal** = `local:<productionUnitId>:<nama awal>` (kolom `notion_key` tetap unik global). Ditetapkan sekali; ganti nama hanya mengubah `display_name`. UI dan Agent API menampilkan `display_name`.

**ID task lokal** = `notion_page_id = 'local_<uuid>'`, `notion_url = null`. `isNotionLinked()` (`src/lib/notion-link.ts`) mengembalikan `false` untuk prefix ini, sehingga semua jalur push Notion (status, field, body, komentar, Upload/Dropbox Link, Parameter Issue, payroll month) otomatis dilewati. Tombol "Buat di Notion" tidak muncul.

## Aturan

- **Lingkup status** (`statusScopeWhere`): task production lokal hanya boleh memakai status production itu; task production Notion hanya status global. Ditegakkan di `applyTaskStatus`, `updateTaskFieldsAction`, `createTaskAction`, dropdown task (`fetchTaskMetadataOptionsAction`), dan Agent API.
- `findPrismaDesignStatus(key, unit)`: production Notion tetap memakai alias lama (QA, Aproved, …); production lokal cocok tepat (notionKey/displayName) tanpa alias.
- **Sync Notion** (`syncNotionData`, `pushPendingLocalChangesToNotion`, mock sync) hanya memproses `source = 'notion'` dan hanya membaca/membuat status global. Tidak ada error/retry Notion untuk production lokal.
- **Payroll & laporan** tetap memakai flag status (`counts_as_submitted/approved/profile_only`), jadi task production lokal ikut Billing Statement bila statusnya `counts_as_approved` (designer AI tetap disembunyikan dari billing).
- Satu status hanya boleh di satu kolom (kartu tidak muncul dua kali). Status lokal tanpa kolom → task-nya tidak tampil di Kanban (UI memberi peringatan).
- Status lokal yang masih dipakai task tidak bisa dihapus.
- Field tambahan (`production_fields`) production lokal hanya disimpan di app (tanpa properti Notion).

## Preset production lokal (wizard)

| Preset | Status (urutan = kolom) |
| :--- | :--- |
| **Alur designer AI** (`ai_designer`) | Brief · Referensi · **Review AD - Referensi** · Desain · **Review AD - Desain** · Final Art · **Siap Upload** |
| Sederhana (`basic`) | Draft · In Progress · In Review · **Approved** · Reject |

Flag alur designer AI (keputusan koordinator 2026-12-09, opsi A): status **tebal** = `agent_locked` (hanya Art Director). Hanya **Siap Upload** `counts_as_approved` (masuk payroll); Review AD **tidak** dihitung approved. **Brief** `counts_as_submitted = false` (seperti Draft), lainnya `true`.

## UI

- **Production Hub › Tambah Production**: langkah Info Dasar punya "Sumber data" (Notion / Lokal). Lokal → pilih preset; langkah Notion Database & Skema Field dilewati.
- **Production Hub › Edit** (izin `production.create`, sama dengan Edit Production): bagian **6 · Status** dan **6b · Kolom Kanban**.
  - Lokal: tambah status (otomatis dapat kolom), ganti nama, flag Submitted/Approved/Profile Only/Kunci bot, urutkan, hapus.
  - Notion: status global read-only kecuali "Kunci bot" (berlaku untuk semua production Notion).
  - Kolom: judul, warna, status, urutan, tambah/hapus, Simpan kolom. Production Notion: tombol **Default** menghapus baris kolom (kembali ke `COLUMNS`).
- Hub menandai production lokal dengan badge **LOKAL**; Overview production lokal memakai kolom sebagai kartu status.

## Brand (akun)

Brand (`accounts`) milik **platform**, bukan production: dropdown Brand di task dan `brief.brand` Agent API hanya memakai brand platform production (`fetchTaskMetadataOptionsAction` → `accounts.platform_id = unit.platform_id`). Production lokal tidak butuh Notion untuk brand.

- **Wizard** (Lokal): bagian **Brand** menampilkan brand platform terpilih + input brand baru; brand baru dibuat di platform saat production dibuat (`ensurePlatformBrands`, `src/lib/production-brands.ts`, cocok nama tanpa huruf besar/kecil → tidak duplikat).
- **Edit Production › 5b · Brand** (hanya production lokal, izin `production.create`): daftar brand platform + jumlah task, tambah brand, dan **Pindahkan ke sini** untuk brand di platform lain yang belum dipakai task dan tanpa `canva_brand_id` (`src/app/actions/production-brand.ts`). Production Notion tetap lewat Account & Team / sync.
- Task drawer & Buat Task: bila platform belum punya brand, muncul petunjuk (bukan dropdown kosong tanpa penjelasan).
- Account & Team › Tambah Akun: tombol platform menampilkan nama production-nya (membedakan platform bernama mirip).

**Insiden 2026-12-09**: brand "Templatejson" dibuat di platform **Envato Elements** (milik SC_Elements, belum berkontrak), sedangkan production lokal `agent_element` memakai platform baru **envato_element** → brand tidak muncul di task. Perbaikan data: `prisma/sql/2026-12-09-agent-element-brand.sql` (idempoten; pindah hanya bila brand belum dipakai task). Dua platform Envato bernama mirip masih ada (lihat "Belum selesai" di handover).

## Designer AI (webhook & Agent API)

- Notion Config › Agent AI: daftar "Status pemicu" per baris production mengikuti lingkup status production itu (lokal: status lokal; Notion: status global). Baris Global menampilkan semua status (status lokal diberi nama production-nya).
- `GET /api/agent/tasks/:id` → `allowedStatuses` = status lingkup task yang **tidak** `agent_locked`.
- `PATCH /api/agent/tasks/:id/status` → cocok tepat dengan notionKey/displayName status lingkup task; `agent_locked` → `403`; status production lain → `400`.

## Deploy (pemilik)

1. Backup DB VPS (`pg_dump`, lihat pola di `session-handover.md`).
2. Jalankan SQL aditif (idempoten, aman diulang; juga jalankan `2026-12-09-agent-designer-webhook.sql` lebih dulu bila belum):
   `psql "$DATABASE_URL" -f prisma/sql/2026-12-09-local-production.sql`
   Isinya: kolom `production_units.source`, `design_statuses.{production_unit_id, agent_locked, sort_order}` (+FK, index), tabel `kanban_columns`, dan seed kolom default untuk setiap production Notion yang belum punya kolom.
3. Cek: `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` → kosong.
4. Deploy `main` seperti biasa (`VPS_SSH_PORT=2222 npm run deploy:vps`). Tidak ada env baru.
5. Uji: Production Hub › Tambah Production › Lokal › Alur designer AI; buat task, assign "Dsgn-Element (AI)"; atur URL webhook di Notion Config › Agent AI baris production itu dan centang status pemicu (mis. Review AD - Referensi, Review AD - Desain).

Perbaikan brand agent_element (PR brand, sesudah PR #16): backup DB → `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/sql/2026-12-09-agent-element-brand.sql` (output `UPDATE 1` lalu baris `Templatejson | envato_element`; ulang = `UPDATE 0`) → deploy `main`. Tanpa perubahan skema/env.

Rollback kode aman: kolom/tabel baru diabaikan kode lama (production lokal lalu tampak sebagai production Notion tanpa database, jadi arsipkan dulu bila rollback).
