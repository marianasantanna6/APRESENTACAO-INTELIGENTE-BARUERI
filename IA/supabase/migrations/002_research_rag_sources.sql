-- Execute depois de 001_research_memories.sql no Supabase SQL Editor.
-- Registros anteriores mantêm sources=[] porque o esquema antigo não guardava
-- URLs por trecho; o RAG os ignora até que uma coleta nova preserve essas fontes.
ALTER TABLE public.research_memories
    ADD COLUMN IF NOT EXISTS sources jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION public.search_research_memories(
    query_embedding extensions.vector(1536),
    embedding_model_filter text,
    match_count integer DEFAULT 5,
    source_filter text DEFAULT NULL,
    intent_filter text DEFAULT NULL,
    minimum_similarity double precision DEFAULT 0.25
)
RETURNS TABLE (
    id uuid,
    query text,
    canonical_title text,
    content text,
    source text,
    source_url text,
    keywords text[],
    intent text,
    collected_at timestamptz,
    similarity double precision,
    sources jsonb
)
LANGUAGE sql STABLE
SET search_path = public, extensions
AS $$
    SELECT memory.id,
           memory.query,
           memory.canonical_title,
           memory.content,
           memory.source,
           memory.source_url,
           memory.keywords,
           memory.intent,
           memory.collected_at,
           1 - (memory.embedding <=> query_embedding) AS similarity,
           memory.sources
    FROM public.research_memories AS memory
    WHERE memory.embedding IS NOT NULL
      AND memory.embedding_model = embedding_model_filter
      AND jsonb_typeof(memory.sources) = 'array'
      AND jsonb_array_length(memory.sources) > 0
      AND (source_filter IS NULL OR memory.source = source_filter)
      AND (intent_filter IS NULL OR memory.intent = intent_filter)
      AND 1 - (memory.embedding <=> query_embedding) >= minimum_similarity
    ORDER BY memory.embedding <=> query_embedding ASC, memory.collected_at DESC
    LIMIT LEAST(GREATEST(match_count, 1), 50);
$$;
