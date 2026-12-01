-- Perfil de estilo (onboarding e DNA), categorias de look, motivos de descarte,
-- referências de estilo e medidas do provador.

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- Respostas do onboarding (telas 03 a 07). Valores validados em @vesto/domain.
  goal text,
  routines text[] not null default '{}',
  dress_code text,
  declared_style text,
  avoided_colors text[] not null default '{}',
  restrictions text[] not null default '{}',
  quiz jsonb not null default '[]'::jsonb,
  -- DNA de estilo calculado a partir das respostas (tela 08).
  style_current jsonb not null default '{}'::jsonb,
  style_desired jsonb not null default '{}'::jsonb,
  primary_current text,
  primary_desired text,
  dna_conclusive boolean not null default false,
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

create policy "own profile" on public.profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Categorias são do usuário, não da taxonomia. Um look pode estar em várias.
create table public.look_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 24),
  created_at timestamptz not null default now()
);

create unique index look_categories_user_name_idx on public.look_categories (user_id, lower(btrim(name)));

create table public.look_category_links (
  look_id uuid not null references public.looks (id) on delete cascade,
  category_id uuid not null references public.look_categories (id) on delete cascade,
  primary key (look_id, category_id)
);

alter table public.look_categories enable row level security;
alter table public.look_category_links enable row level security;

create policy "own look categories" on public.look_categories
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "own look category links" on public.look_category_links
  for all to authenticated
  using (exists (
    select 1 from public.looks l where l.id = look_id and l.user_id = (select auth.uid())
  ))
  with check (
    exists (select 1 from public.looks l where l.id = look_id and l.user_id = (select auth.uid()))
    and exists (select 1 from public.look_categories c where c.id = category_id and c.user_id = (select auth.uid()))
  );

-- Limite de categorias por usuário (o handoff deixa o número a definir).
create function public.enforce_category_limit() returns trigger
language plpgsql as $$
begin
  if (select count(*) from public.look_categories where user_id = new.user_id) >= 20 then
    raise exception 'CATEGORY_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger look_categories_limit
  before insert on public.look_categories
  for each row execute function public.enforce_category_limit();

-- Descartar não apaga: o look vai para Descartados e pode ser restaurado.
alter table public.looks add column dismiss_reasons text[] not null default '{}';

-- Referências de estilo (telas 33 e 34): users/{userId}/references/{id}.jpg
create table public.style_references (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  image_path text,
  liked text[] not null default '{}',
  intent text not null default 'DESIRED' check (intent in ('CURRENT', 'DESIRED')),
  status text not null default 'PROCESSING' check (status in ('PROCESSING', 'READY', 'FAILED')),
  failure_reason text,
  -- Só o que a IA viu nas roupas: características e afinidade por estilo.
  traits text[] not null default '{}',
  style_affinities jsonb not null default '{}'::jsonb,
  ai_provider text,
  ai_model text,
  created_at timestamptz not null default now()
);

create index style_references_user_idx on public.style_references (user_id, created_at desc);

alter table public.style_references enable row level security;

create policy "own style references" on public.style_references
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create function public.enforce_reference_limit() returns trigger
language plpgsql as $$
begin
  if (select count(*) from public.style_references where user_id = new.user_id) >= 12 then
    raise exception 'REFERENCE_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger style_references_limit
  before insert on public.style_references
  for each row execute function public.enforce_reference_limit();

-- Medidas (opcionais) e prévia automática, na tela 32.
alter table public.tryon_profiles
  add column auto_preview boolean not null default false,
  add column height_cm smallint check (height_cm between 120 and 230),
  add column weight_kg smallint check (weight_kg between 35 and 250),
  add column shirt_size text,
  add column pants_size text,
  add column shoe_size text;
