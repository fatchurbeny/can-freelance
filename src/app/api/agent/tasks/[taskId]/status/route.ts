import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { agentError, authorizeAgentCall, readJson } from '@/lib/agent-api';
import { applyTaskStatus } from '@/lib/task-mutations';

export const dynamic = 'force-dynamic';

const eq = (a: string | null | undefined, b: string) => !!a && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Pindah status task oleh designer AI. Body: `{ "status": "<notionKey atau displayName DesignStatus>" }`.
 * Validasi tepat (tanpa alias), status approve (countsAsApproved) ditolak: approval tetap keputusan Art Director.
 */
export async function PATCH(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await context.params;
  const auth = await authorizeAgentCall(request, taskId);
  if ('response' in auth) return auth.response;

  const body = await readJson(request);
  const wanted = typeof body?.status === 'string' ? body.status.trim() : '';
  if (!wanted) return agentError(400, 'status wajib diisi.');

  const statuses = await prisma.designStatus.findMany();
  const status = statuses.find((s) => eq(s.notionKey, wanted)) ?? statuses.find((s) => eq(s.displayName, wanted));
  if (!status) {
    const valid = statuses.filter((s) => !s.countsAsApproved).map((s) => s.notionKey);
    return agentError(400, `Status "${wanted}" tidak dikenal. Pilihan: ${valid.join(', ')}`);
  }
  if (status.countsAsApproved) return agentError(403, `Status "${status.displayName}" hanya boleh diset Art Director.`);

  const res = await applyTaskStatus(taskId, status, auth.actor);
  if (!res.success) return agentError(409, res.error);
  return NextResponse.json({ ok: true, status: status.displayName, statusKey: status.notionKey, previousStatus: res.previousStatus });
}
