-- GABAYET Objects: private, development-only Stripe test orders.
-- Apply only to the development Supabase project. No public or authenticated writes.
begin;

create table public.objects_test_orders (
    id uuid primary key default gen_random_uuid(),
    idempotency_key text not null unique check (length(idempotency_key) between 16 and 128),
    status text not null default 'creating' check (status in ('creating', 'pending', 'paid', 'failed')),
    stripe_session_id text unique,
    checkout_url text,
    product_id integer not null check (product_id in (733, 1414)),
    variant_id integer not null,
    coverage text not null check (coverage in ('standard', 'oversized', 'all-over')),
    composition jsonb not null,
    destination jsonb not null,
    shipping_rate_id text not null,
    retail_amount_cents integer not null check (retail_amount_cents > 0),
    shipping_amount_cents integer not null check (shipping_amount_cents >= 0),
    tax_amount_cents integer not null default 0 check (tax_amount_cents >= 0),
    total_amount_cents integer not null check (total_amount_cents = retail_amount_cents + shipping_amount_cents + tax_amount_cents),
    currency text not null check (currency = 'MXN'),
    paid_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.objects_test_orders enable row level security;
revoke all on public.objects_test_orders from public, anon, authenticated;
grant select, insert, update on public.objects_test_orders to service_role;

create index objects_test_orders_created_idx on public.objects_test_orders (created_at desc);

create table public.objects_stripe_test_events (
    id text primary key check (length(id) between 16 and 255),
    event_type text not null check (length(event_type) between 1 and 128),
    order_id uuid references public.objects_test_orders(id) on delete set null,
    received_at timestamptz not null default now()
);

alter table public.objects_stripe_test_events enable row level security;
revoke all on public.objects_stripe_test_events from public, anon, authenticated;
grant select, insert on public.objects_stripe_test_events to service_role;

commit;
