-- Painel administrativo (apps/admin): quem é administrador e as consultas que
-- o painel usa. O painel entra com login normal do Supabase; cada função
-- abaixo confere se quem chamou está em public.admins antes de responder.
-- Nenhuma delas devolve fotos ou conteúdo do guarda-roupa: só contagens,
-- plano, uso e custo.
--
-- Para tornar alguém administrador (SQL Editor do Supabase):
--   insert into public.admins (user_id)
--   select id from auth.users where email = 'email@exemplo.com';

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

create function public.assert_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'NOT_ADMIN' using errcode = '42501';
  end if;
end $$;

-- Números gerais: base, ativação, assinantes e custo de IA.
create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform public.assert_admin();
  select jsonb_build_object(
    'users', (select count(*) from auth.users),
    'users_7d', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'users_30d', (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'onboarded', (select count(*) from public.profiles where onboarding_completed_at is not null),
    -- Ativado = guarda-roupa com pelo menos 8 peças prontas (LIMITS.activationItems).
    'activated', (
      select count(*) from (
        select user_id from public.wardrobe_items where status = 'READY' group by user_id having count(*) >= 8
      ) a
    ),
    'active_30d', (select count(distinct user_id) from public.usage_events where created_at >= now() - interval '30 days'),
    'premium', (select count(*) from auth.users u where public.current_plan(u.id) = 'PREMIUM'),
    'premium_paying', (
      select count(*) from public.subscriptions
      where plan = 'PREMIUM' and status in ('ACTIVE', 'GRACE', 'CANCELLED') and not sandbox
        and (period_ends_at is null or period_ends_at > now())
    ),
    'trials', (
      select count(*) from public.subscriptions
      where plan = 'PREMIUM' and status = 'TRIAL' and (period_ends_at is null or period_ends_at > now())
    ),
    'cancelling', (
      select count(*) from public.subscriptions
      where plan = 'PREMIUM' and status = 'CANCELLED' and period_ends_at > now()
    ),
    'cost_30d', (select coalesce(sum(cost_usd), 0) from public.usage_events where created_at >= now() - interval '30 days'),
    'cost_total', (select coalesce(sum(cost_usd), 0) from public.usage_events),
    'revenue_30d', (
      select coalesce(jsonb_object_agg(currency, total), '{}'::jsonb) from (
        select coalesce(currency, '?') as currency, sum(price) as total
        from public.subscription_events
        where created_at >= now() - interval '30 days' and environment = 'PRODUCTION' and price is not null
          and type in ('INITIAL_PURCHASE', 'RENEWAL', 'NON_RENEWING_PURCHASE', 'CANCELLATION')
        group by 1
      ) r
    ),
    'usage_30d', (
      select coalesce(jsonb_object_agg(kind, jsonb_build_object('count', n, 'cost', cost, 'users', users)), '{}'::jsonb) from (
        select kind, count(*) as n, sum(cost_usd) as cost, count(distinct user_id) as users
        from public.usage_events
        where created_at >= now() - interval '30 days'
        group by kind
      ) k
    )
  ) into result;
  return result;
end $$;

-- Série diária: cadastros, usuários ativos, uso e custo.
create function public.admin_daily(p_days integer default 30)
returns table (day date, signups bigint, active_users bigint, events bigint, cost_usd numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query
  select d::date,
    (select count(*) from auth.users u where u.created_at >= d and u.created_at < d + interval '1 day'),
    (select count(distinct e.user_id) from public.usage_events e where e.created_at >= d and e.created_at < d + interval '1 day'),
    (select count(*) from public.usage_events e where e.created_at >= d and e.created_at < d + interval '1 day'),
    (select coalesce(sum(e.cost_usd), 0) from public.usage_events e where e.created_at >= d and e.created_at < d + interval '1 day')
  from generate_series(
    date_trunc('day', now()) - make_interval(days => least(greatest(p_days, 1), 365) - 1),
    date_trunc('day', now()),
    interval '1 day'
  ) d
  order by 1;
end $$;

-- Lista de clientes, com busca por e-mail ou nome e filtro de plano.
create function public.admin_users(
  p_search text default null,
  p_plan text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  email text,
  first_name text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  plan text,
  subscription_status text,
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
      public.current_plan(u.id) as plan, s.status as subscription_status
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
    select * from base b where p_plan is null or p_plan = '' or b.plan = p_plan
  )
  select f.id, f.email, f.first_name, f.created_at, f.last_sign_in_at, f.plan, f.subscription_status,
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

-- Ficha de um cliente: perfil, assinatura, créditos, uso por mês e histórico.
create function public.admin_user(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform public.assert_admin();
  select jsonb_build_object(
    'user_id', u.id,
    'email', u.email,
    'created_at', u.created_at,
    'last_sign_in_at', u.last_sign_in_at,
    'providers', u.raw_app_meta_data -> 'providers',
    'plan', public.current_plan(u.id),
    'profile', (
      select jsonb_build_object(
        'first_name', p.first_name, 'goal', p.goal, 'primary_current', p.primary_current,
        'primary_desired', p.primary_desired, 'onboarding_completed_at', p.onboarding_completed_at
      ) from public.profiles p where p.user_id = u.id
    ),
    'subscription', (select to_jsonb(s) from public.subscriptions s where s.user_id = u.id),
    'credits', (select coalesce(sum(delta), 0) from public.tryon_credit_ledger c where c.user_id = u.id),
    'counts', jsonb_build_object(
      'items', (select count(*) from public.wardrobe_items i where i.user_id = u.id and i.status = 'READY'),
      'looks', (select count(*) from public.looks l where l.user_id = u.id),
      'looks_worn', (select count(*) from public.looks l where l.user_id = u.id and l.worn_at is not null),
      'looks_favorited', (select count(*) from public.looks l where l.user_id = u.id and l.favorited),
      'wishes', (select count(*) from public.wishlist_items w where w.user_id = u.id),
      'wishes_purchased', (select count(*) from public.wishlist_items w where w.user_id = u.id and w.purchased_at is not null),
      'previews', (select count(*) from public.tryon_previews t where t.user_id = u.id and t.status = 'READY'),
      'reports', (select count(*) from public.content_reports r where r.user_id = u.id)
    ),
    'usage_by_month', (
      select coalesce(jsonb_agg(m order by m.month desc), '[]'::jsonb) from (
        select to_char(date_trunc('month', e.created_at), 'YYYY-MM') as month, e.kind, count(*) as count, sum(e.cost_usd) as cost
        from public.usage_events e
        where e.user_id = u.id
        group by 1, 2
      ) m
    ),
    'billing_events', (
      select coalesce(jsonb_agg(b order by b.created_at desc), '[]'::jsonb) from (
        select se.type, se.product_id, se.store, se.environment, se.price, se.currency, se.created_at
        from public.subscription_events se
        where se.user_id = u.id
        order by se.created_at desc
        limit 50
      ) b
    )
  ) into result
  from auth.users u
  where u.id = p_user;
  if result is null then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;
  return result;
end $$;

-- Cortesia: Premium até uma data (null tira a cortesia). Não mexe na assinatura da loja.
create function public.admin_set_courtesy(p_user uuid, p_until timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  insert into public.subscriptions (user_id, courtesy_until)
  values (p_user, p_until)
  on conflict (user_id) do update set courtesy_until = excluded.courtesy_until;
end $$;

-- Cortesia: soma (ou tira, com número negativo) créditos do provador.
create function public.admin_grant_credits(p_user uuid, p_amount integer) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  if p_amount = 0 or abs(p_amount) > 500 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;
  insert into public.tryon_credit_ledger (user_id, delta, reason) values (p_user, p_amount, 'COURTESY');
  return (select coalesce(sum(delta), 0) from public.tryon_credit_ledger where user_id = p_user);
end $$;

revoke all on function
  public.is_admin(),
  public.assert_admin(),
  public.admin_overview(),
  public.admin_daily(integer),
  public.admin_users(text, text, integer, integer),
  public.admin_user(uuid),
  public.admin_set_courtesy(uuid, timestamptz),
  public.admin_grant_credits(uuid, integer)
from public, anon;

grant execute on function
  public.is_admin(),
  public.admin_overview(),
  public.admin_daily(integer),
  public.admin_users(text, text, integer, integer),
  public.admin_user(uuid),
  public.admin_set_courtesy(uuid, timestamptz),
  public.admin_grant_credits(uuid, integer)
to authenticated;
