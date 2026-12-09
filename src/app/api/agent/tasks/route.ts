import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { agentError, hasAgentKey } from '@/lib/agent-api';
import { agentTaskApiUrl, taskUrlFor } from '@/lib/agent-webhook';

export const dynamic = 'force-dynamic';

/**
 * Daftar task yang di-assign ke designer AI (cadangan bila webhook terlewat).
 * Query opsional: `status` (notionKey/displayName), `production` (slug), `limit` (maks. 200, default 50).
 */
export async function GET(request: Request) {
  if (!hasAgentKey(request)) return agentError(401, 'Kunci API agent salah atau belum dikonfigurasi.');
  const params = new URL(request.url).searchParams;
  const status = params.get('status')?.trim();
  const production = params.get('production')?.trim();
  const limit = Math.min(Math.max(Number(params.get('limit')) || 50, 1), 200);

  const tasks = await prisma.task.findMany({
    where: {
      designer: { isAgent: true },
      ...(production ? { productionUnit: { slug: production } } : {}),
      ...(status
        ? {
            designStatus: {
              OR: [
                { notionKey: { equals: status, mode: 'insensitive' } },
                { displayName: { equals: status, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    },
    orderBy: { lastEditedTime: 'desc' },
    take: limit,
    select: {
      id: true,
      name: true,
      lastEditedTime: true,
      productionUnit: { select: { slug: true } },
      designStatus: { select: { displayName: true } },
      designer: { select: { displayName: true } },
    },
  });

  return NextResponse.json(
    {
      tasks: tasks.map((t) => ({
        taskId: t.id,
        title: t.name,
        production: t.productionUnit.slug,
        status: t.designStatus?.displayName ?? null,
        designer: t.designer?.displayName ?? null,
        updatedAt: t.lastEditedTime.toISOString(),
        taskUrl: taskUrlFor(t.productionUnit.slug, t.id),
        briefApiUrl: agentTaskApiUrl(t.id),
      })),
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
