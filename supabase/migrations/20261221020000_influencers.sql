-- Parcerias com influenciadores: cada influenciador tem um código único, que
-- vira um link próprio no site (/i/CODIGO). O site conta as visitas ao link e
-- os toques nos botões das lojas; o app vincula a conta ao código (automático
-- no Android, digitado no iPhone); e o painel cruza isso com as assinaturas.
--
-- Nada aqui é lido direto pela API: o site e o app usam as funções abaixo, e o
-- painel usa as admin_*, que conferem se quem chamou é administrador.

create table public.influencers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  -- Um código por influenciador, sempre em maiúsculas, sem espaços nem acentos.
  code text not null check (code ~ '^[A-Z0-9]{4,20}$'),
  handle text check (handle is null or char_length(handle) <= 80),
  -- Percentual combinado sobre a receita bruta; só para a estimativa do painel.
  commission_percent numeric(5, 2) not null default 0 check (commission_percent between 0 and 100),
  notes text check (notes is null or char_length(notes) <= 1000),
  -- Pausado: o link para de contar e o código deixa de ser aceito. O histórico fica.
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index influencers_code_idx on public.influencers (code);

create trigger influencers_updated_at
  before update on public.influencers
  for each row execute function public.set_updated_at();

alter table public.influencers enable row level security;
revoke all on public.influencers from anon, authenticated;

-- Movimento do link: VISIT é a página aberta, STORE é o toque em um botão de
-- loja. Não guarda IP nem identificador de quem visitou.
create table public.referral_events (
  id bigint generated always as identity primary key,
  influencer_id uuid not null references public.influencers (id) on delete cascade,
  kind text not null check (kind in ('VISIT', 'STORE')),
  platform text not null check (platform in ('IOS', 'ANDROID', 'OTHER')),
  created_at timestamptz not null default now()
);

create index referral_events_influencer_idx on public.referral_events (influencer_id, created_at desc);

alter table public.referral_events enable row level security;
revoke all on public.referral_events from anon, authenticated;

-- Conta vinculada a um influenciador. Uma só por conta, e não muda depois.
-- Se a conta for excluída, a linha fica sem o usuário, para o total de
-- cadastros do influenciador não diminuir.
create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  influencer_id uuid not null references public.influencers (id) on delete restrict,
  -- LINK: veio do link (Android informa sozinho). CODE: a pessoa digitou.
  source text not null check (source in ('LINK', 'CODE')),
  created_at timestamptz not null default now()
);

create index referrals_influencer_idx on public.referrals (influencer_id, created_at desc);

alter table public.referrals enable row level security;
revoke all on public.referrals from anon, authenticated;

-- Código como é guardado: maiúsculas, só letras e números.
create function public.normalize_referral_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- Site: conta uma visita ao link ou um toque no botão da loja. Devolve se o
-- código existe, para a página saber se mostra o convite.
create function public.track_referral(p_code text, p_kind text, p_platform text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_influencer uuid;
begin
  select id into v_influencer from public.influencers
  where code = public.normalize_referral_code(p_code) and active;
  if v_influencer is null then
    return false;
  end if;
  if p_kind is null or p_kind not in ('VISIT', 'STORE') then
    raise exception 'INVALID_KIND' using errcode = '22023';
  end if;
  insert into public.referral_events (influencer_id, kind, platform)
  values (v_influencer, p_kind, case when p_platform in ('IOS', 'ANDROID') then p_platform else 'OTHER' end);
  return true;
end $$;

-- App: confere o código antes de criar a conta, sem contar nada.
create function public.referral_code_valid(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.influencers where code = public.normalize_referral_code(p_code) and active
  );
$$;

-- App: vincula a conta logada ao código. Só vale uma vez e antes da primeira
-- compra, para ninguém trocar o influenciador depois de assinar.
create function public.redeem_referral_code(p_code text, p_source text default 'CODE') returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_influencer public.influencers;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
  end if;
  if exists (select 1 from public.referrals where user_id = v_user) then
    raise exception 'REFERRAL_ALREADY_SET' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.subscription_events
    where user_id = v_user and type in ('INITIAL_PURCHASE', 'RENEWAL', 'NON_RENEWING_PURCHASE')
  ) then
    raise exception 'REFERRAL_TOO_LATE' using errcode = 'P0001';
  end if;
  select * into v_influencer from public.influencers
  where code = public.normalize_referral_code(p_code) and active;
  if v_influencer.id is null then
    raise exception 'REFERRAL_INVALID_CODE' using errcode = 'P0001';
  end if;
  insert into public.referrals (user_id, influencer_id, source)
  values (v_user, v_influencer.id, case when p_source = 'LINK' then 'LINK' else 'CODE' end);
  return v_influencer.code;
end $$;

-- App: o código já vinculado à conta logada, ou nulo.
create function public.my_referral_code() returns text
language sql stable security definer set search_path = '' as $$
  select i.code from public.referrals r
  join public.influencers i on i.id = r.influencer_id
  where r.user_id = (select auth.uid());
$$;

-- Painel: lista de influenciadores com o funil do período (p_days nulo = tudo).
-- Assinaturas e receita contam só compras reais (PRODUCTION), como na visão geral.
create function public.admin_influencers(p_days integer default null)
returns table (
  id uuid,
  name text,
  code text,
  handle text,
  commission_percent numeric,
  active boolean,
  created_at timestamptz,
  visits bigint,
  store_clicks bigint,
  signups bigint,
  trials bigint,
  subscribers bigint,
  premium_now bigint,
  revenue jsonb
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_since timestamptz := case when p_days is null then '-infinity'::timestamptz else now() - make_interval(days => least(greatest(p_days, 1), 3650)) end;
begin
  perform public.assert_admin();
  return query
  select i.id, i.name, i.code, i.handle, i.commission_percent, i.active, i.created_at,
    (select count(*) from public.referral_events e where e.influencer_id = i.id and e.kind = 'VISIT' and e.created_at >= v_since),
    (select count(*) from public.referral_events e where e.influencer_id = i.id and e.kind = 'STORE' and e.created_at >= v_since),
    (select count(*) from public.referrals r where r.influencer_id = i.id and r.created_at >= v_since),
    (
      select count(distinct se.user_id) from public.subscription_events se
      join public.referrals r on r.user_id = se.user_id
      where r.influencer_id = i.id and se.created_at >= v_since and se.environment = 'PRODUCTION'
        and se.type = 'INITIAL_PURCHASE' and se.raw ->> 'period_type' = 'TRIAL'
    ),
    (
      select count(distinct se.user_id) from public.subscription_events se
      join public.referrals r on r.user_id = se.user_id
      where r.influencer_id = i.id and se.created_at >= v_since and se.environment = 'PRODUCTION'
        and se.type in ('INITIAL_PURCHASE', 'RENEWAL') and se.price > 0
    ),
    (
      select count(*) from public.referrals r
      where r.influencer_id = i.id and r.user_id is not null and public.current_plan(r.user_id) = 'PREMIUM'
    ),
    (
      select coalesce(jsonb_object_agg(t.currency, t.total), '{}'::jsonb) from (
        select coalesce(se.currency, '?') as currency, sum(se.price) as total
        from public.subscription_events se
        join public.referrals r on r.user_id = se.user_id
        where r.influencer_id = i.id and se.created_at >= v_since and se.environment = 'PRODUCTION' and se.price is not null
          and se.type in ('INITIAL_PURCHASE', 'RENEWAL', 'NON_RENEWING_PURCHASE', 'CANCELLATION')
        group by 1
      ) t
    )
  from public.influencers i
  order by i.active desc, i.created_at desc;
end $$;

-- Painel: ficha de um influenciador, com a série diária e as contas vinculadas.
create function public.admin_influencer(p_id uuid, p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
begin
  perform public.assert_admin();
  select jsonb_build_object(
    'influencer', to_jsonb(i),
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d::date,
        'visits', (select count(*) from public.referral_events e where e.influencer_id = i.id and e.kind = 'VISIT' and e.created_at >= d and e.created_at < d + interval '1 day'),
        'store_clicks', (select count(*) from public.referral_events e where e.influencer_id = i.id and e.kind = 'STORE' and e.created_at >= d and e.created_at < d + interval '1 day'),
        'signups', (select count(*) from public.referrals r where r.influencer_id = i.id and r.created_at >= d and r.created_at < d + interval '1 day')
      ) order by d), '[]'::jsonb)
      from generate_series(
        date_trunc('day', now()) - make_interval(days => v_days - 1), date_trunc('day', now()), interval '1 day'
      ) d
    ),
    'platforms', (
      select coalesce(jsonb_object_agg(p.platform, p.n), '{}'::jsonb) from (
        select e.platform, count(*) as n from public.referral_events e
        where e.influencer_id = i.id and e.kind = 'VISIT' group by 1
      ) p
    ),
    'users', (
      select coalesce(jsonb_agg(u order by u.linked_at desc), '[]'::jsonb) from (
        select r.user_id, au.email, r.source, r.created_at as linked_at,
          case when r.user_id is null then null else public.current_plan(r.user_id) end as plan,
          s.status as subscription_status,
          (
            select coalesce(sum(se.price), 0) from public.subscription_events se
            where se.user_id = r.user_id and se.environment = 'PRODUCTION' and se.price is not null
              and se.type in ('INITIAL_PURCHASE', 'RENEWAL', 'NON_RENEWING_PURCHASE', 'CANCELLATION')
          ) as revenue
        from public.referrals r
        left join auth.users au on au.id = r.user_id
        left join public.subscriptions s on s.user_id = r.user_id
        where r.influencer_id = i.id
        order by r.created_at desc
        limit 200
      ) u
    )
  ) into result
  from public.influencers i
  where i.id = p_id;
  if result is null then
    raise exception 'INFLUENCER_NOT_FOUND' using errcode = 'P0002';
  end if;
  return result;
end $$;

-- Painel: cria (p_id nulo) ou altera um influenciador. O código é conferido
-- aqui: formato, e se já não é de outro.
create function public.admin_save_influencer(
  p_id uuid,
  p_name text,
  p_code text,
  p_handle text default null,
  p_commission numeric default 0,
  p_notes text default null,
  p_active boolean default true
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := public.normalize_referral_code(p_code);
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  perform public.assert_admin();
  if char_length(v_name) not between 2 and 80 then
    raise exception 'INVALID_NAME' using errcode = '22023';
  end if;
  if v_code !~ '^[A-Z0-9]{4,20}$' then
    raise exception 'INVALID_CODE' using errcode = '22023';
  end if;
  if p_commission is null or p_commission < 0 or p_commission > 100 then
    raise exception 'INVALID_COMMISSION' using errcode = '22023';
  end if;
  if exists (select 1 from public.influencers where code = v_code and (p_id is null or id <> p_id)) then
    raise exception 'CODE_TAKEN' using errcode = '23505';
  end if;
  if p_id is null then
    insert into public.influencers (name, code, handle, commission_percent, notes, active)
    values (v_name, v_code, nullif(btrim(p_handle), ''), p_commission, nullif(btrim(p_notes), ''), coalesce(p_active, true))
    returning id into v_id;
  else
    update public.influencers
    set name = v_name, code = v_code, handle = nullif(btrim(p_handle), ''), commission_percent = p_commission,
      notes = nullif(btrim(p_notes), ''), active = coalesce(p_active, true)
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'INFLUENCER_NOT_FOUND' using errcode = 'P0002';
    end if;
  end if;
  return v_id;
end $$;

-- Painel: quem indicou este cliente, para a ficha do cliente.
create function public.admin_user_referral(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return (
    select jsonb_build_object('influencer_id', i.id, 'name', i.name, 'code', i.code, 'source', r.source, 'created_at', r.created_at)
    from public.referrals r
    join public.influencers i on i.id = r.influencer_id
    where r.user_id = p_user
  );
end $$;

revoke all on function
  public.normalize_referral_code(text),
  public.track_referral(text, text, text),
  public.referral_code_valid(text),
  public.redeem_referral_code(text, text),
  public.my_referral_code(),
  public.admin_influencers(integer),
  public.admin_influencer(uuid, integer),
  public.admin_save_influencer(uuid, text, text, text, numeric, text, boolean),
  public.admin_user_referral(uuid)
from public, anon;

grant execute on function
  public.track_referral(text, text, text),
  public.referral_code_valid(text)
to anon, authenticated;

grant execute on function
  public.redeem_referral_code(text, text),
  public.my_referral_code(),
  public.admin_influencers(integer),
  public.admin_influencer(uuid, integer),
  public.admin_save_influencer(uuid, text, text, text, numeric, text, boolean),
  public.admin_user_referral(uuid)
to authenticated;
