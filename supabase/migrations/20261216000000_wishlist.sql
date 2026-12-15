-- Lista de desejos: peças que o usuário pensa em comprar. Cada uma chega por
-- foto, descrição ou link de loja, é lida pela IA (mesma ficha das peças do
-- guarda-roupa) e recebe um parecer com as combinações possíveis.
-- Imagem em users/{userId}/wishlist/{id}.jpg, no mesmo bucket privado.

create table public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status text not null default 'PROCESSING' check (status in ('PROCESSING', 'READY', 'FAILED')),
  failure_reason text,
  source text not null check (source in ('PHOTO', 'TEXT', 'LINK')),
  -- O que o usuário informou.
  description text check (char_length(description) <= 400),
  product_url text check (char_length(product_url) <= 2000),
  image_path text,
  original_filename text,
  -- Título, loja e preço lidos da página, quando veio de um link.
  page jsonb,
  -- Ficha da peça (ItemAttributes), medidas calculadas (WishFit) e parecer.
  attributes jsonb,
  fit jsonb,
  verdict text check (verdict in ('BUY', 'CONSIDER', 'SKIP')),
  analysis jsonb,
  -- Busca em lojas, feita a pedido.
  stores jsonb not null default '[]'::jsonb,
  stores_status text not null default 'IDLE' check (stores_status in ('IDLE', 'SEARCHING', 'READY', 'FAILED')),
  stores_note text,
  stores_searched_at timestamptz,
  -- "Comprei": a peça foi para o guarda-roupa.
  purchased_at timestamptz,
  wardrobe_item_id uuid references public.wardrobe_items (id) on delete set null,
  ai_provider text,
  ai_model text,
  ai_usage jsonb,
  analyzed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index wishlist_items_user_idx on public.wishlist_items (user_id, created_at desc);

create trigger wishlist_items_updated_at
  before update on public.wishlist_items
  for each row execute function public.set_updated_at();

alter table public.wishlist_items enable row level security;

create policy "own wishlist" on public.wishlist_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Mesmo número de WISH_LIMITS.items em packages/domain/src/wishlist.ts.
create function public.enforce_wishlist_limit() returns trigger
language plpgsql as $$
begin
  if (select count(*) from public.wishlist_items where user_id = new.user_id and purchased_at is null) >= 30 then
    raise exception 'WISHLIST_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger wishlist_items_limit
  before insert on public.wishlist_items
  for each row execute function public.enforce_wishlist_limit();

-- Contagem das buscas em lojas do mês, que não some quando o desejo é apagado.
create table public.store_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index store_searches_user_idx on public.store_searches (user_id, created_at desc);

alter table public.store_searches enable row level security;

create policy "own store searches: read" on public.store_searches
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "own store searches: insert" on public.store_searches
  for insert to authenticated
  with check (user_id = (select auth.uid()));
