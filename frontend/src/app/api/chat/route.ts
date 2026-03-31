import { createOpenAI } from '@ai-sdk/openai';
import { createDataStreamResponse, embed, streamText } from 'ai';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { langfuse } from '@/lib/langfuse';

const albert = createOpenAI({
  baseURL: process.env.ALBERT_API_BASE_URL,
  apiKey: process.env.ALBERT_API_KEY,
});

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedUser(req);
  if ('error' in auth) return auth.error;
  const user = auth.user;

  const { messages, posthogDistinctId, conversationId } = await req.json();
  const query = messages[messages.length - 1].content as string;

  const supabase = createServerSupabaseClient();

  const trace = langfuse.trace({
    name: 'chat',
    input: { query },
    userId: user.id,
    metadata: {
      email: user.email,
      ...(posthogDistinctId ? { posthogDistinctId } : {}),
    },
  });

  const convSetupSpan = trace.span({ name: 'conversation-setup' });
  let convId: string = conversationId;
  if (!convId) {
    const title = query.length > 80 ? query.slice(0, 80) + '…' : query;
    const { data: conv, error: convErr } = await supabase
      .from('conversations')
      .insert({ user_id: user.id, title })
      .select('id')
      .single();
    if (convErr || !conv) {
      convSetupSpan.end({ level: 'ERROR' });
      return NextResponse.json({ error: 'Failed to create conversation' }, { status: 500 });
    }
    convId = conv.id;
  }
  await supabase.from('messages').insert({
    conversation_id: convId,
    role: 'user',
    content: query,
  });
  convSetupSpan.end();

  trace.update({ metadata: { conversationId: convId } });

  // RAG pipeline
  const ragSpan = trace.span({ name: 'rag-pipeline' });

  // 1. Embed the query
  const embedSpan = ragSpan.span({ name: 'embed' });
  const { embedding } = await embed({
    model: albert.embedding(process.env.ALBERT_EMBEDDINGS_MODEL!),
    value: query.trim(),
  });
  embedSpan.end();

  // 2. Retrieve top 10 chunks above confidence threshold
  const retrieveSpan = ragSpan.span({ name: 'retrieve' });
  const { data: chunks, error } = await supabase.rpc('match_chunks', {
    query_embedding: embedding,
    match_count: 10,
    match_threshold: 0.55,
  });
  retrieveSpan.end({ output: { chunks_returned: chunks?.length ?? 0 } });
  ragSpan.end();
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
Réponds en markdown à la question de l'utilisateur en te basant UNIQUEMENT sur les sources fournies.
Cite tes sources dans ta réponse en utilisant les numéros entre crochets ([1], [2], etc.). Tu peux aussi utiliser 
citation sur les bouts de phrases importants en utilisant des liens hypertextes vers les sources.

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
      // Send conversationId as annotation so the frontend can track it
      dataStream.writeMessageAnnotation({ conversationId: convId });
      dataStream.writeMessageAnnotation({ sources });

      let firstTokenTime: Date | undefined;
      const result = streamText({
        model: albert(process.env.ALBERT_CHAT_MODEL!),
        system: systemPrompt,
        messages,
        onChunk: () => { if (!firstTokenTime) firstTokenTime = new Date(); },
        onFinish: async ({ text, usage }) => {
          // Persist assistant message
          const persistSpan = trace.span({ name: 'message-persist' });
          const { data: savedMsg } = await supabase.from('messages').insert({
            conversation_id: convId,
            role: 'assistant',
            content: text,
            sources: sources.length > 0 ? sources : null,
            langfuse_trace_id: trace.id,
            langfuse_generation_id: generation.id,
          }).select('id').single();
          persistSpan.end();

          if (savedMsg) {
            dataStream.writeMessageAnnotation({ messageId: savedMsg.id });
          }

          generation.end({
            output: text,
            completionStartTime: firstTokenTime,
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
