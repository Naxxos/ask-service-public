-- Fonction RPC pour la recherche par similarité cosinus via pgvector
create or replace function match_chunks(
  query_embedding vector(1024),
  match_count     int default 5
)
returns table (
  chunk_id   text,
  doc_id     text,
  chunk_text text,
  title      text,
  url        text,
  audience   text,
  theme      text,
  similarity float
)
language sql stable
as $$
  select
    chunk_id,
    doc_id,
    chunk_text,
    title,
    url,
    audience,
    theme,
    1 - (embedding <=> query_embedding) as similarity
  from chunks
  order by embedding <=> query_embedding
  limit match_count;
$$;
