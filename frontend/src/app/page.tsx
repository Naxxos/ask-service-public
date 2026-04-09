'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useChat, type Message } from 'ai/react';
import { usePostHog } from 'posthog-js/react';
import { createClient } from '@/lib/supabase-client';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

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

type Conversation = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

function preprocessCitations(text: string, sources: Source[]): string {
  return text.replace(/\[(\d+)\]/g, (match, num) => {
    const source = sources.find((s) => s.index === Number(num));
    if (!source?.url) return match;
    return `[${match}](${source.url})`;
  });
}

function getSourceBadgeStyle(similarity: number): React.CSSProperties {
  if (similarity >= 0.85) return { color: '#1a7f37', background: '#d4f0dc', borderRadius: 4, padding: '1px 6px', fontSize: 12, fontWeight: 600 };
  if (similarity >= 0.70) return { color: '#7d4e00', background: '#fff3cd', borderRadius: 4, padding: '1px 6px', fontSize: 12, fontWeight: 600 };
  return { color: '#a8000b', background: '#f8d7da', borderRadius: 4, padding: '1px 6px', fontSize: 12, fontWeight: 600 };
}

function getSourcesForMessage(msg: Message): Source[] {
  const annotations = msg.annotations as Record<string, unknown>[] | undefined;
  return annotations?.flatMap((a) => (a.sources as Source[]) ?? []) ?? [];
}

function getConversationIdFromMessage(msg: Message): string | undefined {
  const annotations = msg.annotations as Record<string, unknown>[] | undefined;
  const match = annotations?.find((a) => 'conversationId' in a);
  return match?.conversationId as string | undefined;
}

function getMessageIdFromMessage(msg: Message): string | undefined {
  const annotations = msg.annotations as Record<string, unknown>[] | undefined;
  const match = annotations?.find((a) => 'messageId' in a);
  return match?.messageId as string | undefined;
}

export default function Home() {
  const router = useRouter();
  const posthog = usePostHog();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  // feedbackMap key: `${messageId}:${scoreName}`
  const [feedbackMap, setFeedbackMap] = useState<Record<string, 1 | -1>>({});

  const inputRef = useRef<HTMLInputElement>(null);

  const { messages, input, handleInputChange, handleSubmit, isLoading, setMessages, setInput } = useChat({
    api: '/api/chat',
    body: { conversationId: activeConversationId },
    onFinish: (message) => {
      const convId = getConversationIdFromMessage(message);
      if (convId && convId !== activeConversationId) {
        setActiveConversationId(convId);
        loadConversations();
      } else {
        loadConversations();
      }
    },
  });

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Load user session
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        setUserEmail(user.email ?? null);
        posthog.identify(user.id, { email: user.email });
      }
    });
  }, [posthog]);

  // Load conversations list
  const loadConversations = useCallback(async () => {
    const res = await fetch('/api/conversations');
    if (res.ok) {
      setConversations(await res.json());
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Load messages when selecting a conversation
  async function selectConversation(id: string) {
    if (id === activeConversationId) return;
    setActiveConversationId(id);
    const res = await fetch(`/api/conversations/${id}`);
    if (res.ok) {
      const data = await res.json();
      const restored: Message[] = data.messages.map(
        (m: { id: string; role: string; content: string; sources: Source[] | null }) => ({
          id: m.id,
          role: m.role as 'user' | 'assistant',
          content: m.content,
          ...(m.sources ? { annotations: [{ sources: m.sources }] } : {}),
        }),
      );
      setMessages(restored);
    }
  }

  function newConversation() {
    setActiveConversationId(null);
    setMessages([]);
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  async function deleteConversation(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
    if (activeConversationId === id) {
      newConversation();
    }
    loadConversations();
  }

  async function sendFeedback(dbMessageId: string, score: 1 | -1, scoreName: 'user-feedback' | 'relevance' = 'user-feedback') {
    const key = `${dbMessageId}:${scoreName}`;
    setFeedbackMap((prev) => ({ ...prev, [key]: score }));
    await fetch(`/api/messages/${dbMessageId}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ score, scoreName }),
    });
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
  }

  return (
    <div style={{ display: 'flex', height: '100vh', fontFamily: 'sans-serif' }}>
      {/* Sidebar */}
      <aside
        style={{
          width: sidebarOpen ? 280 : 0,
          overflow: 'hidden',
          borderRight: sidebarOpen ? '1px solid #e0e0e0' : 'none',
          background: '#f8f9fa',
          display: 'flex',
          flexDirection: 'column',
          transition: 'width 0.2s ease',
          flexShrink: 0,
        }}
      >
        <div style={{ padding: 16, borderBottom: '1px solid #e0e0e0' }}>
          <button
            onClick={newConversation}
            style={{
              width: '100%',
              padding: '10px 14px',
              fontSize: 14,
              background: '#0063CB',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              cursor: 'pointer',
            }}
          >
            + Nouvelle conversation
          </button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 8 }}>
          {conversations.map((conv) => (
            <div
              key={conv.id}
              onClick={() => selectConversation(conv.id)}
              style={{
                padding: '10px 12px',
                borderRadius: 6,
                cursor: 'pointer',
                background: activeConversationId === conv.id ? '#dbe8ff' : 'transparent',
                marginBottom: 2,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span
                style={{
                  fontSize: 13,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  flex: 1,
                  color: '#333',
                }}
              >
                {conv.title}
              </span>
              <button
                onClick={(e) => deleteConversation(conv.id, e)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#999',
                  fontSize: 16,
                  padding: '0 4px',
                  flexShrink: 0,
                }}
                title="Supprimer"
              >
                ×
              </button>
            </div>
          ))}
          {conversations.length === 0 && (
            <p style={{ fontSize: 13, color: '#999', textAlign: 'center', marginTop: 24 }}>
              Aucune conversation
            </p>
          )}
        </div>
      </aside>

      {/* Main content */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Header */}
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '12px 20px',
            borderBottom: '1px solid #e0e0e0',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              style={{
                background: 'none',
                border: '1px solid #ccc',
                borderRadius: 6,
                padding: '6px 10px',
                cursor: 'pointer',
                fontSize: 14,
              }}
            >
              ☰
            </button>
            <h1 style={{ fontSize: 20, margin: 0 }}>Ask Service Public</h1>
          </div>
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
        </header>

        {/* Messages area */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px 20px' }}>
          <div style={{ maxWidth: 800, margin: '0 auto' }}>
            {messages.length === 0 && (
              <div style={{ textAlign: 'center', marginTop: 80 }}>
                <p style={{ fontSize: 18, marginBottom: 8, color: '#999' }}>Posez votre question sur le service public</p>
                <p style={{ fontSize: 14, color: '#bbb', marginBottom: 40 }}>Les réponses sont basées sur les fiches service-public.fr</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, maxWidth: 600, margin: '0 auto' }}>
                  {[
                    'Comment obtenir une carte d\'identité ?',
                    'Quelles démarches pour créer une auto-entreprise ?',
                    'Quels sont mes droits en cas de licenciement ?',
                    'Comment contester une amende ?',
                  ].map((question) => (
                    <button
                      key={question}
                      onClick={() => {
                        setInput(question);
                        inputRef.current?.focus();
                      }}
                      style={{
                        padding: '12px 16px',
                        fontSize: 14,
                        border: '1px solid #cce0ff',
                        borderRadius: 12,
                        background: '#f5f8ff',
                        color: '#0063CB',
                        cursor: 'pointer',
                        textAlign: 'left',
                        lineHeight: 1.4,
                      }}
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => {
              const msgSources = msg.role === 'assistant' ? getSourcesForMessage(msg) : [];
              const dbMessageId = getMessageIdFromMessage(msg) ?? msg.id;
              return (
                <div key={msg.id} style={{ marginBottom: 24 }}>
                  {msg.role === 'user' ? (
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <div
                        style={{
                          background: '#0063CB',
                          color: '#fff',
                          padding: '10px 16px',
                          borderRadius: '16px 16px 4px 16px',
                          maxWidth: '70%',
                          fontSize: 15,
                          lineHeight: 1.5,
                        }}
                      >
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div
                        style={{
                          background: '#f5f8ff',
                          border: '1px solid #cce0ff',
                          borderRadius: '16px 16px 16px 4px',
                          padding: 20,
                          fontSize: 15,
                          lineHeight: 1.7,
                          maxWidth: '85%',
                        }}
                        className="markdown-body"
                      >
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {preprocessCitations(msg.content, msgSources)}
                        </ReactMarkdown>
                      </div>
                      {msgSources.length > 0 && (
                        <details style={{ marginTop: 8, maxWidth: '85%' }}>
                          <summary style={{ fontSize: 13, color: '#666', cursor: 'pointer' }}>
                            {msgSources.length} source{msgSources.length > 1 ? 's' : ''}
                          </summary>
                          <div style={{ marginTop: 8 }}>
                            {msgSources.map((s) => (
                              <div
                                key={s.chunk_id}
                                style={{
                                  border: '1px solid #e0e0e0',
                                  borderRadius: 8,
                                  padding: 12,
                                  marginBottom: 8,
                                  fontSize: 13,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                                  <strong>
                                    [{s.index}] {s.title ?? s.doc_id}
                                  </strong>
                                  <span style={getSourceBadgeStyle(s.similarity)}>
                                    {(s.similarity * 100).toFixed(1)}%
                                  </span>
                                </div>
                                {s.url && (
                                  <a
                                    href={s.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ fontSize: 12, color: '#0063CB', display: 'block', marginBottom: 4 }}
                                  >
                                    {s.url}
                                  </a>
                                )}
                                {(s.audience || s.theme) && (
                                  <p style={{ fontSize: 11, color: '#aaa', margin: '0 0 4px' }}>
                                    {[s.audience, s.theme].filter(Boolean).join(' · ')}
                                  </p>
                                )}
                                <p
                                  style={{
                                    fontSize: 12,
                                    lineHeight: 1.5,
                                    margin: 0,
                                    color: '#555',
                                    whiteSpace: 'pre-wrap',
                                  }}
                                >
                                  {s.chunk_text.length > 300 ? s.chunk_text.slice(0, 300) + '…' : s.chunk_text}
                                </p>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }}>
                        {(
                          [
                            { scoreName: 'user-feedback' as const, label: 'Réponse utile ?' },
                            ...(msgSources.length > 0
                              ? [{ scoreName: 'relevance' as const, label: 'Sources pertinentes ?' }]
                              : []),
                          ]
                        ).map(({ scoreName, label }) => (
                          <div key={scoreName} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 12, color: '#888' }}>{label}</span>
                            {([1, -1] as const).map((score) => {
                              const key = `${dbMessageId}:${scoreName}`;
                              const isSelected = feedbackMap[key] === score;
                              return (
                                <button
                                  key={score}
                                  onClick={() => sendFeedback(dbMessageId, score, scoreName)}
                                  title={score === 1 ? 'Oui' : 'Non'}
                                  style={{
                                    background: isSelected ? (score === 1 ? '#d4edda' : '#f8d7da') : 'none',
                                    border: `1px solid ${isSelected ? (score === 1 ? '#28a745' : '#dc3545') : '#ddd'}`,
                                    borderRadius: 6,
                                    padding: '2px 8px',
                                    cursor: 'pointer',
                                    fontSize: 14,
                                    opacity: feedbackMap[key] !== undefined && !isSelected ? 0.4 : 1,
                                  }}
                                >
                                  {score === 1 ? '👍' : '👎'}
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {isLoading && messages[messages.length - 1]?.role === 'user' && (
              <div style={{ display: 'flex', gap: 6, padding: '12px 0' }}>
                <span className="typing-dot" style={{ animationDelay: '0s' }} />
                <span className="typing-dot" style={{ animationDelay: '0.2s' }} />
                <span className="typing-dot" style={{ animationDelay: '0.4s' }} />
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input area */}
        <div style={{ borderTop: '1px solid #e0e0e0', padding: '16px 20px', flexShrink: 0 }}>
          <form
            onSubmit={(e) => {
              posthog.capture('question_asked', {
                question: input,
                conversationId: activeConversationId,
              });
              handleSubmit(e);
            }}
            style={{ display: 'flex', gap: 8, maxWidth: 800, margin: '0 auto' }}
          >
            <input
              ref={inputRef}
              value={input}
              onChange={handleInputChange}
              placeholder="Posez votre question..."
              disabled={isLoading}
              style={{
                flex: 1,
                padding: '12px 16px',
                fontSize: 15,
                border: '1px solid #ccc',
                borderRadius: 8,
                outline: 'none',
              }}
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              style={{
                padding: '12px 24px',
                fontSize: 15,
                background: '#0063CB',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                cursor: 'pointer',
                opacity: isLoading || !input.trim() ? 0.6 : 1,
              }}
            >
              Envoyer
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
