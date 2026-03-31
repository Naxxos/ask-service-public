-- Store generation ID on messages to pin Langfuse scores to the specific LLM call
ALTER TABLE messages ADD COLUMN IF NOT EXISTS langfuse_generation_id TEXT;

-- Support multiple score dimensions per message (e.g. user-feedback, relevance)
ALTER TABLE message_feedback ADD COLUMN IF NOT EXISTS score_name TEXT NOT NULL DEFAULT 'user-feedback';

-- Replace the old unique constraint with one that includes score_name
ALTER TABLE message_feedback DROP CONSTRAINT IF EXISTS message_feedback_message_id_user_id_key;
ALTER TABLE message_feedback ADD CONSTRAINT message_feedback_message_id_user_id_score_name_key
  UNIQUE (message_id, user_id, score_name);
