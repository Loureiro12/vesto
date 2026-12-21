-- Faturamento no painel: bruto, líquido estimado e reembolsos por período,
-- com a divisão por tipo de compra, produto e loja, a série no tempo e as
-- últimas transações.
--
-- De onde vêm os números: cada aviso do RevenueCat gravado em
-- public.subscription_events. Só compras reais (environment = 'PRODUCTION').
--   bruto   = o que o cliente pagou (price_in_purchased_currency)
--   líquido = bruto menos a comissão da loja e os impostos que o RevenueCat
--             informa em cada aviso (commission_percentage e tax_percentage).
--             Quando o aviso não traz esses campos, usa takehome_percentage;
--             sem nenhum dos dois, estima 30% de comissão e marca a compra
--             como estimada.
-- Reembolso chega como CANCELLATION com preço negativo e entra descontando.
-- Os dias seguem o horário de Brasília.

create function public.admin_revenue(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  tz constant text := 'America/Sao_Paulo';
  d_to date := coalesce(p_to, (now() at time zone tz)::date);
  d_from date;
  span integer;
  monthly boolean;
  result jsonb;
begin
  perform public.assert_admin();
  d_from := coalesce(
    p_from,
    (
      select min((coalesce(e.event_at, e.created_at) at time zone tz)::date)
      from public.subscription_events e
      where e.environment = 'PRODUCTION' and e.price is not null and e.price <> 0
    ),
    d_to
  );
  if d_from > d_to then
    raise exception 'INVALID_PERIOD' using errcode = '22023';
  end if;
  span := d_to - d_from + 1;
  monthly := span > 92;

  with tx as (
    select
      e.id,
      e.user_id,
      coalesce(e.event_at, e.created_at) as at,
      (coalesce(e.event_at, e.created_at) at time zone tz)::date as day,
      coalesce(e.currency, '?') as currency,
      coalesce(e.product_id, '?') as product_id,
      coalesce(e.store, '?') as store,
      case
        when e.price < 0 then 'REFUND'
        when e.type = 'INITIAL_PURCHASE' then 'NEW'
        when e.type = 'RENEWAL' then 'RENEWAL'
        else 'CREDITS'
      end as kind,
      e.price as gross,
      round(e.price * case
        when jsonb_typeof(e.raw -> 'commission_percentage') = 'number' then
          1 - (e.raw ->> 'commission_percentage')::numeric
            - case when jsonb_typeof(e.raw -> 'tax_percentage') = 'number' then (e.raw ->> 'tax_percentage')::numeric else 0 end
        when jsonb_typeof(e.raw -> 'takehome_percentage') = 'number' then (e.raw ->> 'takehome_percentage')::numeric
        else 0.70
      end, 4) as net,
      jsonb_typeof(e.raw -> 'commission_percentage') is distinct from 'number'
        and jsonb_typeof(e.raw -> 'takehome_percentage') is distinct from 'number' as estimated
    from public.subscription_events e
    where e.environment = 'PRODUCTION' and e.price is not null and e.price <> 0
      and (
        e.type in ('INITIAL_PURCHASE', 'RENEWAL', 'NON_RENEWING_PURCHASE')
        or (e.type = 'CANCELLATION' and e.price < 0)
      )
  ),
  cur as (select * from tx where day between d_from and d_to),
  prev as (select * from tx where day between d_from - span and d_from - 1)
  select jsonb_build_object(
    'from', d_from,
    'to', d_to,
    'granularity', case when monthly then 'month' else 'day' end,
    'totals', (
      select coalesce(jsonb_object_agg(t.currency, to_jsonb(t) - 'currency'), '{}'::jsonb) from (
        select currency,
          sum(gross) filter (where gross > 0) as sales,
          coalesce(-sum(gross) filter (where gross < 0), 0) as refunds,
          sum(gross) as gross,
          sum(net) as net,
          count(*) filter (where gross > 0) as purchases,
          count(*) filter (where gross < 0) as refund_count,
          count(distinct user_id) filter (where gross > 0) as buyers,
          count(*) filter (where estimated) as estimated
        from cur group by currency
      ) t
    ),
    'previous', (
      select coalesce(jsonb_object_agg(t.currency, to_jsonb(t) - 'currency'), '{}'::jsonb) from (
        select currency, sum(gross) as gross, sum(net) as net from prev group by currency
      ) t
    ),
    'by_kind', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.gross desc), '[]'::jsonb) from (
        select currency, kind, count(*) as count, sum(gross) as gross, sum(net) as net from cur group by currency, kind
      ) t
    ),
    'by_product', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.gross desc), '[]'::jsonb) from (
        select currency, product_id, count(*) filter (where gross > 0) as count, sum(gross) as gross, sum(net) as net
        from cur group by currency, product_id
      ) t
    ),
    'by_store', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.gross desc), '[]'::jsonb) from (
        select currency, store, count(*) filter (where gross > 0) as count, sum(gross) as gross, sum(net) as net
        from cur group by currency, store
      ) t
    ),
    'series', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.bucket), '[]'::jsonb) from (
        select currency, to_char(day, case when monthly then 'YYYY-MM' else 'YYYY-MM-DD' end) as bucket,
          sum(gross) as gross, sum(net) as net
        from cur group by 1, 2
      ) t
    ),
    'transactions', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.at desc), '[]'::jsonb) from (
        select c.at, c.user_id, u.email::text as email, c.kind, c.product_id, c.store, c.currency, c.gross, c.net, c.estimated
        from cur c left join auth.users u on u.id = c.user_id
        order by c.at desc
        limit 100
      ) t
    ),
    -- Custo de IA no mesmo período, em dólar, para comparar com o que entrou.
    'ai_cost_usd', (
      select coalesce(sum(ue.cost_usd), 0) from public.usage_events ue
      where (ue.created_at at time zone tz)::date between d_from and d_to
    )
  ) into result;
  return result;
end $$;

revoke all on function public.admin_revenue(date, date) from public, anon, authenticated;
grant execute on function public.admin_revenue(date, date) to authenticated;
