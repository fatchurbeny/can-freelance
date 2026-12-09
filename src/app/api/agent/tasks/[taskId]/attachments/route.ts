import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { agentError, authorizeAgentCall, readJson } from '@/lib/agent-api';
import { saveUploadedFile } from '@/lib/upload-storage';
import { getAppBaseUrl } from '@/lib/public-origin';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 5 * 1024 * 1024;

/** Tipe gambar dari magic bytes (bukan dari nama/Content-Type kiriman). */
function imageExt(buf: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

const clean = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/**
 * Lampiran dari designer AI → tabel task_design_outputs (source "agent"), tampil di task drawer.
 * - JSON `{ "url": "https://…", "title"?: "…" }` : tautan file luar (Dropbox, Drive, Canva, …).
 * - multipart `file` (PNG/JPEG/WebP ≤ 5 MB) + `title`? : gambar preview, disimpan seperti upload referensi (/api/uploads/…).
 */
export async function POST(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await context.params;
  const auth = await authorizeAgentCall(request, taskId);
  if ('response' in auth) return auth.response;

  let url: string;
  let title: string | null;
  let kind: 'link' | 'image';
  const contentType = request.headers.get('content-type') || '';

  if (contentType.includes('multipart/form-data')) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return agentError(400, 'Body multipart tidak valid.');
    }
    const file = form.get('file');
    if (!(file instanceof File)) return agentError(400, 'Field file wajib diisi.');
    if (file.size > MAX_BYTES) return agentError(413, 'File maksimal 5 MB.');
    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = imageExt(buffer);
    if (!ext) return agentError(415, 'Hanya PNG, JPEG, atau WebP.');
    const filename = saveUploadedFile(buffer, ext);
    url = `${getAppBaseUrl()}/api/uploads/${filename}`;
    title = clean(form.get('title'), 300) ?? (file.name ? file.name.slice(0, 300) : null);
    kind = 'image';
  } else {
    const body = await readJson(request);
    if (!body) return agentError(400, 'Body harus JSON atau multipart/form-data.');
    const raw = typeof body.url === 'string' ? body.url.trim() : '';
    if (!/^https:\/\/\S+$/i.test(raw) || raw.length > 2000) return agentError(400, 'url harus tautan https.');
    url = raw;
    title = clean(body.title, 300);
    kind = 'link';
  }

  const row = await prisma.taskDesignOutput.upsert({
    where: { taskId_url: { taskId, url } },
    create: { taskId, url, source: 'agent', title, createdByCode: auth.task.designer.displayName.slice(0, 100) },
    update: { title },
  });
  await prisma.task.update({ where: { id: taskId }, data: { lastEditedTime: new Date() } });

  return NextResponse.json({ ok: true, attachment: { id: row.id, url: row.url, title: row.title, kind } }, { status: 201 });
}
