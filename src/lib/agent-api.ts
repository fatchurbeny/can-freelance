/**
 * Auth API designer AI (server-ke-server, docs/knowledge/agent-webhook.md):
 * `Authorization: Bearer <AGENT_API_KEY>` (kunci terpisah dari BRIEF_API_KEY / ELEMENTS_API_KEY).
 * Hanya task yang designer-nya `isAgent` yang bisa dibaca/ditulis; aksi tercatat atas nama designer AI itu.
 */
import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import type { AgentActor } from '@/lib/agent-webhook';

export const agentError = (status: number, message: string) =>
  NextResponse.json({ error: { message } }, { status, headers: { 'cache-control': 'no-store' } });

/** True bila header Authorization cocok dengan AGENT_API_KEY (≥16 karakter). */
export function hasAgentKey(request: Request): boolean {
  const key = process.env.AGENT_API_KEY;
  if (!key || key.length < 16) return false;
  const got = Buffer.from((request.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(key);
  return got.length === want.length && timingSafeEqual(got, want);
}

export interface AgentTask {
  id: string;
  notionPageId: string;
  productionUnitId: string;
  designer: { id: string; displayName: string };
}

/**
 * 401 kunci salah/tidak dikonfigurasi, 404 task tidak ada, 403 task tidak di-assign ke designer AI.
 */
export async function authorizeAgentCall(
  request: Request,
  taskId: string,
): Promise<{ task: AgentTask; actor: AgentActor } | { response: NextResponse }> {
  if (!hasAgentKey(request)) return { response: agentError(401, 'Kunci API agent salah atau belum dikonfigurasi.') };
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) return { response: agentError(404, 'Task tidak ditemukan.') };
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      notionPageId: true,
      productionUnitId: true,
      designer: { select: { id: true, displayName: true, isAgent: true } },
    },
  });
  if (!task) return { response: agentError(404, 'Task tidak ditemukan.') };
  if (!task.designer?.isAgent) return { response: agentError(403, 'Task tidak di-assign ke designer AI.') };
  const designer = { id: task.designer.id, displayName: task.designer.displayName };
  return {
    task: { id: task.id, notionPageId: task.notionPageId, productionUnitId: task.productionUnitId, designer },
    actor: { name: designer.displayName, userCode: null, isAgent: true },
  };
}

/** Body JSON atau null bila bukan JSON objek. */
export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
