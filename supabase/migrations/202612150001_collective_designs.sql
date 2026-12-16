-- GABAYET Objects: initial shared archive schema.
-- Run once on a dedicated Supabase development project, not a production database.
begin;

create table public.collective_designs (
    id uuid primary key default gen_random_uuid(),
    object_number bigint generated always as identity unique,
    composition jsonb not null,
    schema_version smallint not null default 1 check (schema_version = 1),
    remix_of uuid references public.collective_designs(id) on delete set null,
    status text not null default 'pending' check (status in ('pending', 'published', 'hidden')),
    publication_basis text check (publication_basis in ('founder', 'order')),
    consent_at timestamptz,
    created_at timestamptz not null default now(),
    published_at timestamptz,
    constraint composition_shape check (
        jsonb_typeof(composition) = 'object'
        and coalesce(composition->>'version', '') = '1'
        and coalesce(composition->>'product', '') in ('shirt', 'hoodie', 'pants', 'mug', 'tote')
        and coalesce(composition->>'side', '') in ('front', 'back')
        and octet_length(composition::text) <= 262144
    ),
    constraint published_requires_consent check (
        status <> 'published' or (
            consent_at is not null and published_at is not null and publication_basis is not null
        )
    )
);

create index collective_designs_published_idx
    on public.collective_designs (published_at desc, object_number desc)
    where status = 'published';

alter table public.collective_designs enable row level security;

-- Visitors can read published compositions, but cannot create, edit or delete
-- archive entries. Do not grant write access to anonymous clients.
revoke all on public.collective_designs from public, anon, authenticated;
revoke all on sequence public.collective_designs_object_number_seq from public, anon, authenticated;
grant select on public.collective_designs to anon, authenticated;
grant select, insert, update, delete on public.collective_designs to service_role;
grant usage, select on sequence public.collective_designs_object_number_seq to service_role;

create policy "Published compositions are readable"
    on public.collective_designs for select
    to anon, authenticated
    using (status = 'published');

commit;
