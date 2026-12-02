-- Execute uma vez em Supabase > SQL Editor > New query > Run.
create extension if not exists vector with schema extensions;

create table if not exists public.research_memories (
    id uuid primary key default gen_random_uuid(),
    query text not null,
    canonical_title text not null,
    content text not null,
    source text not null default 'wikipedia',
    source_url text,
    keywords text[] not null default '{}',
    intent text not null default 'desconhecido',
    embedding_input text not null,
    content_hash text not null,
    embedding extensions.vector(1536),
    embedding_model text,
    embedding_status text not null default 'pending' check (embedding_status in ('pending', 'ready', 'failed')),
    collected_at timestamptz not null default now()
);

create index if not exists research_memories_collected_at_idx on public.research_memories (collected_at desc);
create index if not exists research_memories_embedding_hnsw_idx
    on public.research_memories using hnsw (embedding extensions.vector_cosine_ops);

create or replace function public.match_research_memories(
    query_embedding extensions.vector(1536), match_count integer default 5
)
returns table (id uuid, query text, canonical_title text, content text, source text, collected_at timestamptz, similarity double precision)
language sql stable set search_path = public, extensions
as $$
    select id, query, canonical_title, content, source, collected_at,
           1 - (embedding <=> query_embedding) as similarity
    from public.research_memories
    where embedding is not null
    order by embedding <=> query_embedding, collected_at desc
    limit least(greatest(match_count, 1), 50);
$$;

-- Verificação visual:
-- select query, canonical_title, embedding_status, collected_at from public.research_memories order by collected_at desc limit 20;
