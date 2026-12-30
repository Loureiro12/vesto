-- Prévia de degustação (plano Grátis) não gasta a cota mensal do Premium: quem
-- assina começa com todas as prévias do mês. Ela continua com counted = true,
-- porque vale para o total da vida da conta, que é o limite da degustação.
alter table public.usage_events add column trial boolean not null default false;

comment on column public.usage_events.trial is
  'Prévia de degustação do plano Grátis: conta no total da vida da conta, não na cota do mês.';

-- Histórico: as prévias feitas antes de a conta ter Premium. O começo do Premium
-- é a primeira compra avisada pelo RevenueCat ou, sem aviso (cortesia do painel,
-- por exemplo), a criação da assinatura. A linha de quem só comprou créditos não
-- tem produto nem cortesia, e a conta segue como Grátis.
update public.usage_events e
set trial = true
where e.kind = 'TRYON' and e.counted
  and e.created_at < coalesce(
    (
      select min(coalesce(se.event_at, se.created_at))
      from public.subscription_events se
      where se.user_id = e.user_id and se.type = 'INITIAL_PURCHASE'
    ),
    (
      select s.created_at
      from public.subscriptions s
      where s.user_id = e.user_id
        and (s.plan = 'PREMIUM' or s.product_id is not null or s.courtesy_until is not null)
    ),
    'infinity'::timestamptz
  );

-- Painel: o uso do mês segue a mesma regra das Edge Functions.
create or replace function public.admin_user_quota(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  month_start timestamptz := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
begin
  perform public.assert_admin();
  return jsonb_build_object(
    'month_start', month_start,
    'used', (
      select coalesce(jsonb_object_agg(k.kind, k.used), '{}'::jsonb) from (
        select e.kind, count(*) as used
        from public.usage_events e
        where e.user_id = p_user and e.counted and not e.trial and e.created_at >= month_start
        group by e.kind
      ) k
    ),
    'tryon_ever', (
      select count(*) from public.usage_events e
      where e.user_id = p_user and e.counted and e.kind = 'TRYON'
    )
  );
end $$;
