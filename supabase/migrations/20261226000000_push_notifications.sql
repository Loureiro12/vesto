-- Notificações (push), primeira versão: o app registra o aparelho logo na
-- abertura, com ou sem conta, e o painel dispara mensagens por público.
--
-- O envio é feito pela função de borda send-push, que usa o serviço de push do
-- Expo. Nada aqui é lido ou escrito direto pelo app: as tabelas não têm
-- políticas de RLS, só as funções abaixo chegam nelas.

create table public.push_devices (
  -- Token do Expo para este aparelho ("ExponentPushToken[...]").
  token text primary key,
  -- Conta que está usando o aparelho agora; nulo se ninguém entrou.
  user_id uuid references auth.users (id) on delete set null,
  -- Já houve conta neste aparelho: separa "baixou e nunca criou conta" de "saiu da conta".
  had_account boolean not null default false,
  platform text not null check (platform in ('IOS', 'ANDROID')),
  app_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Preenchido quando a Apple ou o Google avisam que o aparelho não recebe mais.
  disabled_at timestamptz,
  last_error text
);

create index push_devices_user_idx on public.push_devices (user_id) where user_id is not null;

alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;

-- Chamado pelo app na abertura e a cada entrada ou saída de conta. Com sessão,
-- liga o aparelho à conta; sem sessão, desliga.
create function public.register_push_device(p_token text, p_platform text, p_app_version text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  -- Sessão anônima não conta como conta criada.
  caller uuid := case when coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then null else auth.uid() end;
begin
  if p_token is null or length(p_token) > 200 or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$' then
    raise exception 'INVALID_TOKEN' using errcode = '22023';
  end if;
  if p_platform not in ('IOS', 'ANDROID') then
    raise exception 'INVALID_PLATFORM' using errcode = '22023';
  end if;
  insert into public.push_devices (token, user_id, had_account, platform, app_version)
  values (p_token, caller, caller is not null, p_platform, left(p_app_version, 40))
  on conflict (token) do update set
    user_id = excluded.user_id,
    had_account = public.push_devices.had_account or excluded.had_account,
    platform = excluded.platform,
    app_version = excluded.app_version,
    updated_at = now(),
    disabled_at = null,
    last_error = null;
end $$;

revoke all on function public.register_push_device(text, text, text) from public;
grant execute on function public.register_push_device(text, text, text) to anon, authenticated;

-- Uma linha por disparo feito no painel.
create table public.push_campaigns (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  title text not null,
  body text not null,
  audience text not null check (audience in ('ALL', 'NO_ACCOUNT', 'ACCOUNT', 'FREE', 'PREMIUM', 'USER')),
  platform text check (platform in ('IOS', 'ANDROID')),
  target_user uuid references auth.users (id) on delete set null,
  -- Aparelhos do público na hora do envio, aceitos pelo Expo e recusados.
  devices integer not null default 0,
  sent integer not null default 0,
  failed integer not null default 0
);

alter table public.push_campaigns enable row level security;
revoke all on public.push_campaigns from anon, authenticated;

-- Recibos a conferir depois do envio: é por eles que a Apple e o Google avisam
-- que um aparelho não recebe mais (app desinstalado, permissão retirada).
create table public.push_tickets (
  receipt_id text primary key,
  campaign_id uuid not null references public.push_campaigns (id) on delete cascade,
  token text not null,
  created_at timestamptz not null default now()
);

alter table public.push_tickets enable row level security;
revoke all on public.push_tickets from anon, authenticated;

-- Aparelhos de um público. Só a função de borda (service role) chama.
create function public.push_targets(p_audience text, p_platform text default null, p_user uuid default null)
returns table (token text, platform text)
language sql stable security definer set search_path = '' as $$
  select d.token, d.platform
  from public.push_devices d
  where d.disabled_at is null
    and (p_platform is null or d.platform = p_platform)
    and case p_audience
      when 'ALL' then true
      when 'NO_ACCOUNT' then d.user_id is null and not d.had_account
      when 'ACCOUNT' then d.user_id is not null
      when 'FREE' then d.user_id is not null and public.current_plan(d.user_id) = 'FREE'
      when 'PREMIUM' then d.user_id is not null and public.current_plan(d.user_id) = 'PREMIUM'
      when 'USER' then p_user is not null and d.user_id = p_user
      else false
    end;
$$;

revoke all on function public.push_targets(text, text, uuid) from public, anon, authenticated;
grant execute on function public.push_targets(text, text, uuid) to service_role;

-- Painel: quantos aparelhos há em cada público, por sistema.
create function public.admin_push_audience(p_user uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform public.assert_admin();
  select coalesce(jsonb_object_agg(a.audience, a.counts), '{}'::jsonb) into result
  from (
    select audience,
      (
        select jsonb_build_object(
          'IOS', count(*) filter (where t.platform = 'IOS'),
          'ANDROID', count(*) filter (where t.platform = 'ANDROID')
        )
        from public.push_targets(audience, null, p_user) t
      ) as counts
    from unnest(array['ALL', 'NO_ACCOUNT', 'ACCOUNT', 'FREE', 'PREMIUM', 'USER']) audience
  ) a;
  return result;
end $$;

-- Painel: últimos disparos.
create function public.admin_push_campaigns(p_limit integer default 30)
returns table (
  id uuid,
  created_at timestamptz,
  created_by_email text,
  title text,
  body text,
  audience text,
  platform text,
  target_user uuid,
  target_email text,
  devices integer,
  sent integer,
  failed integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query
  select c.id, c.created_at, a.email::text, c.title, c.body, c.audience, c.platform,
    c.target_user, t.email::text, c.devices, c.sent, c.failed
  from public.push_campaigns c
  left join auth.users a on a.id = c.created_by
  left join auth.users t on t.id = c.target_user
  order by c.created_at desc
  limit least(greatest(p_limit, 1), 200);
end $$;

revoke all on function public.admin_push_audience(uuid), public.admin_push_campaigns(integer) from public, anon;
grant execute on function public.admin_push_audience(uuid), public.admin_push_campaigns(integer) to authenticated;
