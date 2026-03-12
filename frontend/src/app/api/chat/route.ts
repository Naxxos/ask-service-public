import { createOpenAI } from '@ai-sdk/openai';
import { createDataStreamResponse, embed, streamText } from 'ai';
import { NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';

const albert = createOpenAI({
  baseURL: process.env.ALBERT_API_BASE_URL,
  apiKey: process.env.ALBERT_API_KEY,
});

export async function POST(req: NextRequest) {
  const { messages } = await req.json();
  const query = messages[messages.length - 1].content as string;

  // 1. Embed the query
  const { embedding } = await embed({
    model: albert.embedding(process.env.ALBERT_EMBEDDINGS_MODEL!),
    value: query.trim(),
  });

  // 2. Retrieve top 5 chunks
  const supabase = createServerSupabaseClient();
  const { data: chunks, error } = await supabase.rpc('match_chunks', {
    query_embedding: embedding,
    match_count: 10,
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

  const systemPrompt = `Tu es un assistant expert des services publics français.
Réponds à la question de l'utilisateur en te basant UNIQUEMENT sur les sources fournies.
Cite tes sources dans ta réponse en utilisant les numéros entre crochets : [1], [2], etc.
Si les sources ne permettent pas de répondre à la question, dis-le clairement.

Sources :
${sources.map((s) => `[${s.index}]${s.title ? ` ${s.title}` : ''}\n${s.chunk_text}`).join('\n\n')}`;

  // 4. Stream the answer — sources sent as message annotation before the text stream
  return createDataStreamResponse({
    execute: async (dataStream) => {
      dataStream.writeMessageAnnotation({ sources });

      const result = streamText({
        model: albert(process.env.ALBERT_CHAT_MODEL!),
        system: systemPrompt,
        messages,
      });

      result.mergeIntoDataStream(dataStream);
    },
  });
}
