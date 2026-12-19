-- Planos e cobrança: assinatura (Grátis/Premium), créditos do provador e o
-- registro de uso de IA, que serve para os limites mensais e para o custo.
--
-- O usuário só lê estas tabelas. Quem escreve são as Edge Functions com a
-- chave secreta: assim ninguém se dá Premium nem zera o próprio consumo.
-- Os números dos planos ficam em packages/domain/src/plans.ts.

-- Assinatura em vigor, uma linha por usuário. Atualizada a partir do
-- RevenueCat (aviso do webhook e conferência pedida pelo app após a compra).
create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'FREE' check (plan in ('FREE', 'PREMIUM')),
  status text not null default 'EXPIRED' check (status in ('ACTIVE', 'TRIAL', 'GRACE', 'CANCELLED', 'EXPIRED')),
  product_id text,
  store text,
  -- Fim do período pago (ou do teste). O Premium vale até aqui, mesmo cancelado.
  period_ends_at timestamptz,
  will_renew boolean not null default false,
  sandbox boolean not null default false,
  -- Premium de cortesia dado pelo painel; não depende da loja.
  courtesy_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

alter table public.subscriptions enable row level security;

create policy "own subscription: read" on public.subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;

-- Histórico dos avisos do RevenueCat (compra, renovação, cancelamento...),
-- para o painel. O id do evento evita gravar o mesmo aviso duas vezes.
create table public.subscription_events (
  id text primary key,
  user_id uuid references auth.users (id) on delete set null,
  type text not null,
  product_id text,
  store text,
  environment text,
  price numeric(12, 4),
  currency text,
  event_at timestamptz,
  raw jsonb not null,
  created_at timestamptz not null default now()
);

create index subscription_events_user_idx on public.subscription_events (user_id, created_at desc);
create index subscription_events_created_idx on public.subscription_events (created_at desc);

alter table public.subscription_events enable row level security;
revoke all on public.subscription_events from anon, authenticated;

-- Créditos do provador: cada linha soma ou tira do saldo. A compra entra com
-- o id da transação da loja em ref, o que impede creditar duas vezes.
create table public.tryon_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  delta integer not null check (delta <> 0),
  reason text not null check (reason in ('PURCHASE', 'SPEND', 'REFUND', 'COURTESY')),
  ref text unique,
  created_at timestamptz not null default now()
);

create index tryon_credit_ledger_user_idx on public.tryon_credit_ledger (user_id, created_at desc);

alter table public.tryon_credit_ledger enable row level security;

create policy "own credits: read" on public.tryon_credit_ledger
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.tryon_credit_ledger from anon, authenticated;
grant select on public.tryon_credit_ledger to authenticated;

-- Gasta um crédito, se houver saldo. A trava por usuário impede que dois
-- pedidos simultâneos gastem o mesmo crédito.
create function public.spend_tryon_credit(p_user uuid, p_ref text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  if (select coalesce(sum(delta), 0) from public.tryon_credit_ledger where user_id = p_user) <= 0 then
    return false;
  end if;
  insert into public.tryon_credit_ledger (user_id, delta, reason, ref) values (p_user, -1, 'SPEND', p_ref);
  return true;
end $$;

revoke all on function public.spend_tryon_credit(uuid, text) from public, anon, authenticated;
grant execute on function public.spend_tryon_credit(uuid, text) to service_role;

-- Registro de uso de IA: uma linha por chamada. counted = entra no limite
-- mensal do plano. O custo é estimado na hora da chamada (packages/ai/src/cost.ts).
create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('CLASSIFICATION', 'GENERATION', 'WISH_ANALYSIS', 'STORE_SEARCH', 'WARDROBE_ANALYSIS', 'TRYON')),
  counted boolean not null default true,
  provider text,
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  images integer not null default 0,
  web_searches integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  created_at timestamptz not null default now()
);

create index usage_events_user_kind_idx on public.usage_events (user_id, kind, created_at desc);
create index usage_events_created_idx on public.usage_events (created_at desc);

alter table public.usage_events enable row level security;

create policy "own usage: read" on public.usage_events
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.usage_events from anon, authenticated;
grant select on public.usage_events to authenticated;

-- Plano em vigor de um usuário (mesma regra de effectivePlan em plans.ts).
create function public.current_plan(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (
      select 'PREMIUM'
      from public.subscriptions s
      where s.user_id = p_user
        and (
          (s.plan = 'PREMIUM' and (s.period_ends_at is null or s.period_ends_at > now()))
          or s.courtesy_until > now()
        )
    ),
    'FREE'
  );
$$;

revoke all on function public.current_plan(uuid) from public, anon;
grant execute on function public.current_plan(uuid) to authenticated, service_role;

-- Limite de peças do plano Grátis (PLAN_LIMITS.FREE.items em plans.ts: mude
-- nos dois lugares). O Premium não tem teto de total. Quem já passou do número
-- não perde peças: só não cadastra novas.
create or replace function public.enforce_item_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.current_plan(new.user_id) = 'FREE'
     and (select count(*) from public.wardrobe_items where user_id = new.user_id) >= 25 then
    raise exception 'ITEM_LIMIT_REACHED' using errcode = 'P0001',
      hint = 'O plano Grátis permite até 25 peças.';
  end if;
  return new;
end $$;

drop trigger if exists wardrobe_items_limit on public.wardrobe_items;
create trigger wardrobe_items_limit
  before insert on public.wardrobe_items
  for each row execute function public.enforce_item_limit();

-- Histórico: o que já foi usado entra no registro, para o mês corrente não
-- zerar e o painel ter passado. Custos estimados com os preços de tabela
-- (Haiku US$ 0,10/0,50 e Sonnet US$ 2/10 por milhão de tokens; imagem US$ 0,04).
insert into public.usage_events (user_id, kind, provider, model, input_tokens, output_tokens, images, cost_usd, created_at)
select user_id, 'CLASSIFICATION', ai_provider, ai_model,
  coalesce((ai_usage->>'inputTokens')::int, 0), coalesce((ai_usage->>'outputTokens')::int, 0),
  (cutout_path is not null)::int,
  case when ai_provider = 'fake' then 0 else
    coalesce((ai_usage->>'inputTokens')::numeric, 0) * 0.10 / 1e6
    + coalesce((ai_usage->>'outputTokens')::numeric, 0) * 0.50 / 1e6
    + (cutout_path is not null)::int * 0.04 end,
  classified_at
from public.wardrobe_items
where classified_at is not null;

insert into public.usage_events (user_id, kind, provider, model, input_tokens, output_tokens, cost_usd, created_at)
select user_id, 'GENERATION', ai_provider, ai_model,
  coalesce((ai_usage->>'inputTokens')::int, 0), coalesce((ai_usage->>'outputTokens')::int, 0),
  case when ai_provider = 'fake' then 0 else
    coalesce((ai_usage->>'inputTokens')::numeric, 0) * 2 / 1e6
    + coalesce((ai_usage->>'outputTokens')::numeric, 0) * 10 / 1e6 end,
  created_at
from public.look_generations
where status = 'SUCCEEDED';

insert into public.usage_events (user_id, kind, provider, model, input_tokens, output_tokens, cost_usd, created_at)
select user_id, 'WISH_ANALYSIS', ai_provider, ai_model,
  coalesce((ai_usage->>'inputTokens')::int, 0), coalesce((ai_usage->>'outputTokens')::int, 0),
  case when ai_provider = 'fake' then 0 else
    coalesce((ai_usage->>'inputTokens')::numeric, 0) * 2 / 1e6
    + coalesce((ai_usage->>'outputTokens')::numeric, 0) * 10 / 1e6 end,
  analyzed_at
from public.wishlist_items
where analyzed_at is not null;

-- Buscas em lojas e análises antigas não guardaram os tokens: custo médio estimado.
insert into public.usage_events (user_id, kind, web_searches, cost_usd, created_at)
select user_id, 'STORE_SEARCH', 3, 0.08, created_at from public.store_searches;

insert into public.usage_events (user_id, kind, cost_usd, created_at)
select user_id, 'WARDROBE_ANALYSIS', 0.05, created_at from public.wardrobe_analysis_runs;

insert into public.usage_events (user_id, kind, provider, model, images, cost_usd, created_at)
select user_id, 'TRYON', ai_provider, ai_model, 1,
  case when ai_provider = 'fake' then 0 else 0.04 end, created_at
from public.tryon_previews
where status = 'READY';
