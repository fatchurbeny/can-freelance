import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { statusScopeForUnitId } from '@/lib/production-board';
import { authorizeAgentCall } from '@/lib/agent-api';
import { buildBriefPayload } from '@/lib/brief-extract';
import { publicBase } from '@/lib/impro-sso';
import { taskUrlFor } from '@/lib/agent-webhook';

export const dynamic = 'force-dynamic';

/**
 * Task + brief untuk designer AI (docs/knowledge/agent-webhook.md). Bearer AGENT_API_KEY;
 * hanya task yang di-assign ke designer AI. Brief = buildBriefPayload (format sama dengan /api/brief, termasuk brand).
 */
export async function GET(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await context.params;
  const auth = await authorizeAgentCall(request, taskId);
  if ('response' in auth) return auth.response;

  const [task, brief, statuses] = await Promise.all([
    prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        name: true,
        priority: true,
        taskMonth: true,
        lastEditedTime: true,
        productionUnit: { select: { slug: true, name: true } },
        designStatus: { select: { notionKey: true, displayName: true } },
        comments: { orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, content: true, authorName: true, authorIsAgent: true, createdAt: true } },
        designOutputs: { orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, url: true, source: true, title: true, createdAt: true } },
      },
    }),
    buildBriefPayload(taskId, { canViewAccount: true, appOrigin: publicBase(), publicBase: publicBase() }),
    // Status lingkup production task (lokal: status production; Notion: status global)
    statusScopeForUnitId(auth.task.productionUnitId).then((where) =>
      prisma.designStatus.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { displayName: 'asc' }],
        select: { notionKey: true, displayName: true, agentLocked: true },
      }),
    ),
  ]);
  if (!task || !brief) return NextResponse.json({ error: { message: 'Task tidak ditemukan.' } }, { status: 404 });

  return NextResponse.json(
    {
      task: {
        id: task.id,
        title: task.name,
        production: task.productionUnit.slug,
        productionName: task.productionUnit.name,
        status: task.designStatus?.displayName ?? null,
        statusKey: task.designStatus?.notionKey ?? null,
        priority: task.priority,
        taskMonth: task.taskMonth,
        designer: { id: auth.task.designer.id, name: auth.task.designer.displayName },
        taskUrl: taskUrlFor(task.productionUnit.slug, task.id),
        updatedAt: task.lastEditedTime.toISOString(),
      },
      brief,
      comments: task.comments.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
      attachments: task.designOutputs.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() })),
      /** Status yang boleh dikirim ke PATCH .../status (status `agentLocked`, mis. approve/Review AD, hanya untuk Art Director). */
      allowedStatuses: statuses.filter((s) => !s.agentLocked).map((s) => ({ key: s.notionKey, name: s.displayName })),
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
