import { createOpenAI } from '@ai-sdk/openai';
import { createDataStreamResponse, embed, streamText } from 'ai';
import { after, NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { langfuseSpanProcessor } from '@/lib/langfuse';
import { startObservation, propagateAttributes } from '@langfuse/tracing';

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

  after(async () => {
    await langfuseSpanProcessor.forceFlush();
  });

  return propagateAttributes(
    {
      traceName: 'chat',
      userId: user.id,
      metadata: {
        ...(user.email ? { email: user.email } : {}),
        ...(posthogDistinctId ? { posthogDistinctId } : {}),
      },
    },
    async () => {
      const chatSpan = startObservation('chat', { input: { query } });

      // Resolve or create conversation
      const convSetupSpan = chatSpan.startObservation('conversation-setup');
      let convId: string = conversationId;
      if (!convId) {
        const title = query.length > 80 ? query.slice(0, 80) + '…' : query;
        const { data: conv, error: convErr } = await supabase
          .from('conversations')
          .insert({ user_id: user.id, title })
          .select('id')
          .single();
        if (convErr || !conv) {
          convSetupSpan.end();
          chatSpan.end();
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

      chatSpan.update({ metadata: { conversationId: convId } });

      // RAG pipeline
      const ragSpan = chatSpan.startObservation('rag-pipeline');

      // 1. Embed the query
      const embedSpan = ragSpan.startObservation('embed');
      const { embedding } = await embed({
        model: albert.embedding(process.env.ALBERT_EMBEDDINGS_MODEL!),
        value: query.trim(),
      });
      embedSpan.end();

      // 2. Retrieve top 10 chunks above confidence threshold
      const retrieveSpan = ragSpan.startObservation('retrieve');
      const { data: chunks, error } = await supabase.rpc('match_chunks', {
        query_embedding: embedding,
        match_count: 10,
        match_threshold: 0.55,
      });
      retrieveSpan.update({ output: { chunks_returned: chunks?.length ?? 0 } });
      retrieveSpan.end();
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

      chatSpan.update({ metadata: { sourceCount: sources.length } });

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

      // 4. Stream the answer
      const generation = chatSpan.startObservation('answer', {
        model: process.env.ALBERT_CHAT_MODEL,
        input: [{ role: 'system', content: systemPrompt }, ...messages],
      }, { asType: 'generation' });

      const traceId = chatSpan.traceId;
      const generationId = generation.id;

      return createDataStreamResponse({
        execute: async (dataStream) => {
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
              const persistSpan = chatSpan.startObservation('message-persist');
              const { data: savedMsg } = await supabase.from('messages').insert({
                conversation_id: convId,
                role: 'assistant',
                content: text,
                sources: sources.length > 0 ? sources : null,
                langfuse_trace_id: traceId,
                langfuse_generation_id: generationId,
              }).select('id').single();
              persistSpan.end();

              if (savedMsg) {
                dataStream.writeMessageAnnotation({ messageId: savedMsg.id });
              }

              generation.update({
                output: text,
                completionStartTime: firstTokenTime,
                usageDetails: {
                  input: usage.promptTokens,
                  output: usage.completionTokens,
                  total: usage.totalTokens,
                },
              });
              generation.end();
              chatSpan.update({ output: text });
              chatSpan.end();
            },
          });

          result.mergeIntoDataStream(dataStream);
        },
      });
    },
  );
}
