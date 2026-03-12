'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase-client';

type Mode = 'login' | 'register';

type OAuthProvider = 'google' | 'github' | 'linkedin_oidc';

const OAuthButtons: { provider: OAuthProvider; label: string; icon: string }[] = [
  { provider: 'google', label: 'Google', icon: GoogleIcon() },
  { provider: 'github', label: 'GitHub', icon: GitHubIcon() },
  { provider: 'linkedin_oidc', label: 'LinkedIn', icon: LinkedInIcon() },
];

function GoogleIcon() {
  return `<svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.2l6.7-6.7C35.8 2.5 30.3 0 24 0 14.7 0 6.7 5.4 2.9 13.3l7.8 6.1C12.6 13.1 17.9 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 6.9-10.1 6.9-17z"/><path fill="#FBBC05" d="M10.7 28.6A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.1.8-4.6L2.5 13.3A23.9 23.9 0 0 0 0 24c0 3.8.9 7.4 2.5 10.6l8.2-6z"/><path fill="#34A853" d="M24 48c6.2 0 11.4-2.1 15.2-5.6l-7.5-5.8c-2 1.4-4.7 2.2-7.7 2.2-6.1 0-11.3-4.1-13.2-9.7l-8.1 6.2C6.6 42.5 14.7 48 24 48z"/></svg>`;
}

function GitHubIcon() {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.44 9.8 8.2 11.38.6.11.82-.26.82-.58v-2.03c-3.34.72-4.04-1.61-4.04-1.61-.54-1.38-1.33-1.75-1.33-1.75-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.8 1.3 3.49 1 .1-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 3-.4c1.02 0 2.04.13 3 .4 2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18.77.84 1.23 1.91 1.23 3.22 0 4.61-2.81 5.63-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.21.7.82.58C20.56 21.8 24 17.3 24 12c0-6.63-5.37-12-12-12z"/></svg>`;
}

function LinkedInIcon() {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="#0A66C2"><path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM3.56 20.45h3.55V9H3.56v11.45zM22.23 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.46c.98 0 1.77-.77 1.77-1.73V1.73C24 .77 23.21 0 22.23 0z"/></svg>`;
}

const inputStyle: React.CSSProperties = {
  padding: '10px 14px',
  fontSize: 15,
  border: '1px solid #ccc',
  borderRadius: 6,
  outline: 'none',
};

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);

    const supabase = createClient();

    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setError(error.message);
        setLoading(false);
      } else {
        router.push('/');
        router.refresh();
      }
    } else {
      const { error } = await supabase.auth.signUp({ email, password });
      if (error) {
        setError(error.message);
        setLoading(false);
      } else {
        setInfo('Un email de confirmation a été envoyé. Vérifiez votre boîte mail.');
        setLoading(false);
      }
    }
  }

  async function handleOAuth(provider: OAuthProvider) {
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  }

  return (
    <main
      style={{
        maxWidth: 400,
        margin: '100px auto',
        padding: '0 16px',
        fontFamily: 'sans-serif',
      }}
    >
      <h1 style={{ fontSize: 22, marginBottom: 28, textAlign: 'center' }}>Ask Service Public</h1>

      {/* Mode tabs */}
      <div
        style={{
          display: 'flex',
          border: '1px solid #ddd',
          borderRadius: 8,
          overflow: 'hidden',
          marginBottom: 24,
        }}
      >
        {(['login', 'register'] as Mode[]).map((m) => (
          <button
            key={m}
            onClick={() => { setMode(m); setError(null); setInfo(null); }}
            style={{
              flex: 1,
              padding: '10px 0',
              fontSize: 14,
              fontWeight: mode === m ? 600 : 400,
              background: mode === m ? '#0063CB' : '#fff',
              color: mode === m ? '#fff' : '#333',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            {m === 'login' ? 'Se connecter' : 'Créer un compte'}
          </button>
        ))}
      </div>

      {/* OAuth buttons */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
        {OAuthButtons.map(({ provider, label, icon }) => (
          <button
            key={provider}
            onClick={() => handleOAuth(provider)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              padding: '10px 14px',
              fontSize: 14,
              border: '1px solid #ddd',
              borderRadius: 6,
              background: '#fff',
              cursor: 'pointer',
            }}
          >
            <span dangerouslySetInnerHTML={{ __html: icon }} style={{ display: 'flex' }} />
            Continuer avec {label}
          </button>
        ))}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          margin: '20px 0',
          color: '#aaa',
          fontSize: 13,
        }}
      >
        <div style={{ flex: 1, height: 1, background: '#e0e0e0' }} />
        ou
        <div style={{ flex: 1, height: 1, background: '#e0e0e0' }} />
      </div>

      {/* Email/password form */}
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          style={inputStyle}
        />
        <input
          type="password"
          placeholder="Mot de passe"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          style={inputStyle}
        />
        {error && <p style={{ fontSize: 13, color: '#c0392b', margin: 0 }}>{error}</p>}
        {info && <p style={{ fontSize: 13, color: '#27ae60', margin: 0 }}>{info}</p>}
        <button
          type="submit"
          disabled={loading}
          style={{
            padding: '10px 20px',
            fontSize: 15,
            background: '#0063CB',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            cursor: 'pointer',
            marginTop: 4,
          }}
        >
          {loading
            ? '...'
            : mode === 'login'
              ? 'Se connecter'
              : 'Créer un compte'}
        </button>
      </form>
    </main>
  );
}
