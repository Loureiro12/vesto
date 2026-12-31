-- Alerta por e-mail quando o gerador de imagens para. A situação que o painel
-- mostra e a que dispara o e-mail são a mesma: image_health.
create function public.image_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_success timestamptz;
  v_last public.image_failures;
  v_count integer;
  v_since timestamptz;
  v_tryon integer;
begin
  select greatest(
    (select max(e.created_at) from public.usage_events e where e.images > 0),
    (select max(f.resolved_at) from public.image_failures f)
  ) into v_success;

  select count(*), min(f.created_at), count(*) filter (where f.kind = 'TRYON')
  into v_count, v_since, v_tryon
  from public.image_failures f
  where f.resolved_at is null and f.code <> 'IMAGE_REFUSED'
    and f.last_attempt_at > coalesce(v_success, '-infinity');

  select f.* into v_last
  from public.image_failures f
  where f.resolved_at is null and f.code <> 'IMAGE_REFUSED'
    and f.last_attempt_at > coalesce(v_success, '-infinity')
  order by f.last_attempt_at desc
  limit 1;

  return jsonb_build_object(
    -- Um tropeço isolado do fornecedor não é queda; limite, chave ou falta de configuração são.
    'failing', v_count >= 2 or coalesce(v_last.code in ('IMAGE_RATE_LIMITED', 'IMAGE_AUTH', 'IMAGE_NOT_CONFIGURED'), false),
    'since', v_since,
    'last_success_at', v_success,
    'code', v_last.code,
    'message', v_last.message,
    'last_failure_at', v_last.last_attempt_at,
    'tryon_failures', v_tryon,
    'pending_items', (select count(*) from public.pending_item_images()),
    'pending_users', (select count(distinct p.user_id) from public.pending_item_images() p)
  );
end $$;

revoke all on function public.image_health() from public, anon, authenticated;
grant execute on function public.image_health() to service_role;

create or replace function public.admin_image_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return public.image_health();
end $$;

-- Um registro por e-mail enviado.
create table public.image_alerts (
  id uuid primary key default gen_random_uuid(),
  code text,
  created_at timestamptz not null default now()
);

create index image_alerts_created_idx on public.image_alerts (created_at desc);
alter table public.image_alerts enable row level security;
revoke all on public.image_alerts from anon, authenticated;

-- Decide se cabe um e-mail agora e já o reserva, para pedidos simultâneos não
-- mandarem dois. Um por queda, com lembrete a cada 24 horas enquanto houver
-- falhas; se o serviço oscila, no máximo um por hora. Devolve null quando não cabe.
create function public.claim_image_alert() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_health jsonb;
  v_last timestamptz;
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('image_alerts'));
  v_health := public.image_health();
  if not (v_health ->> 'failing')::boolean then
    return null;
  end if;
  select max(a.created_at) into v_last from public.image_alerts a;
  if v_last > now() - interval '1 hour'
    or (v_last > now() - interval '24 hours' and v_last > coalesce((v_health ->> 'last_success_at')::timestamptz, '-infinity')) then
    return null;
  end if;
  insert into public.image_alerts (code) values (v_health ->> 'code') returning id into v_id;
  return v_health || jsonb_build_object('alert_id', v_id);
end $$;

revoke all on function public.claim_image_alert() from public, anon, authenticated;
grant execute on function public.claim_image_alert() to service_role;
