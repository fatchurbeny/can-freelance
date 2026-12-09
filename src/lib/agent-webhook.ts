/**
 * Webhook keluar untuk designer AI (docs/knowledge/agent-webhook.md).
 * Dipicu dari aksi user di Kanban (assign, pindah status, komentar) pada task yang designer-nya `isAgent`.
 * Fire-and-forget: tidak pernah memblokir atau menggagalkan aksi user; kegagalan dicatat di log + baris AgentWebhook.
 */
import { createHmac, randomUUID } from 'crypto';
import prisma from '@/lib/prisma';
import { runInBackground } from '@/lib/background-sync';
import { decrypt } from '@/lib/encryption';
import { getAppBaseUrl } from '@/lib/public-origin';
import type { AuthUser } from '@/lib/permissions';

export const AGENT_EVENTS = ['task.assigned', 'task.status_changed', 'task.comment_added'] as const;
export type AgentEvent = (typeof AGENT_EVENTS)[number];
export const isAgentEvent = (v: unknown): v is AgentEvent => AGENT_EVENTS.includes(v as AgentEvent);

export interface AgentActor {
  name: string | null;
  userCode: string | null;
  /** true = perubahan datang dari designer AI sendiri (API agent) → webhook tidak dikirim (cegah loop). */
  isAgent: boolean;
}

export interface AgentWebhookPayload {
  event: AgentEvent | 'ping';
  taskId: string;
  production: string | null;
  title: string | null;
  status: string | null;
  previousStatus: string | null;
  designer: { id: string; name: string; isAgent: boolean } | null;
  actor: { name: string | null; userCode: string | null };
  comment: string | null;
  taskUrl: string;
  briefApiUrl: string;
  occurredAt: string;
}

const TIMEOUT_MS = 5000;
const RETRY_DELAYS_MS = [1000, 3000]; // 3 percobaan total

export function actorFromUser(user: AuthUser | null | undefined): AgentActor {
  return { name: user?.name ?? null, userCode: user?.userCode ?? null, isAgent: false };
}

export const taskUrlFor = (slug: string | null, taskId: string) =>
  `${getAppBaseUrl()}/production/${slug ?? ''}?task=${taskId}`;
export const agentTaskApiUrl = (taskId: string) => `${getAppBaseUrl()}/api/agent/tasks/${taskId}`;

/** Konfigurasi yang berlaku untuk production: baris production itu, bila tidak ada → baris global. */
export async function findWebhookFor(productionUnitId: string) {
  const own = await prisma.agentWebhook.findUnique({ where: { productionUnitId } });
  return own ?? prisma.agentWebhook.findFirst({ where: { productionUnitId: null } });
}

const sameStatus = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

interface EmitInput {
  event: AgentEvent;
  taskId: string;
  actor: AgentActor;
  previousStatus?: string | null;
  comment?: string | null;
}

/** Jadwalkan pengiriman webhook di background. Aman dipanggil dari mana saja; tidak pernah melempar. */
export function emitAgentEvent(input: EmitInput): void {
  if (input.actor.isAgent) return;
  try {
    runInBackground(`agent-webhook ${input.event} ${input.taskId}`, () => deliverAgentEvent(input));
  } catch (err) {
    console.error('[agent-webhook] gagal menjadwalkan:', err);
  }
}

async function deliverAgentEvent(input: EmitInput): Promise<void> {
  const task = await prisma.task.findUnique({
    where: { id: input.taskId },
    select: {
      id: true,
      name: true,
      productionUnitId: true,
      productionUnit: { select: { slug: true } },
      designStatus: { select: { notionKey: true, displayName: true } },
      designer: { select: { id: true, displayName: true, isAgent: true } },
    },
  });
  if (!task?.designer?.isAgent) return;

  const config = await findWebhookFor(task.productionUnitId);
  if (!config || !config.enabled || !config.url || !config.events.includes(input.event)) return;

  if (input.event === 'task.status_changed' && config.triggerStatuses.length > 0) {
    const current = [task.designStatus?.notionKey, task.designStatus?.displayName].filter(Boolean) as string[];
    if (!config.triggerStatuses.some((t) => current.some((c) => sameStatus(c, t)))) return;
  }

  const payload: AgentWebhookPayload = {
    event: input.event,
    taskId: task.id,
    production: task.productionUnit.slug,
    title: task.name,
    status: task.designStatus?.displayName ?? task.designStatus?.notionKey ?? null,
    previousStatus: input.previousStatus ?? null,
    designer: { id: task.designer.id, name: task.designer.displayName, isAgent: true },
    actor: { name: input.actor.name, userCode: input.actor.userCode },
    comment: input.comment ?? null,
    taskUrl: taskUrlFor(task.productionUnit.slug, task.id),
    briefApiUrl: agentTaskApiUrl(task.id),
    occurredAt: new Date().toISOString(),
  };
  await deliverToConfig(config, payload);
}

type WebhookRow = { id: string; url: string; encryptedSecret: string | null; secretIv: string | null; signingScheme: string };

/** Kirim payload ke satu konfigurasi + catat hasil terakhir. Mengembalikan hasil (dipakai tombol "Kirim tes"). */
export async function deliverToConfig(config: WebhookRow, payload: AgentWebhookPayload): Promise<DeliveryResult> {
  let secret: string | null = null;
  if (config.encryptedSecret && config.secretIv) {
    try {
      secret = decrypt(config.encryptedSecret, config.secretIv);
    } catch {
      secret = null;
    }
  }
  const result = await postWithRetry(config.url, payload, secret, parseSigningMode(config.signingScheme));
  if (!result.ok) {
    const detail = result.responseText ? ` · ${result.responseText.slice(0, 200)}` : '';
    console.error(`[agent-webhook] ${payload.event} task ${payload.taskId} gagal setelah ${result.attempts} percobaan: ${result.error}${detail}`);
  }
  try {
    await prisma.agentWebhook.update({
      where: { id: config.id },
      data: { lastDeliveryAt: new Date(), lastDeliveryOk: result.ok, lastDeliveryError: result.ok ? null : describeFailure(result).slice(0, 500) },
    });
  } catch (err) {
    console.error('[agent-webhook] gagal mencatat hasil:', err);
  }
  return result;
}

export interface DeliveryResult {
  ok: boolean;
  status: number | null;
  attempts: number;
  error: string | null;
  /** Potongan body respons penerima (≤500 karakter), agar alasan penolakan terlihat di UI. */
  responseText: string | null;
  /** Skema tanda tangan yang dipakai. */
  signing: SigningScheme;
}

/** Skema yang benar-benar dipakai pada satu kiriman. */
export type SigningScheme = 'none' | 'portal' | 'standard-webhooks';

/** Mode tanda tangan per webhook (kolom `agent_webhooks.signing_scheme`). */
export const SIGNING_MODES = ['portal', 'standard'] as const;
export type SigningMode = (typeof SIGNING_MODES)[number];
export const parseSigningMode = (v: unknown): SigningMode => (v === 'standard' ? 'standard' : 'portal');

/** Ringkasan kegagalan untuk kolom "Kiriman terakhir": `HTTP 401 · {"error":"unauthorized"}`. */
export function describeFailure(r: Pick<DeliveryResult, 'error' | 'responseText'>): string {
  return [r.error ?? 'gagal', r.responseText].filter(Boolean).join(' · ');
}

const RESPONSE_TEXT_MAX = 500;

async function readResponseText(res: Response): Promise<string | null> {
  try {
    const text = (await res.text()).replace(/\s+/g, ' ').trim();
    return text ? text.slice(0, RESPONSE_TEXT_MAX) : null;
  } catch {
    return null;
  }
}

/** Tanda tangan HMAC-SHA256 hex atas `${timestamp}.${body}` (skema x-agent-signature). */
export function signBody(secret: string, timestamp: string, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

/** Prefix secret Standard Webhooks (https://www.standardwebhooks.com): `whsec_<base64>`. */
export const STANDARD_WEBHOOKS_PREFIX = 'whsec_';
export const isStandardWebhooksSecret = (secret: string) => secret.startsWith(STANDARD_WEBHOOKS_PREFIX);

/**
 * Kunci HMAC Standard Webhooks dari secret/webhook key yang ditempel:
 * buang prefix `whsec_` bila ada, base64-decode bila bersih (dan kanonik), selain itu pakai byte mentah (UTF-8).
 */
export function standardWebhooksKey(secret: string): Buffer {
  const raw = (isStandardWebhooksSecret(secret) ? secret.slice(STANDARD_WEBHOOKS_PREFIX.length) : secret).trim();
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(raw) && raw.length % 4 === 0) {
    const decoded = Buffer.from(raw, 'base64');
    if (decoded.length > 0 && decoded.toString('base64') === raw) return decoded;
  }
  return Buffer.from(raw, 'utf8');
}

/** Header `webhook-signature` Standard Webhooks: `v1,<base64 HMAC-SHA256 atas "<id>.<timestamp>.<body>">`. */
export function standardWebhooksSignature(key: Buffer, id: string, timestamp: string, body: string): string {
  return `v1,${createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')}`;
}

/**
 * Header tanda tangan per percobaan.
 * - portal: `x-agent-signature: sha256=<hex>`.
 * - standard: `webhook-id` / `webhook-timestamp` / `webhook-signature`, plus x-agent-signature (bot lama tetap jalan).
 */
export function signingHeaders(secret: string | null, mode: SigningMode, deliveryId: string, timestamp: string, body: string): Record<string, string> {
  if (!secret) return {};
  const headers: Record<string, string> = { 'x-agent-signature': `sha256=${signBody(secret, timestamp, body)}` };
  if (mode === 'standard') {
    headers['webhook-id'] = deliveryId;
    headers['webhook-timestamp'] = timestamp;
    headers['webhook-signature'] = standardWebhooksSignature(standardWebhooksKey(secret), deliveryId, timestamp, body);
  }
  return headers;
}

const signingSchemeFor = (secret: string | null, mode: SigningMode): SigningScheme =>
  !secret ? 'none' : mode === 'standard' ? 'standard-webhooks' : 'portal';

async function postWithRetry(url: string, payload: AgentWebhookPayload, secret: string | null, mode: SigningMode): Promise<DeliveryResult> {
  const body = JSON.stringify(payload);
  const deliveryId = randomUUID();
  const signing = signingSchemeFor(secret, mode);
  let last: DeliveryResult = { ok: false, status: null, attempts: 0, error: null, responseText: null, signing };

  for (let attempt = 1; attempt <= RETRY_DELAYS_MS.length + 1; attempt++) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'user-agent': 'impro-portal-agent-webhook/1',
      'x-agent-event': payload.event,
      'x-agent-delivery': deliveryId,
      'x-agent-timestamp': timestamp,
    };
    Object.assign(headers, signingHeaders(secret, mode, deliveryId, timestamp, body));
    try {
      const res = await fetch(url, { method: 'POST', headers, body, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
      const responseText = await readResponseText(res);
      if (res.ok) return { ok: true, status: res.status, attempts: attempt, error: null, responseText, signing };
      const redirect = res.status >= 300 && res.status < 400 ? ` (redirect ke ${res.headers.get('location') ?? '?'}, tidak diikuti)` : '';
      last = { ok: false, status: res.status, attempts: attempt, error: `HTTP ${res.status}${redirect}`, responseText, signing };
      // 4xx selain 408/429 = salah konfigurasi penerima → tidak diulang
      if (res.status < 500 && res.status !== 408 && res.status !== 429) return last;
    } catch (err) {
      last = { ok: false, status: null, attempts: attempt, error: describeFetchError(err), responseText: null, signing };
    }
    const delay = RETRY_DELAYS_MS[attempt - 1];
    if (delay) await new Promise((r) => setTimeout(r, delay));
  }
  return last;
}

/** Pesan error jaringan yang bisa dibaca (fetch Node membungkus penyebab asli di `cause`). */
function describeFetchError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  if (err.name === 'TimeoutError') return `Timeout ${TIMEOUT_MS / 1000} dtk`;
  const cause = (err as { cause?: unknown }).cause;
  const causeMsg = cause instanceof Error ? ` (${(cause as { code?: string }).code ?? cause.name}: ${cause.message})` : '';
  return `${err.name}: ${err.message}${causeMsg}`;
}

/**
 * URL webhook valid: http(s) absolut, tanpa kredensial. Mengembalikan teks yang ditempel apa adanya (hanya di-trim),
 * agar path tambahan & query string (mis. key di URL) tersimpan persis seperti dari penerima.
 */
export function validateWebhookUrl(raw: string): string | null {
  const trimmed = raw.trim();
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password) return null;
    if (/\s/.test(trimmed)) return null;
    return trimmed;
  } catch {
    return null;
  }
}
