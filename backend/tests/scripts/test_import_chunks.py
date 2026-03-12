"""
Tests unitaires pour scripts/import_chunks.py.

Couvrent les fonctions pures parse_embedding et row_to_record,
sans appel réseau ni base de données.
"""

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

# Ajoute backend/ au path pour importer le script directement
sys.path.insert(0, str(Path(__file__).parent.parent.parent))

from scripts.import_chunks import EMBEDDING_COL, parse_embedding, row_to_record

EMBEDDING_DIM = 1024


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture
def sample_embedding() -> list[float]:
    return [0.1] * EMBEDDING_DIM


@pytest.fixture
def minimal_row(sample_embedding) -> pd.Series:
    """Ligne minimale valide (seuls les champs obligatoires)."""
    return pd.Series(
        {
            "chunk_id": "chunk_001",
            "doc_id": "doc_042",
            "chunk_index": 1,
            "chunk_text": "Pour obtenir une carte d'identité, rendez-vous en mairie.",
            EMBEDDING_COL: sample_embedding,
        }
    )


@pytest.fixture
def full_row(sample_embedding) -> pd.Series:
    """Ligne complète avec tous les champs du dataset."""
    return pd.Series(
        {
            "chunk_id": "chunk_002",
            "doc_id": "doc_043",
            "chunk_index": 3,
            "chunk_xxh64": "abc123def456789a",
            "audience": "Particuliers",
            "theme": "Papiers - Citoyenneté",
            "title": "Carte nationale d'identité",
            "surtitle": "Fiche pratique",
            "url": "https://www.service-public.fr/particuliers/vosdroits/F1....",
            "introduction": "La carte nationale d'identité est un document officiel.",
            "text": "Texte complet de la fiche.",
            "chunk_text": "Pour obtenir une CNI, déposez votre dossier en mairie.",
            "related_questions": json.dumps(["Combien coûte une CNI ?", "Délai d'obtention ?"]),
            "web_services": json.dumps([{"name": "Pré-demande CNI", "url": "https://..."}]),
            "context": ["Justice", "Citoyenneté"],
            EMBEDDING_COL: sample_embedding,
        }
    )


# ---------------------------------------------------------------------------
# parse_embedding
# ---------------------------------------------------------------------------


class TestParseEmbedding:
    def test_accepts_python_list(self, sample_embedding):
        result = parse_embedding(sample_embedding)
        assert isinstance(result, list)
        assert len(result) == EMBEDDING_DIM

    def test_accepts_numpy_array(self, sample_embedding):
        arr = np.array(sample_embedding, dtype=np.float32)
        result = parse_embedding(arr)
        assert isinstance(result, list)
        assert len(result) == EMBEDDING_DIM
        assert isinstance(result[0], float)

    def test_accepts_json_string(self, sample_embedding):
        json_str = json.dumps(sample_embedding)
        result = parse_embedding(json_str)
        assert isinstance(result, list)
        assert len(result) == EMBEDDING_DIM
        assert result[0] == pytest.approx(0.1)

    def test_preserves_values(self):
        values = [0.1, -0.5, 0.9876543]
        result = parse_embedding(values)
        assert result == pytest.approx(values)

    def test_json_string_preserves_values(self):
        values = [0.1, -0.5, 0.9876543]
        result = parse_embedding(json.dumps(values))
        assert result == pytest.approx(values)


# ---------------------------------------------------------------------------
# row_to_record — structure
# ---------------------------------------------------------------------------


class TestRowToRecordStructure:
    REQUIRED_KEYS = {
        "chunk_id", "doc_id", "chunk_index", "chunk_text", "embedding",
        "chunk_xxh64", "audience", "theme", "title", "surtitle",
        "url", "introduction", "text",
        "related_questions", "web_services", "context",
    }

    def test_contains_all_keys(self, full_row):
        record = row_to_record(full_row)
        assert self.REQUIRED_KEYS.issubset(record.keys())

    def test_minimal_row_fills_optional_with_none(self, minimal_row):
        record = row_to_record(minimal_row)
        for key in ("audience", "theme", "title", "url", "chunk_xxh64"):
            assert record[key] is None

    def test_chunk_index_is_int(self, full_row):
        full_row["chunk_index"] = "3"  # parfois lu comme string depuis parquet
        record = row_to_record(full_row)
        assert isinstance(record["chunk_index"], int)
        assert record["chunk_index"] == 3

    def test_embedding_has_correct_dimension(self, full_row):
        record = row_to_record(full_row)
        assert len(record["embedding"]) == EMBEDDING_DIM

    def test_required_text_fields_preserved(self, full_row):
        record = row_to_record(full_row)
        assert record["chunk_id"] == "chunk_002"
        assert record["doc_id"] == "doc_043"
        assert "CNI" in record["chunk_text"]


# ---------------------------------------------------------------------------
# row_to_record — colonnes JSONB
# ---------------------------------------------------------------------------


class TestRowToRecordJsonb:
    def test_json_string_is_parsed_to_dict_or_list(self, full_row):
        record = row_to_record(full_row)
        assert isinstance(record["related_questions"], list)
        assert isinstance(record["web_services"], list)

    def test_none_jsonb_stays_none(self, minimal_row):
        record = row_to_record(minimal_row)
        assert record["related_questions"] is None
        assert record["web_services"] is None
        assert record["context"] is None

    def test_already_parsed_list_unchanged(self, full_row):
        full_row["context"] = ["Justice", "Citoyenneté"]
        record = row_to_record(full_row)
        assert record["context"] == ["Justice", "Citoyenneté"]

    def test_invalid_json_string_kept_as_string(self, full_row):
        full_row["related_questions"] = "pas du json valide {"
        record = row_to_record(full_row)
        assert record["related_questions"] == "pas du json valide {"
