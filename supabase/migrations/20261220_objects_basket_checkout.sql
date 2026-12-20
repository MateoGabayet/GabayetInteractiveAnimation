create table if not exists public.objects_test_basket_orders (
    id uuid primary key default gen_random_uuid(),
    idempotency_key text not null unique,
    status text not null check (status in ('creating', 'pending', 'paid', 'failed', 'cancelled')),
    stripe_session_id text unique,
    destination jsonb not null,
    retail_amount_cents integer not null check (retail_amount_cents >= 0),
    shipping_amount_cents integer not null check (shipping_amount_cents >= 0),
    tax_amount_cents integer not null default 0 check (tax_amount_cents >= 0),
    total_amount_cents integer not null check (total_amount_cents >= 0),
    currency text not null check (currency = 'MXN'),
    created_at timestamptz not null default now(),
    paid_at timestamptz
);

create table if not exists public.objects_test_basket_items (
    id uuid primary key default gen_random_uuid(),
    order_id uuid not null references public.objects_test_basket_orders(id) on delete cascade,
    line_number integer not null check (line_number > 0),
    provider text not null check (provider in ('printful', 'mexican-manufacturer', 'artist-produced')),
    product_id integer not null,
    variant_id integer not null,
    coverage text not null check (coverage in ('standard', 'oversized', 'all-over')),
    quantity integer not null check (quantity between 1 and 20),
    composition jsonb not null,
    retail_unit_amount_cents integer not null check (retail_unit_amount_cents >= 0),
    shipping_amount_cents integer not null check (shipping_amount_cents >= 0),
    shipping_rate_id text not null,
    created_at timestamptz not null default now(),
    unique (order_id, line_number)
);

alter table public.objects_test_basket_orders enable row level security;
alter table public.objects_test_basket_items enable row level security;
revoke all on public.objects_test_basket_orders from anon, authenticated;
revoke all on public.objects_test_basket_items from anon, authenticated;
