-- GABAYET Objects: persistent Collective Archive garment previews.
-- Create the private bucket in the Supabase Storage dashboard first, then
-- run this migration only on the gabayet-objects-dev Supabase project.
begin;

do $$
declare
    bucket_public boolean;
    bucket_limit bigint;
    bucket_types text[];
begin
    select public, file_size_limit, allowed_mime_types
    into bucket_public, bucket_limit, bucket_types
    from storage.buckets
    where id = 'collective-archive-previews';

    if not found then
        raise exception 'Create the private collective-archive-previews bucket in Storage first.';
    end if;
    if bucket_public is distinct from false
        or bucket_limit is distinct from 15728640
        or bucket_types is distinct from array['image/png']::text[] then
        raise exception 'collective-archive-previews must be private, PNG-only, and limited to 15 MB.';
    end if;
end $$;

alter table public.collective_designs
    add column if not exists preview_version smallint not null default 1,
    add column if not exists preview_status text not null default 'pending',
    add column if not exists preview_attempts smallint not null default 0,
    add column if not exists front_preview_path text,
    add column if not exists back_preview_path text,
    add column if not exists preview_generated_at timestamptz;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.collective_designs'::regclass
          and conname = 'collective_designs_preview_status_check'
    ) then
        alter table public.collective_designs
            add constraint collective_designs_preview_status_check
            check (preview_status in ('pending', 'processing', 'ready', 'failed'));
    end if;

    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.collective_designs'::regclass
          and conname = 'collective_designs_preview_attempts_check'
    ) then
        alter table public.collective_designs
            add constraint collective_designs_preview_attempts_check
            check (preview_attempts between 0 and 3);
    end if;

    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.collective_designs'::regclass
          and conname = 'collective_designs_preview_paths_check'
    ) then
        alter table public.collective_designs
            add constraint collective_designs_preview_paths_check
            check (
                (front_preview_path is null and back_preview_path is null)
                or (
                    front_preview_path = 'archive/' || id::text || '/v1/front.png'
                    and back_preview_path = 'archive/' || id::text || '/v1/back.png'
                )
            );
    end if;

    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.collective_designs'::regclass
          and conname = 'collective_designs_ready_preview_check'
    ) then
        alter table public.collective_designs
            add constraint collective_designs_ready_preview_check
            check (
                preview_status <> 'ready'
                or (
                    front_preview_path is not null
                    and back_preview_path is not null
                    and preview_generated_at is not null
                )
            );
    end if;
end $$;

create index if not exists collective_designs_preview_queue_idx
    on public.collective_designs (preview_status, published_at desc, object_number desc)
    where status = 'published';

drop policy if exists "Archive previews service insert" on storage.objects;
create policy "Archive previews service insert"
    on storage.objects for insert
    to service_role
    with check (
        bucket_id = 'collective-archive-previews'
        and name ~ '^archive/[0-9a-f-]{36}/v1/(front|back)\\.png$'
        and exists (
            select 1 from public.collective_designs d
            where d.id::text = split_part(name, '/', 2)
              and d.status = 'published'
        )
    );

drop policy if exists "Archive previews service read" on storage.objects;
create policy "Archive previews service read"
    on storage.objects for select
    to service_role
    using (
        bucket_id = 'collective-archive-previews'
        and exists (
            select 1 from public.collective_designs d
            where d.id::text = split_part(name, '/', 2)
              and d.status = 'published'
        )
    );

drop policy if exists "Archive previews service maintain" on storage.objects;
create policy "Archive previews service maintain"
    on storage.objects for update
    to service_role
    using (bucket_id = 'collective-archive-previews')
    with check (bucket_id = 'collective-archive-previews');

drop policy if exists "Archive previews service delete" on storage.objects;
create policy "Archive previews service delete"
    on storage.objects for delete
    to service_role
    using (bucket_id = 'collective-archive-previews');

commit;
