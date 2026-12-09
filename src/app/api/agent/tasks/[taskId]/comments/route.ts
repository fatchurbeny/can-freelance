import { NextResponse } from 'next/server';
import { agentError, authorizeAgentCall, readJson } from '@/lib/agent-api';
import { insertTaskComment } from '@/lib/task-mutations';

export const dynamic = 'force-dynamic';

const MAX_COMMENT = 5000;

/** Komentar dari designer AI (atas nama designer task). Body: `{ "content": "..." }`. */
export async function POST(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await context.params;
  const auth = await authorizeAgentCall(request, taskId);
  if ('response' in auth) return auth.response;

  const body = await readJson(request);
  const content = typeof body?.content === 'string' ? body.content.trim() : '';
  if (!content) return agentError(400, 'content wajib diisi.');
  if (content.length > MAX_COMMENT) return agentError(400, `content maksimal ${MAX_COMMENT} karakter.`);

  const comment = await insertTaskComment(auth.task, content, auth.actor);
  return NextResponse.json(
    { ok: true, comment: { id: comment.id, content: comment.content, authorName: comment.authorName, createdAt: comment.createdAt.toISOString() } },
    { status: 201 },
  );
}
