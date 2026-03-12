import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { createServerSupabaseClient } from '@/lib/supabase-server';

type Params = { params: Promise<{ id: string }> };

// GET /api/conversations/:id — get conversation with messages
export async function GET(req: NextRequest, { params }: Params) {
  const auth = await getAuthenticatedUser(req);
  if ('error' in auth) return auth.error;
  const { id } = await params;

  const supabase = createServerSupabaseClient();

  // Verify ownership
  const { data: conv, error: convErr } = await supabase
    .from('conversations')
    .select('id, title, created_at, updated_at')
    .eq('id', id)
    .eq('user_id', auth.user.id)
    .single();

  if (convErr || !conv) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const { data: messages, error: msgErr } = await supabase
    .from('messages')
    .select('id, role, content, sources, created_at')
    .eq('conversation_id', id)
    .order('created_at', { ascending: true });

  if (msgErr) return NextResponse.json({ error: msgErr.message }, { status: 500 });

  return NextResponse.json({ ...conv, messages });
}

// PATCH /api/conversations/:id — update title
export async function PATCH(req: NextRequest, { params }: Params) {
  const auth = await getAuthenticatedUser(req);
  if ('error' in auth) return auth.error;
  const { id } = await params;

  const body = await req.json().catch(() => ({}));
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : undefined;
  if (!title) return NextResponse.json({ error: 'title is required' }, { status: 400 });

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('conversations')
    .update({ title })
    .eq('id', id)
    .eq('user_id', auth.user.id)
    .select('id, title, created_at, updated_at')
    .single();

  if (error || !data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(data);
}

// DELETE /api/conversations/:id — delete conversation (cascades to messages)
export async function DELETE(req: NextRequest, { params }: Params) {
  const auth = await getAuthenticatedUser(req);
  if ('error' in auth) return auth.error;
  const { id } = await params;

  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from('conversations')
    .delete()
    .eq('id', id)
    .eq('user_id', auth.user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return new NextResponse(null, { status: 204 });
}
