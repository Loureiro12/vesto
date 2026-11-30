-- Vesto POC: guarda-roupa, classificação por IA e geração de looks.
-- Os valores de taxonomia (categoria, estampa, material...) são validados em
-- código (@vesto/domain); o banco só restringe estados de ciclo de vida.

create type public.item_status as enum (
  'UPLOADING', 'QUEUED', 'PROCESSING', 'REVIEW_REQUIRED', 'FAILED', 'READY'
);

create type public.item_availability as enum (
  'AVAILABLE', 'DIRTY', 'LAUNDRY', 'UNAVAILABLE', 'ARCHIVED'
);

create table public.wardrobe_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status public.item_status not null default 'UPLOADING',
  source text not null default 'PHOTO' check (source in ('PHOTO', 'MANUAL')),
  availability public.item_availability not null default 'AVAILABLE',

  original_path text,
  original_filename text,
  failure_reason text,

  -- Atributos (preenchidos pela IA, confirmados pelo usuário na revisão)
  name text,
  category text,
  subcategory text,
  color_primary jsonb,
  colors_secondary jsonb not null default '[]'::jsonb,
  pattern text,
  formality_min smallint check (formality_min between 1 and 5),
  formality_max smallint check (formality_max between 1 and 5),
  climates text[] not null default '{}',
  material text,
  material_inferred boolean not null default false,
  fit text,
  fit_inferred boolean not null default false,
  layer text,
  style_affinities jsonb not null default '{}'::jsonb,

  -- Rastreabilidade da classificação
  ai_provider text,
  ai_model text,
  ai_raw jsonb,
  ai_usage jsonb,
  classified_at timestamptz,
  confirmed_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint formality_range check (
    formality_min is null or formality_max is null or formality_min <= formality_max
  )
);

create index wardrobe_items_user_status_idx on public.wardrobe_items (user_id, status);

create table public.look_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  request jsonb not null,
  -- SUCCEEDED conta no limite mensal; MISSING_ITEMS e FAILED não contam.
  status text not null check (status in ('SUCCEEDED', 'MISSING_ITEMS', 'FAILED')),
  missing_categories jsonb not null default '[]'::jsonb,
  -- Quantas candidatas sobraram por categoria obrigatória (tela 23).
  slot_options jsonb not null default '[]'::jsonb,
  limitations jsonb not null default '[]'::jsonb,
  error text,
  ai_provider text,
  ai_model text,
  ai_usage jsonb,
  duration_ms integer,
  created_at timestamptz not null default now()
);

create index look_generations_user_created_idx on public.look_generations (user_id, created_at desc);

create table public.looks (
  id uuid primary key default gen_random_uuid(),
  generation_id uuid not null references public.look_generations (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('SAFE', 'ELEGANT', 'CREATIVE')),
  name text not null,
  explanation text not null,
  styling_tips text[] not null default '{}',
  favorited boolean not null default false,
  worn_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now()
);

create index looks_generation_idx on public.looks (generation_id);

create table public.look_items (
  look_id uuid not null references public.looks (id) on delete cascade,
  item_id uuid not null references public.wardrobe_items (id) on delete cascade,
  slot text not null check (slot in ('TOP', 'BOTTOM', 'FOOTWEAR', 'OUTERWEAR', 'ACCESSORY')),
  position smallint not null default 0,
  primary key (look_id, item_id)
);

create function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger wardrobe_items_updated_at
  before update on public.wardrobe_items
  for each row execute function public.set_updated_at();

-- RLS: cada usuário só enxerga e altera o que é seu. As Edge Functions usam o
-- JWT do usuário, então as mesmas regras valem para elas.
alter table public.wardrobe_items enable row level security;
alter table public.look_generations enable row level security;
alter table public.looks enable row level security;
alter table public.look_items enable row level security;

create policy "own items" on public.wardrobe_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "own generations" on public.look_generations
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "own looks" on public.looks
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "own look items" on public.look_items
  for all to authenticated
  using (exists (
    select 1 from public.looks l
    where l.id = look_id and l.user_id = (select auth.uid())
  ))
  with check (
    exists (
      select 1 from public.looks l
      where l.id = look_id and l.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.wardrobe_items i
      where i.id = item_id and i.user_id = (select auth.uid())
    )
  );

-- Storage: bucket privado, caminho users/{userId}/wardrobe/{itemId}/original.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wardrobe', 'wardrobe', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "wardrobe: own files select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'wardrobe'
    and (storage.foldername(name))[1] = 'users'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy "wardrobe: own files insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'wardrobe'
    and (storage.foldername(name))[1] = 'users'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy "wardrobe: own files update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'wardrobe'
    and (storage.foldername(name))[1] = 'users'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy "wardrobe: own files delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'wardrobe'
    and (storage.foldername(name))[1] = 'users'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

-- Limite de peças do beta (50), aplicado no banco porque o app insere a linha
-- direto pelo PostgREST. Peças arquivadas continuam contando.
create function public.enforce_item_limit() returns trigger
language plpgsql as $$
begin
  if (select count(*) from public.wardrobe_items where user_id = new.user_id) >= 50 then
    raise exception 'ITEM_LIMIT_REACHED' using errcode = 'P0001',
      hint = 'O beta permite até 50 peças.';
  end if;
  return new;
end $$;

create trigger wardrobe_items_limit
  before insert on public.wardrobe_items
  for each row execute function public.enforce_item_limit();
