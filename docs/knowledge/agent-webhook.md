# Designer AI: Webhook & Agent API

Bot designer AI (mis. **"Dsgn-Element (AI)"** yang jalan di Orca) bekerja dari Kanban portal (`portal.meetimpro.site`):

1. Art Director meng-assign task ke designer AI, memindah task ke kolom pemicu, atau berkomentar.
2. Portal memanggil **webhook keluar** bot (fire-and-forget).
3. Bot membaca task + brief lewat **Agent API**, lalu menulis balik komentar, status, dan lampiran.

Kode: `src/lib/agent-webhook.ts` (kirim webhook), `src/lib/agent-api.ts` (auth), `src/lib/task-mutations.ts` (mutasi bersama server action & API), `src/app/api/agent/**` (endpoint), `src/app/actions/agent-webhook.ts` + `src/components/notion-config/AgentWebhookTab.tsx` (pengaturan).

## Model data

| Tabel / kolom | Isi |
| :--- | :--- |
| `designers.is_agent` | `true` = designer AI. Hanya task milik designer ini yang memicu webhook dan boleh ditulis Agent API. Disembunyikan dari Billing Statement (tidak dibayar). |
| `task_comments.author_name`, `author_is_agent` | Penulis komentar. Komentar dari UI kini juga menyimpan nama user; komentar lama `null`. Drawer menampilkan label **AI**. |
| `agent_webhooks` | Satu baris global (`production_unit_id` null) + opsional satu baris per production (menimpa global). Kolom: `url`, `enabled`, `events[]`, `trigger_statuses[]` (notionKey DesignStatus; kosong = semua), secret HMAC terenkripsi, hasil kiriman terakhir. |
| `task_design_outputs.source = 'agent'` | Lampiran dari bot (tautan atau gambar preview), tampil di drawer task bagian "Hasil desain". |

Migrasi aditif + seed designer AI: `prisma/sql/2026-12-09-agent-designer-webhook.sql` (idempoten, aman dijalankan ulang). Repo memakai SQL aditif + `db push`, bukan `prisma migrate` (folder `prisma/migrations` sudah tidak dipakai).

## Webhook keluar

Pengaturan: **Notion Config › Agent AI** (izin `integration.manage`).

### Setup (pemilik)

1. Pilih baris **Global** atau production.
2. Tempel **URL webhook** dari penerima apa adanya (mis. URL automation Orca `https://hooks.orca.dev/hooks/…`). Path tambahan dan query string (key di URL) disimpan dan dikirim persis.
3. Pilih cara penerima memeriksa panggilan:
   - **Key di URL** (Orca: pengirim "tidak bisa menandatangani"): cukup URL; kosongkan **Secret / key**.
   - **Standard Webhooks** (Orca: pengirim yang menandatangani, "standard signature"; secret diatur di kartu webhook › *Signing secret* › *Change…*): tempel **secret yang sama** di kolom **Secret / key** dan pilih **Tanda tangan › Standard Webhooks**. Secret boleh dengan atau tanpa prefix `whsec_` (tempelan berawalan `whsec_` otomatis memilih Standard Webhooks).
   - **Portal (x-agent-signature)**: untuk bot sendiri yang memverifikasi header portal.
   Jangan tempel URL di kolom secret (ditolak sejak 2026-12-09). Secret minimal 16 karakter.
4. Pilih event & status pemicu, **Simpan**, lalu **Kirim tes** (event `ping`).
5. Panel **Hasil tes** menampilkan status HTTP, **body respons penerima**, skema tanda tangan, dan langkah berikutnya. `401`/`403` tanpa secret = penerima butuh secret/key; `401`/`403` dengan secret = mode salah atau secret beda dengan di penerima. Kolom "Kiriman terakhir" (tooltip) menyimpan ringkasan yang sama, mis. `HTTP 401 · {"error":"unauthorized"}`.

| Event | Kapan |
| :--- | :--- |
| `task.assigned` | Designer task diganti ke designer AI (drawer task, buat task, ganti designer order bundle). |
| `task.status_changed` | Task milik designer AI pindah status (drag Kanban, tombol kartu, dropdown Design Status) ke salah satu status pemicu. |
| `task.comment_added` | User berkomentar di task milik designer AI. |

Aturan:
- Hanya untuk task yang **saat dikirim** di-assign ke designer `is_agent`.
- Perubahan oleh bot sendiri (Agent API) **tidak** memicu webhook (cegah loop).
- Perubahan dari sync Notion tidak memicu webhook (hanya aksi di portal).
- Timeout 5 dtk, 3 percobaan (jeda 1 dtk, 3 dtk); 4xx selain 408/429 tidak diulang. Gagal dicatat di log server (`[agent-webhook]`) dan kolom "Kiriman terakhir". Aksi user tidak pernah tertahan atau gagal karena webhook.
- Antrean di memori proses (seperti `runInBackground` lain): kiriman yang sedang diulang hilang bila proses restart. Bot bisa memakai `GET /api/agent/tasks` sebagai cadangan.

Payload (`POST`, `content-type: application/json`):

```json
{
  "event": "task.status_changed",
  "taskId": "44444444-4444-4444-4444-444444444444",
  "production": "canva-templates",
  "title": "Poster kopi",
  "status": "In Review",
  "previousStatus": "In Progress",
  "designer": { "id": "…", "name": "Dsgn-Element (AI)", "isAgent": true },
  "actor": { "name": "Art Director", "userCode": "FT-001" },
  "comment": null,
  "taskUrl": "https://portal.meetimpro.site/production/canva-templates?task=4444…",
  "briefApiUrl": "https://portal.meetimpro.site/api/agent/tasks/4444…",
  "occurredAt": "2026-12-09T06:54:58.969Z"
}
```

Header: `x-agent-event`, `x-agent-delivery` (UUID, sama untuk semua percobaan), `x-agent-timestamp` (detik Unix), dan bila secret diisi:

| Mode (`agent_webhooks.signing_scheme`) | Header tanda tangan |
| :--- | :--- |
| `standard` ([Standard Webhooks](https://www.standardwebhooks.com), dipakai Orca, Svix, dll.) | `webhook-id` (= `x-agent-delivery`), `webhook-timestamp` (= `x-agent-timestamp`), `webhook-signature: v1,<base64>` = HMAC-SHA256(kunci, `"<id>.<timestamp>.<raw body>"`), **plus** `x-agent-signature` di bawah. Kunci: buang prefix `whsec_` bila ada; bila sisanya base64 kanonik → hasil decode; selain itu byte mentah UTF-8. |
| `portal` (default) | `x-agent-signature: sha256=<hex>` = HMAC-SHA256(secret, `"<timestamp>.<raw body>"`). |

Bot wajib menghitung dari **body mentah**, bukan JSON yang di-parse ulang, dan sebaiknya menolak timestamp > 5 menit. Penerima Standard Webhooks cukup memakai library resmi (`standardwebhooks` npm/pip: `new Webhook(secret).verify(body, headers)`). Kolom `signing_scheme` ditambah lewat `prisma/sql/2026-12-09-agent-webhook-signing-scheme.sql` (aditif, idempoten; jalankan sebelum deploy kode).

**Insiden 2026-12-09**: Kirim tes ke automation Orca → `401 {"error":"unauthorized"}`. Penyebab: (1) webhook Orca memakai pemeriksaan "standard signature" (Standard Webhooks), sedangkan portal awalnya hanya mengirim `x-agent-signature`; (2) secret pertama kosong, lalu yang tersimpan ternyata **URL webhook itu sendiri** (tertempel/ter-autofill di kolom password). Perbaikan: mode tanda tangan Standard Webhooks, body respons penerima ditampilkan, secret berupa URL ditolak, autofill kolom secret dimatikan, URL disimpan persis seperti ditempel. Alternatif tanpa secret: pengirim "key di URL" di kartu Orca.

`taskUrl` membuka tab Kanban production dengan drawer task terbuka (`?task=`).

## Agent API

Semua endpoint: `Authorization: Bearer <AGENT_API_KEY>`. Task yang tidak di-assign ke designer AI → `403`. Error: `{ "error": { "message": "…" } }`.

| Method & path | Body | Hasil |
| :--- | :--- | :--- |
| `GET /api/agent/tasks?status=&production=&limit=` | – | Daftar task milik designer AI (terbaru dulu). |
| `GET /api/agent/tasks/:taskId` | – | `task`, `brief` (format `buildBriefPayload`, sama dengan `/api/brief`, termasuk brand), `comments` (50 terbaru), `attachments`, `allowedStatuses`. |
| `POST /api/agent/tasks/:taskId/comments` | `{ "content": "…" }` (≤5000) | `201`, komentar atas nama designer AI (juga dikirim ke Notion dengan prefix `[Dsgn-Element (AI)]`). |
| `PATCH /api/agent/tasks/:taskId/status` | `{ "status": "In Review" }` | Cocok tepat (tanpa alias) dengan notionKey/displayName DesignStatus **di lingkup production task** (lokal: status production; Notion: status global). Status `agent_locked` (default = approve) → `403` (keputusan Art Director). Gerbang Checklist QA berlaku → `409`. |
| `POST /api/agent/tasks/:taskId/attachments` | JSON `{ "url": "https://…", "title"? }` atau multipart `file` (PNG/JPEG/WebP ≤5 MB, dicek magic bytes) + `title`? | `201`. Gambar disimpan seperti upload referensi (`/api/uploads/…`). |

## Env

| Variabel | Keterangan |
| :--- | :--- |
| `AGENT_API_KEY` | Wajib untuk Agent API, ≥16 karakter acak (`openssl rand -hex 32`). Terpisah dari `BRIEF_API_KEY`. Di VPS: `.next/standalone/.env`, lalu restart PM2. |
| `ENCRYPTION_SECRET` | Sudah ada; dipakai untuk mengenkripsi secret HMAC webhook. |
| `APP_URL` | Basis `taskUrl`/`briefApiUrl` (lihat `getAppBaseUrl`). |

URL webhook tidak pernah di-hardcode: disimpan di tabel `agent_webhooks` lewat UI.

## Uji dengan curl

```bash
B=https://portal.meetimpro.site      # atau http://127.0.0.1:3002
K="Authorization: Bearer $AGENT_API_KEY"
T=<taskId milik designer AI>

curl -s "$B/api/agent/tasks" -H "$K"
curl -s "$B/api/agent/tasks/$T" -H "$K"
curl -s -X POST "$B/api/agent/tasks/$T/comments" -H "$K" -H 'content-type: application/json' -d '{"content":"Referensi siap direview."}'
curl -s -X PATCH "$B/api/agent/tasks/$T/status" -H "$K" -H 'content-type: application/json' -d '{"status":"In Review"}'
curl -s -X POST "$B/api/agent/tasks/$T/attachments" -H "$K" -H 'content-type: application/json' -d '{"url":"https://www.dropbox.com/s/…/final.pdf","title":"Final art"}'
curl -s -X POST "$B/api/agent/tasks/$T/attachments" -H "$K" -F file=@preview.png --form-string 'title=Preview v1'
```

Penerima webhook lokal untuk uji: jalankan server HTTP kecil yang mencatat body (atau layanan seperti webhook.site untuk staging saja), isi URL-nya di Notion Config › Agent AI, klik **Kirim tes**, lalu assign task ke "Dsgn-Element (AI)".

## Kolom Kanban alur designer AI

Sejak 2026-12-09 kolom Kanban dan status bisa diatur per production, dan production bisa dibuat **lokal (tanpa Notion)** dengan preset "Alur designer AI" (Brief → Referensi → Review AD - Referensi → Desain → Review AD - Desain → Final Art → Siap Upload). Status pemicu webhook dan `PATCH …/status` memakai status lingkup production task; status yang tidak boleh diset bot ditandai `agent_locked` (bukan lagi `counts_as_approved`). Detail model, aturan, dan langkah deploy: [`local-production.md`](local-production.md).
