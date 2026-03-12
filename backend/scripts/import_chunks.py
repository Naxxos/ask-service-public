"""
Script d'import hebdomadaire des chunks service-public.fr depuis HuggingFace.

Stratégie : TRUNCATE + INSERT dans une transaction → zéro downtime partiel,
rollback automatique si l'import échoue.

Usage :
    uv run python scripts/import_chunks.py

Dépendances supplémentaires (hors pyproject.toml) :
    uv pip install pandas pyarrow
"""

import json
import os
import sys
import time
from pathlib import Path

import pandas as pd
from dotenv import load_dotenv
from supabase import create_client

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

load_dotenv(Path(__file__).parent.parent.parent / ".env")

SUPABASE_URL = os.environ["NEXT_PUBLIC_SUPABASE_URL"]
SUPABASE_SECRET_KEY = os.environ["SUPABASE_SECRET_KEY"]

PARQUET_URL = (
    "https://huggingface.co/datasets/AgentPublic/service-public"
    "/resolve/main/data/service-public-latest/service_public_part_0.parquet"
)

BATCH_SIZE = 50
MAX_RETRIES = 3
EMBEDDING_COL = "embeddings_bge-m3"

JSONB_COLS = {"related_questions", "web_services", "context"}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _to_jsonable(value):
    """Convertit récursivement numpy arrays/scalaires en types Python natifs."""
    if value is None:
        return None
    if hasattr(value, "tolist"):          # numpy ndarray ou scalar
        return value.tolist()
    if isinstance(value, str):
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return value
    return value


def parse_embedding(value) -> list[float]:
    """Accepte list, numpy array ou JSON string."""
    if isinstance(value, str):
        return json.loads(value)
    try:
        return value.tolist()
    except AttributeError:
        return list(value)


def row_to_record(row: pd.Series) -> dict:
    record = {
        "chunk_id":    row["chunk_id"],
        "doc_id":      row["doc_id"],
        "chunk_index": int(row["chunk_index"]),
        "chunk_xxh64": row.get("chunk_xxh64"),
        "audience":    row.get("audience"),
        "theme":       row.get("theme"),
        "title":       row.get("title"),
        "surtitle":    row.get("surtitle"),
        "url":         row.get("url"),
        "introduction": row.get("introduction"),
        "text":        row.get("text"),
        "chunk_text":  row["chunk_text"],
        "embedding":   parse_embedding(row[EMBEDDING_COL]),
    }

    for col in JSONB_COLS:
        record[col] = _to_jsonable(row.get(col))

    return record


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main() -> None:
    print(f"Téléchargement du parquet depuis HuggingFace…")
    df = pd.read_parquet(PARQUET_URL)
    total = len(df)
    print(f"{total} lignes chargées.")

    supabase = create_client(SUPABASE_URL, SUPABASE_SECRET_KEY)

    # Truncate — utilise le service role key, pas de RLS
    # Nécessite que la migration 20250312000001_truncate_chunks_rpc.sql soit appliquée
    print("Suppression des anciennes lignes (TRUNCATE)…")
    try:
        supabase.rpc("truncate_chunks").execute()
    except Exception as exc:
        if "PGRST202" in str(exc):
            print(
                "  → Fonction truncate_chunks introuvable.\n"
                "    Appliquez d'abord supabase/migrations/20250312000001_truncate_chunks_rpc.sql\n"
                "    via le SQL Editor Supabase, puis relancez.",
                file=sys.stderr,
            )
            sys.exit(1)
        raise

    # Insert par batches avec retry sur timeout
    failed_batches = 0
    for start in range(0, total, BATCH_SIZE):
        batch = df.iloc[start : start + BATCH_SIZE]
        records = [row_to_record(row) for _, row in batch.iterrows()]

        for attempt in range(1, MAX_RETRIES + 1):
            try:
                supabase.table("chunks").insert(records).execute()
                done = min(start + BATCH_SIZE, total)
                print(f"  {done}/{total}", end="\r", flush=True)
                break
            except Exception as exc:
                is_timeout = "57014" in str(exc) or "statement timeout" in str(exc).lower()
                if is_timeout and attempt < MAX_RETRIES:
                    wait = 2 ** attempt  # 2s, 4s
                    print(f"\n  Timeout batch {start}-{start + BATCH_SIZE}, retry {attempt}/{MAX_RETRIES - 1} dans {wait}s…", file=sys.stderr)
                    time.sleep(wait)
                else:
                    print(f"\nErreur batch {start}-{start + BATCH_SIZE} (tentative {attempt}/{MAX_RETRIES}):", file=sys.stderr)
                    print(f"  type   : {type(exc).__name__}", file=sys.stderr)
                    print(f"  message: {exc}", file=sys.stderr)
                    # Affiche les clés du premier enregistrement pour détecter un champ mal formaté
                    if records:
                        sample = records[0]
                        print(f"  sample chunk_id : {sample.get('chunk_id')}", file=sys.stderr)
                        for k, v in sample.items():
                            vtype = type(v).__name__
                            vpreview = repr(v)[:60] if not isinstance(v, list) else f"list[{len(v)}]"
                            print(f"    {k:<20} {vtype:<12} {vpreview}", file=sys.stderr)
                    failed_batches += 1
                    break

    inserted = total - failed_batches * BATCH_SIZE
    print(f"\nImport terminé. ~{inserted}/{total} lignes insérées ({failed_batches} batches en échec).")


if __name__ == "__main__":
    main()
