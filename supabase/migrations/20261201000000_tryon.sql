-- Provador virtual: foto de corpo inteiro do usuário e prévias geradas por IA.
-- Arquivos no bucket privado "wardrobe", sob users/{userId}/tryon/, já coberto
-- pelas políticas de Storage existentes.

create table public.tryon_profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- Foto em uso nas prévias. Nula enquanto o usuário não confirma uma foto.
  photo_path text,
  -- Consentimento: quando foi dado e qual versão do texto o usuário aceitou.
  consent_at timestamptz,
  consent_version text,
  -- Resultado da verificação da última foto candidata (tela 29).
  candidate_check jsonb,
  candidate_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger tryon_profiles_updated_at
  before update on public.tryon_profiles
  for each row execute function public.set_updated_at();

create table public.tryon_previews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  look_id uuid not null references public.looks (id) on delete cascade,
  -- Só READY conta no limite mensal de prévias.
  status text not null default 'PROCESSING' check (status in ('PROCESSING', 'READY', 'FAILED')),
  image_path text,
  failure_reason text,
  ai_provider text,
  ai_model text,
  duration_ms integer,
  created_at timestamptz not null default now()
);

create index tryon_previews_look_idx on public.tryon_previews (look_id, created_at desc);
create index tryon_previews_user_created_idx on public.tryon_previews (user_id, created_at desc);

alter table public.tryon_profiles enable row level security;
alter table public.tryon_previews enable row level security;

create policy "own tryon profile" on public.tryon_profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "own tryon previews" on public.tryon_previews
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.looks l
      where l.id = look_id and l.user_id = (select auth.uid())
    )
  );
