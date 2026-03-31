import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { langfuse } from '@/lib/langfuse';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedUser(req);
  if ('error' in auth) return auth.error;
  const user = auth.user;

  const { id: messageId } = await params;
  const { score } = await req.json();

  if (score !== 1 && score !== -1) {
    return NextResponse.json({ error: 'score must be 1 or -1' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();

  // Fetch message to verify ownership and get trace id
  const { data: message, error: msgErr } = await supabase
    .from('messages')
    .select('id, langfuse_trace_id, conversation_id, conversations!inner(user_id)')
    .eq('id', messageId)
    .single();

  if (msgErr || !message) {
    return NextResponse.json({ error: 'Message not found' }, { status: 404 });
  }

  // Upsert feedback (one vote per user per message)
  const { error: fbErr } = await supabase.from('message_feedback').upsert(
    { message_id: messageId, user_id: user.id, score },
    { onConflict: 'message_id,user_id' },
  );

  if (fbErr) {
    return NextResponse.json({ error: 'Failed to save feedback' }, { status: 500 });
  }

  // Send score to Langfuse if trace id is available
  const traceId = message.langfuse_trace_id;
  if (traceId) {
    langfuse.score({
      traceId,
      name: 'user-feedback',
      value: score,
      comment: score === 1 ? 'thumbs_up' : 'thumbs_down',
    });
    await langfuse.flushAsync();
  }

  return NextResponse.json({ ok: true });
}
