'use client';

import { useState } from 'react';

type Chunk = {
  chunk_id: string;
  doc_id: string;
  chunk_text: string;
  title: string | null;
  url: string | null;
  audience: string | null;
  theme: string | null;
  similarity: number;
};

export default function Home() {
  const [query, setQuery] = useState('');
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setError(null);
    setChunks([]);

    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Erreur serveur');
      setChunks(data.chunks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ maxWidth: 720, margin: '60px auto', padding: '0 16px', fontFamily: 'sans-serif' }}>
      <h1 style={{ fontSize: 24, marginBottom: 24 }}>Ask Service Public — test retrieval</h1>

      <form onSubmit={handleSearch} style={{ display: 'flex', gap: 8, marginBottom: 32 }}>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Posez votre question..."
          disabled={loading}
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
          disabled={loading || !query.trim()}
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
          {loading ? '...' : 'Rechercher'}
        </button>
      </form>

      {error && (
        <p style={{ color: 'red', marginBottom: 16 }}>{error}</p>
      )}

      {chunks.map((chunk, i) => (
        <div
          key={chunk.chunk_id}
          style={{
            border: '1px solid #e0e0e0',
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <strong style={{ fontSize: 15 }}>#{i + 1} — {chunk.title ?? chunk.doc_id}</strong>
            <span style={{ fontSize: 13, color: '#666' }}>
              similarité : {(chunk.similarity * 100).toFixed(1)}%
            </span>
          </div>
          {chunk.url && (
            <a
              href={chunk.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 13, color: '#0063CB', display: 'block', marginBottom: 8 }}
            >
              {chunk.url}
            </a>
          )}
          {(chunk.audience || chunk.theme) && (
            <p style={{ fontSize: 12, color: '#888', marginBottom: 8 }}>
              {[chunk.audience, chunk.theme].filter(Boolean).join(' · ')}
            </p>
          )}
          <p style={{ fontSize: 14, lineHeight: 1.6, margin: 0, whiteSpace: 'pre-wrap' }}>
            {chunk.chunk_text}
          </p>
        </div>
      ))}
    </main>
  );
}
