-- Exigências das lojas.
-- App Store (5.1.2(i)): permissão explícita antes de enviar dados pessoais a
-- IA de terceiros. Guarda quando e qual versão do texto foi aceita.
alter table public.profiles
  add column ai_consent_at timestamptz,
  add column ai_consent_version text check (char_length(ai_consent_version) <= 20);

-- Google Play (conteúdo gerado por IA): denunciar sem sair do app. O usuário só
-- inclui; a leitura é pelo painel do Supabase. target_id não tem chave
-- estrangeira para a denúncia sobreviver ao look ou à prévia apagada.
create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  target_type text not null check (target_type in ('LOOK', 'TRYON_PREVIEW', 'WISH')),
  target_id uuid not null,
  reason text not null check (reason in ('OFFENSIVE', 'SEXUAL', 'WRONG', 'OTHER')),
  details text check (char_length(details) <= 500),
  created_at timestamptz not null default now()
);

create index content_reports_created_idx on public.content_reports (created_at desc);
create index content_reports_user_idx on public.content_reports (user_id, created_at desc);

alter table public.content_reports enable row level security;

create policy "insert own report" on public.content_reports
  for insert to authenticated
  with check (user_id = (select auth.uid()));

revoke all on public.content_reports from anon, authenticated;
grant insert on public.content_reports to authenticated;
