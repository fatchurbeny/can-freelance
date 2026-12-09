/**
 * Mutasi task tanpa guard sesi, dipakai bersama oleh server action (src/app/actions/qa.ts, guard di sana)
 * dan API agent (src/app/api/agent, guard Bearer AGENT_API_KEY). JANGAN diberi 'use server':
 * fungsi di sini tidak memeriksa izin pemanggil.
 */
import { Client } from '@notionhq/client';
import prisma from '@/lib/prisma';
import type { Prisma } from '../../generated/prisma';
import { isLocalSource, statusScopeWhere } from '@/lib/production-board';
import { decrypt } from '@/lib/encryption';
import { markdownToNotionBlocks } from '@/lib/notion-body-blocks';
import { pushBodyToNotion } from '@/lib/notion-body-push';
import { runInBackground } from '@/lib/background-sync';
import { scanDropboxChecklists } from '@/lib/dropbox-checklist';
import { resolveWriteName, type FieldMapping } from '@/lib/production-field-mapping';
import { checklistGateError, ensureChecklistSection, isQaStatus } from '@/lib/checklist-qa';
import { isNotionLinked } from '@/lib/notion-link';
import { emitAgentEvent, type AgentActor } from '@/lib/agent-webhook';

export async function getNotionClientAndDatabase(databaseIdOverride?: string | null) {
  const activeConfig = await prisma.notionConfig.findFirst({
    include: { databases: { where: { archived: false } } },
  });
  if (!activeConfig) return null;
  const activeApiKey = decrypt(activeConfig.encryptedApiKey, activeConfig.iv);
  if (!activeApiKey) return null;
  const dbId = databaseIdOverride
    || (activeConfig.databases[0]
      ? decrypt(activeConfig.databases[0].encryptedDatabaseId, activeConfig.databases[0].iv)
      : process.env.NOTION_DATABASE_ID || null);
  return {
    client: new Client({ auth: activeApiKey }),
    databaseId: dbId,
  };
}

export async function getNotionClient() {
  const res = await getNotionClientAndDatabase();
  return res ? res.client : null;
}

export function findNotionStatusOption(options: Array<{ id: string; name: string }>, targetKey: string) {
  if (!options || !targetKey) return null;
  const cleanTarget = targetKey.trim().toLowerCase();

  // 1. Direct exact or ID match (case-insensitive)
  const exact = options.find((opt) => opt.name.toLowerCase() === cleanTarget || opt.id === targetKey);
  if (exact) return exact;

  // 2. Normalized alphanumeric match (e.g. "in progress" vs "inprogress")
  const normTarget = cleanTarget.replace(/[^a-z0-9]/g, '');
  const normMatch = options.find((opt) => opt.name.toLowerCase().replace(/[^a-z0-9]/g, '') === normTarget);
  if (normMatch) return normMatch;

  // 3. Known alias rules
  if (cleanTarget === 'qa' || cleanTarget.includes('q&a') || cleanTarget.includes('in qa') || cleanTarget.includes('quality assurance')) {
    const qaMatch = options.find((opt) => opt.name.toLowerCase().includes('qa'));
    if (qaMatch) return qaMatch;
  }

  if (cleanTarget.includes('aprov') || cleanTarget.includes('approv')) {
    if (cleanTarget.includes('profile')) {
      const profileMatch = options.find((opt) => opt.name.toLowerCase().includes('profile'));
      if (profileMatch) return profileMatch;
    } else {
      const approvedMatch = options.find(
        (opt) => (opt.name.toLowerCase().includes('aprov') || opt.name.toLowerCase().includes('approv')) && !opt.name.toLowerCase().includes('profile')
      );
      if (approvedMatch) return approvedMatch;
    }
  }

  if (cleanTarget.includes('not start') || cleanTarget === 'todo' || cleanTarget === 'to do') {
    const notStartedMatch = options.find((opt) => opt.name.toLowerCase().includes('not start'));
    if (notStartedMatch) return notStartedMatch;
  }

  if (cleanTarget.includes('progress') || cleanTarget.includes('doing') || cleanTarget.includes('working')) {
    const inProgMatch = options.find((opt) => opt.name.toLowerCase().includes('progress'));
    if (inProgMatch) return inProgMatch;
  }

  if (cleanTarget.includes('review')) {
    const reviewMatch = options.find((opt) => opt.name.toLowerCase().includes('review'));
    if (reviewMatch) return reviewMatch;
  }

  if (cleanTarget.includes('draft')) {
    const draftMatch = options.find((opt) => opt.name.toLowerCase().includes('draft'));
    if (draftMatch) return draftMatch;
  }

  if (cleanTarget.includes('reject')) {
    const rejectMatch = options.find((opt) => opt.name.toLowerCase().includes('reject'));
    if (rejectMatch) return rejectMatch;
  }

  return null;
}

export async function getNotionPageStatusProperty(notionClient: Client, page: any, propertyName = 'Design Status') {
  try {
    if (page.parent?.type === 'data_source_id') {
      const dataSource: any = await notionClient.dataSources.retrieve({
        data_source_id: page.parent.data_source_id,
      });
      return dataSource.properties?.[propertyName] || null;
    }
    if (page.parent?.type === 'database_id') {
      const db: any = await notionClient.databases.retrieve({
        database_id: page.parent.database_id,
      });
      if (db.properties?.[propertyName]) {
        return db.properties[propertyName];
      }
      if (db.data_sources?.[0]?.id) {
        const ds: any = await notionClient.dataSources.retrieve({
          data_source_id: db.data_sources[0].id,
        });
        return ds.properties?.[propertyName] || null;
      }
    }
  } catch (err) {
    console.warn('Failed to retrieve Notion status property from schema:', err);
  }
  return null;
}

export async function syncNotionPageBodyBlocks(client: Client, pageId: string, bodyText: string | null | undefined) {
  if (bodyText === undefined) return;
  // Serialised + coalesced per page (see notion-body-push.ts) — prevents duplicated bodies
  await pushBodyToNotion(client, pageId, bodyText, markdownToNotionBlocks);
}

/**
 * Cari DesignStatus untuk `statusKey` di lingkup production `unit`:
 * - production lokal: hanya status milik production itu, cocok tepat (notionKey/displayName, tanpa alias);
 * - production Notion / tanpa unit: hanya status global (sync Notion), dengan alias lama (QA, Aproved, …).
 */
export async function findPrismaDesignStatus(statusKey: string, unit?: { id: string; source?: string | null } | null) {
  const scope = statusScopeWhere(unit);
  const find = (where: Prisma.DesignStatusWhereInput) => prisma.designStatus.findFirst({ where: { AND: [scope, where] } });

  // 1. Direct search (case-insensitive)
  let status = await find({
    OR: [
      { notionKey: { equals: statusKey, mode: 'insensitive' } },
      { displayName: { equals: statusKey, mode: 'insensitive' } },
    ],
  });
  if (status || isLocalSource(unit)) return status;

  // 2. Alias mapping fallback
  const clean = statusKey.toLowerCase();
  if (clean.includes('qa') || clean.includes('q&a')) {
    status = await find({
      OR: [
        { notionKey: { contains: 'QA', mode: 'insensitive' } },
        { displayName: { contains: 'QA', mode: 'insensitive' } },
      ],
    });
  } else if (clean.includes('aprov') || clean.includes('approv')) {
    const isProfile = clean.includes('profile');
    status = await find(
      isProfile
        ? { notionKey: { contains: 'Profile', mode: 'insensitive' } }
        : {
            AND: [
              { notionKey: { contains: 'aprov', mode: 'insensitive' } },
              { NOT: { notionKey: { contains: 'Profile', mode: 'insensitive' } } },
            ],
          },
    );
  } else if (clean.includes('progress')) {
    status = await find({ notionKey: { contains: 'Progress', mode: 'insensitive' } });
  } else if (clean.includes('start')) {
    status = await find({ notionKey: { contains: 'Start', mode: 'insensitive' } });
  } else if (clean.includes('review')) {
    status = await find({ notionKey: { contains: 'Review', mode: 'insensitive' } });
  } else if (clean.includes('draft')) {
    status = await find({ notionKey: { contains: 'Draft', mode: 'insensitive' } });
  } else if (clean.includes('reject')) {
    status = await find({ notionKey: { contains: 'Reject', mode: 'insensitive' } });
  }
  return status;
}

type DesignStatusRow = NonNullable<Awaited<ReturnType<typeof prisma.designStatus.findUnique>>>;

/**
 * Pindahkan task ke `status`: gerbang Checklist QA, simpan DB, scan Dropbox (masuk QA), push status ke Notion
 * di background, lalu webhook agent `task.status_changed`. Tanpa cek izin; pemanggil wajib guard sendiri.
 */
export async function applyTaskStatus(
  taskId: string,
  status: DesignStatusRow,
  actor: AgentActor,
): Promise<{ success: true; previousStatus: string | null } | { success: false; error: string }> {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: {
      designStatus: true,
      doctype: { select: { qaChecklist: true } },
      productionUnit: { select: { id: true, source: true, fieldMapping: true, platform: { select: { outputType: true } } } },
    },
  });
  if (!task) return { success: false, error: 'Task not found' };
  // Status harus milik lingkup production task (lokal: status production itu; Notion: status global)
  const expectedUnitId = isLocalSource(task.productionUnit) ? task.productionUnit.id : null;
  if ((status.productionUnitId ?? null) !== expectedUnitId) {
    return { success: false, error: `Status "${status.displayName}" bukan status production ini.` };
  }
  const localUnit = isLocalSource(task.productionUnit);
  const previousStatus = task.designStatus?.displayName ?? task.designStatus?.notionKey ?? null;

  // Checklist QA (production Dropbox): QA → In Review hanya bila semua item tercentang
  const isDropbox = task.productionUnit.platform.outputType === 'dropbox_link';
  const required = task.doctype?.qaChecklist ?? [];
  const gateError = checklistGateError({ isDropbox, current: task.designStatus, target: status, bodyText: task.bodyText, required });
  if (gateError) return { success: false, error: gateError };

  // Task lama tanpa section: buat saat masuk QA
  const checklistBody = isDropbox && isQaStatus(status) ? ensureChecklistSection(task.bodyText, required) : task.bodyText;
  const bodyChanged = (checklistBody ?? null) !== (task.bodyText ?? null);

  // 1. Immediately update local database for instant response
  await prisma.task.update({
    where: { id: taskId },
    data: {
      designStatusId: status.id,
      lastEditedTime: new Date(),
      ...(bodyChanged ? { bodyText: checklistBody } : {}),
    },
  });

  // Masuk QA: periksa folder Dropbox sekarang (centang format yang sudah diunggah)
  if (isDropbox && isQaStatus(status)) runInBackground('dropbox-checklist-scan', async () => { await scanDropboxChecklists([taskId]); });

  // 2. Offload international Notion API network call to background
  if (!localUnit && isNotionLinked(task.notionPageId)) {
    runInBackground(`Update Notion Status for Task ${task.name || taskId}`, async () => {
      const notionClient = await getNotionClient();
      if (!notionClient) return;

      const page = await notionClient.pages.retrieve({ page_id: task.notionPageId });
      if (!('properties' in page)) return;

      const statusKey = resolveWriteName(page.properties, 'designStatus', task.productionUnit.fieldMapping as FieldMapping);
      if (!statusKey) return;
      const statusProperty = await getNotionPageStatusProperty(notionClient, page, statusKey);
      const statusOption = statusProperty?.type === 'status' && statusProperty.status?.options
        ? findNotionStatusOption(statusProperty.status.options, status.notionKey || status.displayName)
        : null;

      const statusPayload = statusOption
        ? { id: statusOption.id }
        : { name: status.notionKey || status.displayName };

      await notionClient.pages.update({
        page_id: task.notionPageId,
        properties: {
          [statusKey]: {
            status: statusPayload,
          },
        },
      });

      if (bodyChanged) await syncNotionPageBodyBlocks(notionClient, task.notionPageId, checklistBody);
    });
  }

  if (task.designStatusId !== status.id) {
    emitAgentEvent({ event: 'task.status_changed', taskId, actor, previousStatus });
  }
  return { success: true, previousStatus };
}

/**
 * Simpan komentar task + kirim ke Notion (best-effort) + webhook agent `task.comment_added`.
 * Tanpa cek izin; pemanggil wajib guard sendiri.
 */
export async function insertTaskComment(
  task: { id: string; notionPageId: string },
  content: string,
  author: AgentActor,
) {
  const comment = await prisma.taskComment.create({
    data: { taskId: task.id, content, authorName: author.name, authorIsAgent: author.isAgent },
  });

  // Task production lokal punya ID `local_…` → isNotionLinked false, tidak ada panggilan Notion
  if (isNotionLinked(task.notionPageId)) {
    try {
      const notionClient = await getNotionClient();
      if (notionClient) {
        const text = author.isAgent && author.name ? `[${author.name}] ${content}` : content;
        await notionClient.comments.create({
          parent: { page_id: task.notionPageId },
          rich_text: [{ text: { content: text.slice(0, 2000) } }],
        });
      }
    } catch (notionErr) {
      console.error('Failed to sync comment to Notion:', notionErr);
    }
  }

  emitAgentEvent({ event: 'task.comment_added', taskId: task.id, actor: author, comment: content });
  return comment;
}
