import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { LangfuseClient } from '@/lib/langfuse';

const langfuse = new LangfuseClient();

const VALID_SCORE_NAMES = ['user-feedback', 'relevance'] as const;
type ScoreName = (typeof VALID_SCORE_NAMES)[number];

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedUser(req);
  if ('error' in auth) return auth.error;
  const user = auth.user;

  const { id: messageId } = await params;
  const { score, scoreName = 'user-feedback' } = await req.json();

  if (score !== 1 && score !== -1) {
    return NextResponse.json({ error: 'score must be 1 or -1' }, { status: 400 });
  }
  if (!VALID_SCORE_NAMES.includes(scoreName)) {
    return NextResponse.json({ error: `scoreName must be one of: ${VALID_SCORE_NAMES.join(', ')}` }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();

  // Fetch message to verify ownership and get Langfuse ids
  const { data: message, error: msgErr } = await supabase
    .from('messages')
    .select('id, langfuse_trace_id, langfuse_generation_id, conversation_id, conversations!inner(user_id)')
    .eq('id', messageId)
    .single();

  if (msgErr || !message) {
    return NextResponse.json({ error: 'Message not found' }, { status: 404 });
  }

  // Upsert feedback (one vote per user per message per score name)
  const { error: fbErr } = await supabase.from('message_feedback').upsert(
    { message_id: messageId, user_id: user.id, score, score_name: scoreName },
    { onConflict: 'message_id,user_id,score_name' },
  );

  if (fbErr) {
    return NextResponse.json({ error: 'Failed to save feedback' }, { status: 500 });
  }

  // Send score to Langfuse pinned to the generation when available
  const traceId = message.langfuse_trace_id;
  if (traceId) {
    const name = scoreName as ScoreName;
    langfuse.score.create({
      traceId,
      ...(message.langfuse_generation_id ? { observationId: message.langfuse_generation_id } : {}),
      name,
      value: score,
      comment: score === 1 ? 'thumbs_up' : 'thumbs_down',
    });
    await langfuse.score.flush();
  }

  return NextResponse.json({ ok: true });
}
