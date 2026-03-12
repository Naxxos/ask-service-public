-- Extension pgvector (à activer une seule fois par projet Supabase)
create extension if not exists vector;

-- Table principale des chunks service-public.fr
create table if not exists chunks (
    chunk_id        text primary key,
    doc_id          text        not null,
    chunk_index     integer     not null,
    chunk_xxh64     text,
    audience        text,
    theme           text,
    title           text,
    surtitle        text,
    url             text,
    introduction    text,
    text            text,
    chunk_text      text        not null,
    related_questions jsonb,
    web_services    jsonb,
    context         jsonb,
    embedding       vector(1024) not null,
    imported_at     timestamptz  default now()
);

-- Index HNSW pour la recherche par similarité cosinus
-- (plus rapide qu'IVFFlat, pas besoin de VACUUM ANALYZE après insertion)
create index if not exists chunks_embedding_hnsw_idx
    on chunks using hnsw (embedding vector_cosine_ops)
    with (m = 16, ef_construction = 64);

-- Index secondaire pour filtrer par audience/theme côté RAG
create index if not exists chunks_audience_idx on chunks (audience);
create index if not exists chunks_theme_idx    on chunks (theme);

-- Activer RLS (Row Level Security) — lecture publique car données ouvertes
alter table chunks enable row level security;

create policy "chunks_select_public"
    on chunks for select
    using (true);
