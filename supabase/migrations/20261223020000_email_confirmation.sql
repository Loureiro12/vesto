-- Painel: separa as contas que confirmaram o e-mail das que não confirmaram.
--
-- No cadastro por e-mail a conta é criada antes do código ser digitado. Quem
-- erra o endereço nunca recebe o código e não entra no app, mas a linha fica
-- em auth.users e aparecia no painel igual às outras. "Confirmada" aqui é ter
-- email_confirmed_at; contas sem e-mail (as anônimas do beta) não entram na
-- conta das pendentes. Login com Apple e Google já nasce confirmado.

-- Números gerais e série diária: só contas confirmadas; as pendentes vêm à parte.
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform public.assert_admin();
  select jsonb_build_object(
    'users', (select count(*) from auth.users u where (u.email is null or u.email_confirmed_at is not null)),
    'users_unconfirmed', (select count(*) from auth.users u where not (u.email is null or u.email_confirmed_at is not null)),
    'users_7d', (select count(*) from auth.users u where u.created_at >= now() - interval '7 days' and (u.email is null or u.email_confirmed_at is not null)),
    'users_30d', (select count(*) from auth.users u where u.created_at >= now() - interval '30 days' and (u.email is null or u.email_confirmed_at is not null)),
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

create or replace function public.admin_daily(p_days integer default 30)
returns table (day date, signups bigint, active_users bigint, events bigint, cost_usd numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query
  select d::date,
    (select count(*) from auth.users u where u.created_at >= d and u.created_at < d + interval '1 day' and (u.email is null or u.email_confirmed_at is not null)),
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

-- Ficha do cliente: ganha a data da confirmação.
create or replace function public.admin_user(p_user uuid) returns jsonb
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
    'email_confirmed_at', u.email_confirmed_at,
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

-- Lista de clientes: ganha a marca e o filtro de confirmação
-- (p_confirmed = 'YES' ou 'NO') e o total de contas pendentes.
drop function public.admin_users(text, text, integer, integer, text);

create function public.admin_users(
  p_search text default null,
  p_plan text default null,
  p_limit integer default 50,
  p_offset integer default 0,
  p_platform text default null,
  p_confirmed text default null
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
  total bigint,
  email_confirmed boolean,
  unconfirmed_total bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query
  with base as (
    select u.id, u.email::text as email, p.first_name, u.created_at, u.last_sign_in_at,
      public.current_plan(u.id) as plan, s.status as subscription_status,
      public.user_platform_info(u.id) ->> 'platform' as platform,
      (u.email is null or u.email_confirmed_at is not null) as email_confirmed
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
      and (
        p_confirmed is null or p_confirmed = ''
        or (p_confirmed = 'YES' and b.email_confirmed)
        or (p_confirmed = 'NO' and not b.email_confirmed)
      )
  )
  select f.id, f.email, f.first_name, f.created_at, f.last_sign_in_at, f.plan, f.subscription_status, f.platform,
    (select count(*) from public.wardrobe_items i where i.user_id = f.id and i.status = 'READY'),
    (select count(*) from public.looks l where l.user_id = f.id),
    (select count(*) from public.usage_events e where e.user_id = f.id and e.created_at >= now() - interval '30 days'),
    (select coalesce(sum(e.cost_usd), 0) from public.usage_events e where e.user_id = f.id and e.created_at >= now() - interval '30 days'),
    (select coalesce(sum(e.cost_usd), 0) from public.usage_events e where e.user_id = f.id),
    (select max(e.created_at) from public.usage_events e where e.user_id = f.id),
    (select count(*) from filtered),
    f.email_confirmed,
    (select count(*) from auth.users u where not (u.email is null or u.email_confirmed_at is not null))
  from filtered f
  order by f.created_at desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

revoke all on function public.admin_users(text, text, integer, integer, text, text) from public, anon, authenticated;
grant execute on function public.admin_users(text, text, integer, integer, text, text) to authenticated;
