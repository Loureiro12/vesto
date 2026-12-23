-- Painel: quanto o cliente já usou de cada recurso de IA na janela que vale
-- para os limites do plano, para a ficha mostrar o que ainda resta.
--
-- Conta como as Edge Functions contam (supabase/functions/_shared/plan.ts):
-- só as linhas com counted = true, desde o início do mês corrente em UTC. O
-- provador também leva o total da vida da conta, que é o que vale para a
-- degustação do plano Grátis. Os tetos ficam em packages/domain/src/plans.ts
-- e são repetidos no painel (apps/admin/js/app.js).
create function public.admin_user_quota(p_user uuid) returns jsonb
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
        where e.user_id = p_user and e.counted and e.created_at >= month_start
        group by e.kind
      ) k
    ),
    'tryon_ever', (
      select count(*) from public.usage_events e
      where e.user_id = p_user and e.counted and e.kind = 'TRYON'
    )
  );
end $$;

revoke all on function public.admin_user_quota(uuid) from public, anon, authenticated;
grant execute on function public.admin_user_quota(uuid) to authenticated;
