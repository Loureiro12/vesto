-- "Enviar uma sugestão" (Perfil do app): recado da pessoa para a equipe. O
-- usuário só inclui, sempre em nome próprio; a leitura é pelo painel. As opções
-- de assunto e o tamanho estão em packages/domain/src/contracts.ts.
create table public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic text not null check (topic in ('LOOKS', 'TRYON', 'WARDROBE', 'PLAN', 'OTHER')),
  message text not null check (char_length(btrim(message)) between 1 and 1000),
  platform text check (platform in ('IOS', 'ANDROID')),
  app_version text check (char_length(app_version) <= 40),
  created_at timestamptz not null default now()
);

create index app_feedback_created_idx on public.app_feedback (created_at desc);
create index app_feedback_user_idx on public.app_feedback (user_id, created_at desc);

alter table public.app_feedback enable row level security;

create policy "insert own feedback" on public.app_feedback
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Só estas colunas: a data e o id são do banco.
revoke all on public.app_feedback from anon, authenticated;
grant insert (topic, message, platform, app_version) on public.app_feedback to authenticated;

-- Painel: mensagens mais recentes primeiro, com o total para a paginação.
create function public.admin_feedback(p_topic text default null, p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid,
  created_at timestamptz,
  user_id uuid,
  email text,
  plan text,
  topic text,
  message text,
  platform text,
  app_version text,
  total bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query
  select f.id, f.created_at, f.user_id, u.email::text, public.current_plan(f.user_id), f.topic, f.message, f.platform, f.app_version,
    count(*) over ()
  from public.app_feedback f
  left join auth.users u on u.id = f.user_id
  where p_topic is null or f.topic = p_topic
  order by f.created_at desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

revoke all on function public.admin_feedback(text, integer, integer) from public, anon;
grant execute on function public.admin_feedback(text, integer, integer) to authenticated;
