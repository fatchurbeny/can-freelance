'use server';

import prisma from '@/lib/prisma';
import { assertPermission } from '@/lib/access';
import { decrypt, encrypt } from '@/lib/encryption';
import {
  AGENT_EVENTS, agentTaskApiUrl, deliverToConfig, isAgentEvent, isStandardWebhooksSecret, standardWebhooksKey, taskUrlFor, validateWebhookUrl,
  type AgentEvent, type DeliveryResult,
} from '@/lib/agent-webhook';

export interface AgentWebhookRow {
  id: string;
  productionUnitId: string | null;
  url: string;
  enabled: boolean;
  events: AgentEvent[];
  triggerStatuses: string[];
  hasSecret: boolean;
  /** Secret berformat Standard Webhooks (`whsec_…`) → header webhook-id/-timestamp/-signature ikut dikirim. */
  standardSigning: boolean;
  lastDeliveryAt: number | null;
  lastDeliveryOk: boolean | null;
  lastDeliveryError: string | null;
}

export interface AgentWebhookSettings {
  productions: { id: string; name: string; slug: string; source: string }[];
  /** productionUnitId null = status global (Notion); terisi = status production lokal. */
  statuses: { notionKey: string; displayName: string; productionUnitId: string | null }[];
  agents: { id: string; displayName: string; status: string }[];
  webhooks: AgentWebhookRow[];
  apiKeyConfigured: boolean;
}

/** Tab Notion Config › Agent AI: konfigurasi webhook (global + per production), status, designer AI. */
export async function getAgentWebhookSettingsAction(): Promise<AgentWebhookSettings> {
  await assertPermission('integration.manage');
  const [productions, statuses, agents, webhooks] = await Promise.all([
    prisma.productionUnit.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, slug: true, source: true } }),
    prisma.designStatus.findMany({
      orderBy: [{ sortOrder: 'asc' }, { displayName: 'asc' }],
      select: { notionKey: true, displayName: true, productionUnitId: true },
    }),
    prisma.designer.findMany({ where: { isAgent: true }, orderBy: { displayName: 'asc' }, select: { id: true, displayName: true, status: true } }),
    prisma.agentWebhook.findMany({ orderBy: { createdAt: 'asc' } }),
  ]);
  return {
    productions,
    statuses,
    agents,
    apiKeyConfigured: (process.env.AGENT_API_KEY?.length ?? 0) >= 16,
    webhooks: webhooks.map((w) => ({
      id: w.id,
      productionUnitId: w.productionUnitId,
      url: w.url,
      enabled: w.enabled,
      events: w.events.filter(isAgentEvent),
      triggerStatuses: w.triggerStatuses,
      hasSecret: !!w.encryptedSecret,
      standardSigning: isStandardSecretRow(w),
      lastDeliveryAt: w.lastDeliveryAt ? w.lastDeliveryAt.getTime() : null,
      lastDeliveryOk: w.lastDeliveryOk,
      lastDeliveryError: w.lastDeliveryError,
    })),
  };
}

function isStandardSecretRow(w: { encryptedSecret: string | null; secretIv: string | null }): boolean {
  if (!w.encryptedSecret || !w.secretIv) return false;
  try {
    return isStandardWebhooksSecret(decrypt(w.encryptedSecret, w.secretIv));
  } catch {
    return false;
  }
}

export interface SaveAgentWebhookInput {
  /** null = default global. */
  productionUnitId: string | null;
  url: string;
  enabled: boolean;
  events: string[];
  triggerStatuses: string[];
  /** undefined = secret tidak diubah, '' = hapus secret, string = ganti. */
  secret?: string;
}

export async function saveAgentWebhookAction(input: SaveAgentWebhookInput): Promise<{ success: boolean; error?: string }> {
  try {
    await assertPermission('integration.manage');
    const url = validateWebhookUrl(input.url || '');
    if (!url) return { success: false, error: 'URL webhook harus http(s) yang valid.' };
    const events = AGENT_EVENTS.filter((e) => input.events.includes(e));
    const known = new Set((await prisma.designStatus.findMany({ select: { notionKey: true } })).map((s) => s.notionKey));
    const triggerStatuses = Array.from(new Set(input.triggerStatuses.filter((s) => known.has(s))));
    if (input.productionUnitId) {
      const unit = await prisma.productionUnit.findUnique({ where: { id: input.productionUnitId }, select: { id: true } });
      if (!unit) return { success: false, error: 'Production tidak ditemukan.' };
    }

    let secretData: { encryptedSecret: string | null; secretIv: string | null } | undefined;
    if (input.secret !== undefined) {
      const secret = input.secret.trim();
      if (secret && secret.length < 16) return { success: false, error: 'Secret minimal 16 karakter.' };
      // Kasus produksi 2026-12-09: URL webhook tertempel/ter-autofill di kolom secret → penerima menolak (401).
      if (secret && (/^https?:\/\//i.test(secret) || secret === url)) {
        return { success: false, error: 'Kolom secret berisi URL. Tempel signing secret dari penerima (mis. whsec_…), bukan URL webhook.' };
      }
      if (secret && isStandardWebhooksSecret(secret) && !standardWebhooksKey(secret)) {
        return { success: false, error: 'Secret whsec_ tidak valid: bagian setelah "whsec_" harus base64. Salin ulang dari penerima.' };
      }
      if (secret) {
        const enc = encrypt(secret);
        secretData = { encryptedSecret: enc.encryptedData, secretIv: enc.iv };
      } else {
        secretData = { encryptedSecret: null, secretIv: null };
      }
    }

    const data = { url, enabled: !!input.enabled, events, triggerStatuses, ...(secretData ?? {}) };
    const existing = input.productionUnitId
      ? await prisma.agentWebhook.findUnique({ where: { productionUnitId: input.productionUnitId } })
      : await prisma.agentWebhook.findFirst({ where: { productionUnitId: null } });
    if (existing) await prisma.agentWebhook.update({ where: { id: existing.id }, data });
    else await prisma.agentWebhook.create({ data: { ...data, productionUnitId: input.productionUnitId } });
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Gagal menyimpan webhook.' };
  }
}

export async function deleteAgentWebhookAction(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    await assertPermission('integration.manage');
    await prisma.agentWebhook.delete({ where: { id } });
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Gagal menghapus webhook.' };
  }
}

/** Kirim event `ping` (payload contoh) ke webhook dan kembalikan hasilnya. */
export async function testAgentWebhookAction(id: string): Promise<{ success: boolean; error?: string; result?: DeliveryResult }> {
  try {
    const access = await assertPermission('integration.manage');
    const row = await prisma.agentWebhook.findUnique({ where: { id }, include: { productionUnit: { select: { slug: true } } } });
    if (!row) return { success: false, error: 'Webhook tidak ditemukan.' };
    const taskId = '00000000-0000-0000-0000-000000000000';
    const slug = row.productionUnit?.slug ?? null;
    const result = await deliverToConfig(row, {
      event: 'ping',
      taskId,
      production: slug,
      title: 'Tes webhook dari portal',
      status: null,
      previousStatus: null,
      designer: null,
      actor: { name: access.realUser?.name ?? null, userCode: access.realUser?.userCode ?? null },
      comment: null,
      taskUrl: taskUrlFor(slug, taskId),
      briefApiUrl: agentTaskApiUrl(taskId),
      occurredAt: new Date().toISOString(),
    });
    return { success: true, result };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Gagal mengirim tes.' };
  }
}
