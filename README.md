# Ask Service Public

Interface web permettant aux utilisateurs authentifiés de poser des questions sur le service public et d'obtenir des réponses générées par IA à partir de sources vérifiées.

## Stack

| Couche | Technologie |
|---|---|
| Frontend | Next.js 15 + Vercel AI SDK |
| Backend | FastAPI (Python 3.12) |
| IA | Albert API (compatible OpenAI) |
| Base de données | Supabase (Postgres + pgvector) |
| Auth | Supabase Auth |
| Observabilité LLM | Langfuse |
| Analytics | PostHog |
| Déploiement | Vercel |

## Démarrage rapide

### Prérequis

- Node.js 22+
- Python 3.12+
- [uv](https://docs.astral.sh/uv/) (`pip install uv`)
- Docker & Docker Compose (pour le dev local)

### Configuration

```bash
cp .env.example .env
# Remplir les variables dans .env
```

### Dev local avec Docker

```bash
docker compose up
```

- Frontend : http://localhost:3000
- Backend API : http://localhost:8000
- Docs API : http://localhost:8000/docs

### Dev local sans Docker

**Backend**
```bash
cd backend
uv venv && source .venv/bin/activate
uv pip install -e ".[dev]"
uvicorn app.main:app --reload
```

**Frontend**
```bash
cd frontend
npm install
npm run dev
```

### Supabase local (optionnel)

```bash
npx supabase start
```

## Structure

```
ask-service-public/
├── frontend/     # Next.js app (Vercel AI SDK, Supabase SSR, PostHog)
├── backend/      # FastAPI app (RAG pipeline, Albert API, Langfuse)
├── docker-compose.yml
└── .env.example
```
