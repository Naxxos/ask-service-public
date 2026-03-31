# Ask Service Public

Assistant conversationnel sur les fiches [service-public.fr](https://www.service-public.fr), alimenté par RAG. Les réponses sont ancrées dans les sources officielles avec citations inline.

![Ask Service Public](docs/screenshot.png)

**Données source** : dataset [AgentPublic/service-public](https://huggingface.co/datasets/AgentPublic/service-public) (HuggingFace) — fiches pré-découpées et pré-embeddées par le projet [Mediatech](https://github.com/etalab/mediatech) d'AgentsPublics.

## Stack

| Couche | Technologie |
|---|---|
| Frontend + API | Next.js 15 (App Router + Route Handlers) |
| Streaming | Vercel AI SDK (`useChat` + `streamText`) |
| LLM & embeddings | [Albert API](https://albert.api.etalab.gouv.fr) — souverain, compatible OpenAI |
| Base vectorielle | Supabase (Postgres + pgvector, index HNSW) |
| Auth | Supabase Auth + `@supabase/ssr` |
| Observabilité LLM | Langfuse |
| Analytics | PostHog |
| Déploiement | Vercel |
| Ingestion données | Python + pandas (`scripts/`) |

## Architecture

Monorepo sans backend séparé. Toute la logique API est dans des **Route Handlers Next.js** (`/api/*`).

```
ask-service-public/
├── frontend/          # Next.js 15 — UI + Route Handlers RAG
│   └── src/app/api/
│       ├── chat/      # pipeline RAG complet (embed → pgvector → stream)
│       ├── conversations/
│       └── messages/
├── scripts/           # Import HuggingFace → Supabase (Python)
│   └── import_chunks.py
├── supabase/
│   └── migrations/    # Schéma pgvector, RPC match_chunks
└── .env.example
```

## Démarrage rapide

### 1. Prérequis

- Node.js 22+
- Un projet [Supabase](https://supabase.com) avec l'extension `vector` activée
- Une clé [Albert API](https://albert.api.etalab.gouv.fr)

### 2. Variables d'environnement

```bash
cp .env.example .env
# Remplir les variables dans .env
```

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clé publique Supabase |
| `SUPABASE_SECRET_KEY` | Clé service role — Route Handlers uniquement |
| `ALBERT_API_BASE_URL` | `https://albert.api.etalab.gouv.fr/v1` |
| `ALBERT_API_KEY` | Clé Albert API |
| `ALBERT_CHAT_MODEL` | Ex : `meta-llama/Meta-Llama-3.1-70B-Instruct` |
| `ALBERT_EMBEDDINGS_MODEL` | `BAAI/bge-m3` |
| `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` | Traces LLM (optionnel) |
| `NEXT_PUBLIC_POSTHOG_KEY` | Analytics (optionnel) |

### 3. Migrations Supabase

```bash
npx supabase db push
```

Ou appliquer manuellement les fichiers `supabase/migrations/` via le SQL Editor Supabase.

### 4. Import des données

```bash
# Installer les dépendances Python
pip install uv
uv pip install pandas pyarrow supabase python-dotenv

# Importer les chunks depuis HuggingFace (~quelques minutes)
uv run python scripts/import_chunks.py
```

Le script télécharge le Parquet depuis HuggingFace, purge la table `chunks` et réinsère toutes les lignes avec leurs embeddings pré-calculés.

### 5. Lancer le frontend

```bash
cd frontend
npm install
npm run dev
```

App disponible sur [http://localhost:3000](http://localhost:3000).

## Flux RAG

```
Question utilisateur
  → embed (Albert API / bge-m3)
  → recherche pgvector (cosine similarity, HNSW, threshold 0.55)
  → prompt système avec sources numérotées
  → stream LLM (Albert API)
  → réponse avec citations [1][2] linkées aux sources
```

## Contribuer

Les issues et PRs sont les bienvenues. Voir `CLAUDE.md` pour les décisions d'architecture et les améliorations prioritaires.
