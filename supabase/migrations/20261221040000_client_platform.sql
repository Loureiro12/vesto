-- De qual aparelho é cada cliente (iPhone ou Android), para a lista de
-- clientes do painel mostrar e filtrar.
--
-- A fonte certa é o próprio app: a partir da versão que chama
-- report_platform, ele informa o sistema e a versão a cada login. Para quem
-- ainda está numa versão anterior, o painel deduz, nesta ordem:
--   1. a sessão de login mais recente (o iPhone se identifica como
--      CFNetwork/Darwin, o Android como okhttp);
--   2. a loja da compra mais recente (App Store ou Google Play).
-- Quem não tem nenhum dos três aparece como "não identificado".

create table public.user_platforms (
  user_id uuid primary key references auth.users (id) on delete cascade,
  platform text not null check (platform in ('IOS', 'ANDROID')),
  app_version text,
  updated_at timestamptz not null default now()
);

alter table public.user_platforms enable row level security;
revoke all on public.user_platforms from anon, authenticated;

-- Chamado pelo app depois do login. Guarda só o último aparelho usado.
create function public.report_platform(p_platform text, p_app_version text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;
  if p_platform is null or p_platform not in ('IOS', 'ANDROID') then
    raise exception 'INVALID_PLATFORM' using errcode = '22023';
  end if;
  insert into public.user_platforms (user_id, platform, app_version)
  values (v_user, p_platform, nullif(left(trim(coalesce(p_app_version, '')), 20), ''))
  on conflict (user_id) do update
    set platform = excluded.platform, app_version = excluded.app_version, updated_at = now();
end $$;

-- Aparelho de um cliente e de onde veio a informação (APP, SESSION ou STORE).
create function public.user_platform_info(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (
      select jsonb_build_object('platform', p.platform, 'source', 'APP', 'app_version', p.app_version, 'seen_at', p.updated_at)
      from public.user_platforms p where p.user_id = p_user
    ),
    (
      select jsonb_build_object('platform', s.platform, 'source', 'SESSION', 'seen_at', s.seen_at) from (
        select case
            when se.user_agent ~* 'okhttp|android' then 'ANDROID'
            when se.user_agent ~* 'cfnetwork|darwin|iphone|ipad' then 'IOS'
          end as platform,
          coalesce(se.refreshed_at at time zone 'UTC', se.updated_at, se.created_at) as seen_at
        from auth.sessions se
        where se.user_id = p_user
      ) s
      where s.platform is not null
      order by s.seen_at desc nulls last
      limit 1
    ),
    (
      select jsonb_build_object('platform', case e.store when 'APP_STORE' then 'IOS' else 'ANDROID' end, 'source', 'STORE', 'seen_at', e.created_at)
      from public.subscription_events e
      where e.user_id = p_user and e.store in ('APP_STORE', 'PLAY_STORE')
      order by e.created_at desc
      limit 1
    )
  );
$$;

create function public.admin_user_platform(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return public.user_platform_info(p_user);
end $$;

-- Lista de clientes: ganha a coluna e o filtro de aparelho
-- (p_platform = 'IOS', 'ANDROID' ou 'UNKNOWN').
drop function public.admin_users(text, text, integer, integer);

create function public.admin_users(
  p_search text default null,
  p_plan text default null,
  p_limit integer default 50,
  p_offset integer default 0,
  p_platform text default null
)
returns table (
  user_id uuid,
  email text,
  first_name text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  plan text,
  subscription_status text,
  platform text,
  items bigint,
  looks bigint,
  events_30d bigint,
  cost_30d numeric,
  cost_total numeric,
  last_activity_at timestamptz,
  total bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query
  with base as (
    select u.id, u.email::text as email, p.first_name, u.created_at, u.last_sign_in_at,
      public.current_plan(u.id) as plan, s.status as subscription_status,
      public.user_platform_info(u.id) ->> 'platform' as platform
    from auth.users u
    left join public.profiles p on p.user_id = u.id
    left join public.subscriptions s on s.user_id = u.id
    where (
      p_search is null or p_search = ''
      or u.email ilike '%' || p_search || '%'
      or p.first_name ilike '%' || p_search || '%'
    )
  ),
  filtered as (
    select * from base b
    where (p_plan is null or p_plan = '' or b.plan = p_plan)
      and (
        p_platform is null or p_platform = ''
        or b.platform = p_platform
        or (p_platform = 'UNKNOWN' and b.platform is null)
      )
  )
  select f.id, f.email, f.first_name, f.created_at, f.last_sign_in_at, f.plan, f.subscription_status, f.platform,
    (select count(*) from public.wardrobe_items i where i.user_id = f.id and i.status = 'READY'),
    (select count(*) from public.looks l where l.user_id = f.id),
    (select count(*) from public.usage_events e where e.user_id = f.id and e.created_at >= now() - interval '30 days'),
    (select coalesce(sum(e.cost_usd), 0) from public.usage_events e where e.user_id = f.id and e.created_at >= now() - interval '30 days'),
    (select coalesce(sum(e.cost_usd), 0) from public.usage_events e where e.user_id = f.id),
    (select max(e.created_at) from public.usage_events e where e.user_id = f.id),
    (select count(*) from filtered)
  from filtered f
  order by f.created_at desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

revoke all on function
  public.report_platform(text, text),
  public.user_platform_info(uuid),
  public.admin_user_platform(uuid),
  public.admin_users(text, text, integer, integer, text)
from public, anon, authenticated;

grant execute on function
  public.report_platform(text, text),
  public.admin_user_platform(uuid),
  public.admin_users(text, text, integer, integer, text)
to authenticated;
