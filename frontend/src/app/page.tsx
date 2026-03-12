'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useChat } from 'ai/react';
import { usePostHog } from 'posthog-js/react';
import { createClient } from '@/lib/supabase-client';

type Source = {
  index: number;
  chunk_id: string;
  doc_id: string;
  chunk_text: string;
  title: string | null;
  url: string | null;
  audience: string | null;
  theme: string | null;
  similarity: number;
};

function renderWithCitations(text: string, sources: Source[]) {
  const parts = text.split(/(\[\d+\])/g);
  return parts.map((part, i) => {
    const match = part.match(/^\[(\d+)\]$/);
    if (!match) return part;
    const source = sources.find((s) => s.index === Number(match[1]));
    if (!source?.url) return part;
    return (
      <a
        key={i}
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        style={{ color: '#0063CB', fontWeight: 600, textDecoration: 'none' }}
      >
        {part}
      </a>
    );
  });
}

export default function Home() {
  const router = useRouter();
  const posthog = usePostHog();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const { messages, input, handleInputChange, handleSubmit, isLoading } = useChat({
    api: '/api/chat',
  });

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        setUserEmail(user.email ?? null);
        posthog.identify(user.id, { email: user.email });
      }
    });
  }, [posthog]);

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
  }

  const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
  const lastAssistantMessage = [...messages].reverse().find((m) => m.role === 'assistant');
  const sources: Source[] =
    (lastAssistantMessage?.annotations as { sources: Source[] }[] | undefined)
      ?.flatMap((a) => a.sources ?? []) ?? [];

  return (
    <main style={{ maxWidth: 800, margin: '60px auto', padding: '0 16px', fontFamily: 'sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, margin: 0 }}>Ask Service Public</h1>
        {userEmail && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 13, color: '#555' }}>{userEmail}</span>
            <button
              onClick={handleLogout}
              style={{
                fontSize: 13,
                padding: '6px 12px',
                border: '1px solid #ccc',
                borderRadius: 6,
                background: '#fff',
                cursor: 'pointer',
              }}
            >
              Déconnexion
            </button>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          posthog.capture('question_asked', { question: input });
          handleSubmit(e, { body: { posthogDistinctId: posthog.get_distinct_id() } });
        }}
        style={{ display: 'flex', gap: 8, marginBottom: 40 }}
      >
        <input
          value={input}
          onChange={handleInputChange}
          placeholder="Posez votre question..."
          disabled={isLoading}
          style={{
            flex: 1,
            padding: '10px 14px',
            fontSize: 16,
            border: '1px solid #ccc',
            borderRadius: 6,
          }}
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          style={{
            padding: '10px 20px',
            fontSize: 16,
            background: '#0063CB',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            cursor: 'pointer',
          }}
        >
          {isLoading ? '...' : 'Envoyer'}
        </button>
      </form>

      {lastUserMessage && (
        <p style={{ fontSize: 14, color: '#555', marginBottom: 16 }}>
          <strong>Question :</strong> {lastUserMessage.content as string}
        </p>
      )}

      {lastAssistantMessage && (
        <div style={{ marginBottom: 40 }}>
          <div
            style={{
              background: '#f5f8ff',
              border: '1px solid #cce0ff',
              borderRadius: 8,
              padding: 20,
              fontSize: 15,
              lineHeight: 1.7,
              whiteSpace: 'pre-wrap',
            }}
          >
            {renderWithCitations(lastAssistantMessage.content as string, sources)}
          </div>

          {sources.length > 0 && (
            <div style={{ marginTop: 24 }}>
              <h2 style={{ fontSize: 16, marginBottom: 12, color: '#333' }}>Sources</h2>
              {sources.map((s) => (
                <div
                  key={s.chunk_id}
                  style={{
                    border: '1px solid #e0e0e0',
                    borderRadius: 8,
                    padding: 16,
                    marginBottom: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <strong style={{ fontSize: 14 }}>
                      [{s.index}] {s.title ?? s.doc_id}
                    </strong>
                    <span style={{ fontSize: 12, color: '#888' }}>
                      {(s.similarity * 100).toFixed(1)}%
                    </span>
                  </div>
                  {s.url && (
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: 12, color: '#0063CB', display: 'block', marginBottom: 8 }}
                    >
                      {s.url}
                    </a>
                  )}
                  {(s.audience || s.theme) && (
                    <p style={{ fontSize: 11, color: '#aaa', marginBottom: 6 }}>
                      {[s.audience, s.theme].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <p style={{ fontSize: 13, lineHeight: 1.6, margin: 0, color: '#444', whiteSpace: 'pre-wrap' }}>
                    {s.chunk_text}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
