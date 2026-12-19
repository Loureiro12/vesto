-- Análise do guarda-roupa: diagnóstico e próximas compras sugeridas pela IA,
-- mostrados na tela Evolução. Uma linha por usuário; a análise nova substitui
-- a anterior.

create table public.wardrobe_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  status text not null default 'PROCESSING' check (status in ('PROCESSING', 'READY', 'FAILED')),
  failure_reason text,
  -- WardrobeAnalysis: resumo, pontos fortes, lacunas e sugestões já medidas.
  analysis jsonb,
  -- Peças ativas no momento da análise, para saber quando ela envelheceu.
  item_count integer not null default 0,
  ai_provider text,
  ai_model text,
  ai_usage jsonb,
  analyzed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger wardrobe_analyses_updated_at
  before update on public.wardrobe_analyses
  for each row execute function public.set_updated_at();

alter table public.wardrobe_analyses enable row level security;

create policy "own wardrobe analysis" on public.wardrobe_analyses
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Contagem das análises do mês (ANALYSIS_LIMITS.perMonth em packages/domain).
create table public.wardrobe_analysis_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index wardrobe_analysis_runs_user_idx on public.wardrobe_analysis_runs (user_id, created_at desc);

alter table public.wardrobe_analysis_runs enable row level security;

create policy "own analysis runs: read" on public.wardrobe_analysis_runs
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "own analysis runs: insert" on public.wardrobe_analysis_runs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- A análise também é conteúdo gerado por IA e pode ser denunciada.
alter table public.content_reports drop constraint content_reports_target_type_check;
alter table public.content_reports
  add constraint content_reports_target_type_check
  check (target_type in ('LOOK', 'TRYON_PREVIEW', 'WISH', 'WARDROBE_ANALYSIS'));
