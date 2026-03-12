import { createOpenAI } from '@ai-sdk/openai';
import { createServerClient } from '@supabase/ssr';
import { createDataStreamResponse, embed, streamText } from 'ai';
import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { langfuse } from '@/lib/langfuse';

const albert = createOpenAI({
  baseURL: process.env.ALBERT_API_BASE_URL,
  apiKey: process.env.ALBERT_API_KEY,
});

export async function POST(req: NextRequest) {
  // Validate session
  const supabaseAuth = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll() {},
      },
    },
  );
  const { data: { user } } = await supabaseAuth.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { messages, posthogDistinctId } = await req.json();
  const query = messages[messages.length - 1].content as string;

  const trace = langfuse.trace({
    name: 'chat',
    input: { query },
    userId: user.id,
    metadata: {
      email: user.email,
      ...(posthogDistinctId ? { posthogDistinctId } : {}),
    },
  });

  // 1. Embed the query
  const { embedding } = await embed({
    model: albert.embedding(process.env.ALBERT_EMBEDDINGS_MODEL!),
    value: query.trim(),
  });

  // 2. Retrieve top 10 chunks above confidence threshold
  const supabase = createServerSupabaseClient();
  const { data: chunks, error } = await supabase.rpc('match_chunks', {
    query_embedding: embedding,
    match_count: 10,
    match_threshold: 0.7,
  });
  if (error) throw new Error(error.message);

  // 3. Build numbered sources for the prompt and annotations
  const sources = (chunks as {
    chunk_id: string;
    doc_id: string;
    chunk_text: string;
    title: string | null;
    url: string | null;
    audience: string | null;
    theme: string | null;
    similarity: number;
  }[]).map((c, i) => ({ index: i + 1, ...c }));

  trace.update({ metadata: { sourceCount: sources.length } });

  const systemPrompt = sources.length > 0
    ? `Tu es un assistant expert des services publics français.
Réponds à la question de l'utilisateur en te basant UNIQUEMENT sur les sources fournies.
Cite tes sources dans ta réponse en utilisant les numéros entre crochets : [1], [2], etc.

Sources :
${sources.map((s) => `[${s.index}]${s.title ? ` ${s.title}` : ''}\n${s.chunk_text}`).join('\n\n')}`
    : `Tu es un assistant expert des services publics français.
Aucune source pertinente n'a été trouvée pour cette question dans la base de données.
Informe l'utilisateur que tu ne disposes pas d'informations fiables pour répondre à sa question.`;

  const generation = trace.generation({
    name: 'answer',
    model: process.env.ALBERT_CHAT_MODEL,
    input: [{ role: 'system', content: systemPrompt }, ...messages],
  });

  // 4. Stream the answer — sources sent as message annotation before the text stream
  return createDataStreamResponse({
    execute: async (dataStream) => {
      dataStream.writeMessageAnnotation({ sources });

      const result = streamText({
        model: albert(process.env.ALBERT_CHAT_MODEL!),
        system: systemPrompt,
        messages,
        onFinish: async ({ text, usage }) => {
          generation.end({
            output: text,
            usage: { input: usage.promptTokens, output: usage.completionTokens },
          });
          trace.update({ output: text });
          await langfuse.flushAsync();
        },
      });

      result.mergeIntoDataStream(dataStream);
    },
  });
}
