import { createOpenAI } from '@ai-sdk/openai';
import { embed } from 'ai';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { createServerSupabaseClient } from '@/lib/supabase-server';

const albert = createOpenAI({
  baseURL: process.env.ALBERT_API_BASE_URL,
  apiKey: process.env.ALBERT_API_KEY,
});

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedUser(req);
  if ('error' in auth) return auth.error;

  const { query } = await req.json();

  if (!query || typeof query !== 'string' || query.trim() === '') {
    return NextResponse.json({ error: 'query is required' }, { status: 400 });
  }

  const { embedding } = await embed({
    model: albert.embedding(process.env.ALBERT_EMBEDDINGS_MODEL!),
    value: query.trim(),
  });

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc('match_chunks', {
    query_embedding: embedding,
    match_count: 5,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ chunks: data });
}
