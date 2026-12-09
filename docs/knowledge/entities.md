# Entity Knowledge & Database Schema — CAN-Freelance

Dokumen ini memetakan seluruh model data Prisma, skema Postgres, serta properti sinkronisasi Notion API.

---

## 🗄️ Model Utama Database (Prisma Schema)

### 1. `Task` (Tabel `tasks`)
Entitas utama yang merepresentasikan Notion Card / Tugas Pekerjaan Desain.
* **Kolom Utama**:
  * `id`: String (Primary Key, default UUID/Cuid)
  * `notionPageId`: String (Unique Index) — Halaman Notion sumber
  * `title`: String — Nama tugas
  * `qtySubmit`: Decimal (`@default(1)`) — Jumlah template disubmit
  * `pages`: Decimal (`@default(0)`) — Jumlah halaman dasar per template
  * `brandId`: Foreign Key -> `Brand.id`
  * `doctypeId`: Foreign Key -> `Doctype.id`
  * `designerId`: Foreign Key -> `Designer.id`
  * `designStatusId`: Foreign Key -> `DesignStatus.id`
  * `poolScore`: Decimal (`@default(0)`) — Skor pool freelancer
  * `createdTime`, `lastEditedTime`: DateTime

* **`TaskShareLink`** (Tabel `task_share_links`): link publik view-only per task — `token` unik (acak 24 byte base64url), `createdById?`, `revokedAt?` (null = aktif; tanpa kedaluwarsa). Cascade saat task dihapus.

### 2. `Designer` (Tabel `designers`)
Entitas desainer / freelancer.
* **Kolom Utama**: `id`, `displayName`, `notionKey`, `status` (`'Active'` | `'Inactive'` | `'Resign'`), `role` (Jabatan), `contractType` (`Probation` | `Freelance` | `Fulltime`), `contractStartDate` (DateTime/Date), `inactiveStartDate` (DateTime/Date), `inactiveNote` (String), `resignDate` (DateTime/Date), `promotionDate` (DateTime/Date), `email`, `phone`, `bankName`, `bankAccount`.
* **Kaidah Bisnis**: Designer dengan `status === 'Resign'` memiliki total kalkulasi payroll = 0 dan badge UI merah coret. Status `Inactive` mencatat tanggal tidak aktif & alasan catatan inactive. Promosi jabatan mencatat `role` baru dan `promotionDate`.

### 3. `Doctype` (Tabel `doctypes`)
Entitas tipe dokumen (misal: `Regular-Presentation`, `Infographic`, `Social Media`).
* **Kolom Utama**: `id`, `name`, `pages` (base template pages), `rate`, `notionId`.
* **`qaChecklist`** (String[], 2026-10-29): item Checklist QA untuk production output Dropbox (Doctype presentasi: Preview, Master Slides, Keynote, PPT, PPTX). Kosong = tanpa checklist & tanpa gerbang In Review. Status centang disimpan di body kartu Notion (`## ✅ Checklist QA`), logika di `src/lib/checklist-qa.ts`.

### 4. `Brand` (Tabel `brands`)
Entitas brand / klien.
* **Kolom Utama**: `id`, `name`, `notionId`.

### 5. `DesignStatus` (Tabel `design_statuses`)
Entitas tahapan / status pengerjaan desain di Kanban.
* **Kolom Utama**: `id`, `displayName`, `notionKey` (unik), `statusGroup`, flag `countsAsSubmitted` / `countsAsApproved` / `countsAsProfileOnly` (payroll & laporan), `agentLocked` (bot AI tidak boleh set), `productionUnitId` (null = global dari Notion; terisi = status production lokal), `sortOrder`.
* **`KanbanColumn`** (`kanban_columns`): kolom Kanban per production (`statusKeys[]`, `color`, `actions`, `sortOrder`); tanpa baris = kolom default. **`ProductionUnit.source`**: `notion` | `local`. Detail: [`local-production.md`](local-production.md).

### 6. `ContractRate` (Tabel `contract_rates`)
Tarif kontrak khusus per desainer/doctype.
* **Kolom Utama**: `id`, `designerId`, `doctypeId`, `customRate`.

### 7. `BillingStatement` (Tabel `billing_statements`)
Laporan tagihan pembayaran desainer.
* **Kolom Utama**: `id`, `designerId`, `month`, `totalAmount`, `status`, `paidAt`.

### 8. `SyncLog` & `NotionConfig` (Log & Konfigurasi Sync)
Kredensial database Notion ID, API Key, dan histori log eksekusi sync (`status`, `startedAt`, `finishedAt`, `itemsProcessed`, `errors`).

### 9. Canva Insights (`canva_*`) — spek: [`canva-insights-spec.md`](canva-insights-spec.md) §4
* `Account.canvaBrandId` (unik) menghubungkan akun brand ke brand Canva Creator; diisi `scripts/seed-canva-brands.ts`.
* `CanvaTemplate` (id `EAH…`): metadata, `sourceDesignId` (`DAH…`), tautan `taskId` + `matchMethod` (`design_id` | `title` | `manual`).
* `CanvaTemplateDaily` (`templateId`, `date` hari UTC, `audience`) dan `CanvaBrandDaily` (`canvaBrandId`, `date`, `audience`): Applies/Usages harian. `audience` = `B` Free, `C` Pro, atau `ALL` (request tanpa `contentRoyalties`; jangan dijumlah bersama `B`/`C`).
* `CanvaTierScore`, `CanvaIngestBatch` (respons mentah + status `PENDING`/`PARSED`/`REJECTED`), `CanvaCollectorRun` (`RUNNING`/`OK`/`NEEDS_LOGIN`/`ERROR`).

---

## 🔄 Pemetaan Notion API -> Prisma Column

| Notion API Property | Tipe Property Notion | Prisma Target Field | Catatan Parsing |
| :--- | :--- | :--- | :--- |
| `Task Name` | `title` | `Task.title` | Wajib `.map(t => t.plain_text).join('')` |
| `Designer` | `relation` / `people` | `Task.designerId` | Lookup/upsert ke tabel `Designer` |
| `Doctype` | `select` / `relation` | `Task.doctypeId` | Lookup/upsert ke tabel `Doctype` |
| `Brand` | `relation` / `select` | `Task.brandId` | Lookup/upsert ke tabel `Brand` |
| `Status` | `status` / `select` | `Task.designStatusId` | Pemetaan status alias & title-case |
| `QTY Submit` | `number` | `Task.qtySubmit` | Coerce ke `Decimal` Prisma |
| `Pages` | `number` | `Task.pages` | Coerce ke `Decimal` Prisma |

## 🧩 Struktur Field per Production (Notion dinamis)

* **`ProductionUnit.fieldMapping`** (Json): nama properti Notion kustom per `FieldKey` inti. Hanya disimpan bila beda dari nama default (`DEFAULT_FIELD_ALIASES` di `src/lib/production-field-mapping.ts`).
* **`ProductionUnit.disabledFields`** (String[]): `FieldKey` inti yang dimatikan. Field wajib (`REQUIRED_FIELD_KEYS`: name, designer, doctype, designStatus, pages, qtySubmit, payrollMonth) tidak boleh masuk. Disarankan: taskMonth, brand.
* **`ProductionField`** (tabel `production_fields`): field tambahan per production. Kolom: `name` (= nama properti Notion = key di `Task.customFields`), `notionPropertyId` (mengenali rename di Notion), `type`, `options`, `source` (`app`/`notion`), `visible`, `editable`, `filterable` (dipakai filter board, putaran berikutnya), `missingInNotion`.
* Katalog tipe & konversi nilai: `src/lib/notion-field-types.ts`. Kelola lewat `src/app/actions/production-field.ts` (drawer Edit Production → Struktur Field & Field Tambahan).
* **`NotionPage`** (tabel `notion_pages`): page induk untuk database Task baru, satu `isDefault`. Diatur di Notion Config → Pages & Databases (Tambah Page, Default, Pindai, Lepas). Wizard production memakai dropdown page (default terpilih) + opsi "Page lain…" (bisa disimpan ke daftar). Input menerima ID atau link (`normalizeNotionId`).
* **`NotionDatabase.archived` / `parentPageId`**: database terdaftar otomatis dari production; "Pindai" mendaftarkan database lama di dalam page. Arsip = disembunyikan & tidak dipakai sebagai database default QA/Doctype, tetap terdaftar. Database milik production (aktif maupun diarsipkan) mengikuti status production-nya dan diatur di Production Hub (aksi di tabel = link Production Hub); tombol Arsipkan hanya untuk database tanpa production, dan server menolak mengarsipkan database milik production. Tombol Add Database & Delete dihapus.

---

## 📦 Asset Library (`asset_categories`, `assets`, `asset_productions`)
**Dipulihkan sebagian 2026-12-03 (Asset Library ringkas)**: hanya `/assets` + model `AssetCategory`, `Asset`, `AssetProduction` + izin `asset.view`/`asset.manage` (cakupan sama seperti dulu). Fungsinya memetakan aset Canva (link edit + public view link) sebagai bahan designer; **tidak** terhubung ke task, Design Brief, deck/improstd, maupun Notion (tanpa `TaskAsset`, Asset Report, picker brief, sinkron Notion, kolom `notionPageId`/`syncStatus`/`source`). Tabel dibuat aditif lewat `scripts/sql/asset-library-lite.sql`; data diisi dari ekspor lewat `npx tsx scripts/import-asset-export.ts` (142 aset, 7 kategori; aman diulang).
* **`Asset`**: `title`, `categoryId`, `tags[]`, `editUrl`, `previewUrl` (wajib, divalidasi `publicViewUrlError`), `coverUrl` (null = thumbnail Canva), `pages`, `notes`, `status` (`active`|`archived`), `canvaDesignId` (unik).
* **`AssetProduction`**: production berplatform Canva yang boleh memakai aset; kosong = aset bersama.

Riwayat: **dihapus 2026-11-14** (keputusan pemilik): Asset Library, Asset Report, picker "Ambil dari Library", sinkron Notion aset, relation `Assets`, izin `asset.*`, dan tabel `assets`/`asset_categories`/`asset_productions`/`task_assets`. Ekspor data: `backups/asset-export-20261114.json` (laptop, git-ignored) + `~/db-backups/can-freelance-20261114-asset-tables.dump` (VPS). Pengganti yang direncanakan: katalog elemen improstd (Element Board), lihat [`impro-brief-handoff.md`](impro-brief-handoff.md). Section `## 📦 Assets` di brief lama tetap teks, dirender sebagai daftar link.

* **`BundleContract`** (`bundle_contracts`): kontrak bundle dari trial yang lolos — `bundleId`, `designerId`, `trialOrderId` (unik), `price` (per periode), `contractStartDate`/`contractEndDate` (DATE), `notes`. **`BundleOrder.contractId`** = order periode kontrak (`orderType = 'Kontrak'`). Ringkasan untuk UI: `mapBundleContract` di `src/lib/queries.ts` (periods, usedPeriods, nextPeriod). Helper periode: `nextTaskMonth`, `taskMonthsInRange` (`period-utils.ts`).
* **`Platform.contractEndDate`** (DATE): akhir kontrak platform (Rate Card → Kontrak).

## Designer AI & Webhook Agent (2026-12-09)

* `Designer.isAgent` (`designers.is_agent`): designer AI (seed "Dsgn-Element (AI)", `notion_key = agent:dsgn-element`). Tidak ikut Billing Statement.
* `TaskComment.authorName` / `authorIsAgent`: penulis komentar (null untuk komentar lama).
* `AgentWebhook` (`agent_webhooks`): URL webhook keluar, event, status pemicu, secret HMAC terenkripsi; `productionUnitId` null = global.
* `TaskDesignOutput.source = "agent"`: lampiran dari bot. Detail: [`agent-webhook.md`](agent-webhook.md).
