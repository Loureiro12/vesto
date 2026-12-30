-- Prévia paga com crédito não entra na cota do plano. A função generate-tryon
-- gravava todas com counted = true, e quem comprava créditos e assinava no
-- mesmo mês começava o Premium com menos prévias. A função já grava certo;
-- aqui são corrigidas as que ficaram para trás.
--
-- O uso é gravado logo depois do débito do crédito, na mesma chamada: para cada
-- débito, vale a primeira prévia da mesma conta nos 30 segundos seguintes.
update public.usage_events e
set counted = false
from (
  select distinct on (c.id) u.id
  from public.tryon_credit_ledger c
  join public.usage_events u
    on u.user_id = c.user_id
   and u.kind = 'TRYON'
   and u.created_at >= c.created_at
   and u.created_at < c.created_at + interval '30 seconds'
  where c.reason = 'SPEND'
  order by c.id, u.created_at
) paid
where e.id = paid.id and e.counted;
