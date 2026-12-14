-- Add HNSW vector index on document_chunks.embedding for fast cosine similarity search (<=>)
-- Matches the <=> operator used in apps/api/src/services/rag/rag.service.ts
CREATE INDEX IF NOT EXISTS "idx_document_chunks_embedding_hnsw"
  ON "document_chunks"
  USING hnsw ("embedding" vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
