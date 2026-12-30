-- Falhas do gerador de imagens. O cadastro da peça segue com a foto original
-- quando a imagem falha, então sem este registro ninguém fica sabendo. Também é
-- o que separa "a imagem falhou" de "a pessoa preferiu a foto original": nos
-- dois casos wardrobe_items.cutout_path fica vazio.
--
-- Peça: uma linha por peça (item_id), resolvida quando a imagem enfim sai.
-- Provador: uma linha por tentativa, sem item_id, só para saber que falhou.
create table public.image_failures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('ITEM', 'TRYON')),
  item_id uuid unique references public.wardrobe_items (id) on delete cascade,
  -- AiErrorCode de packages/ai, ou UNKNOWN.
  code text not null,
  message text check (char_length(message) <= 500),
  created_at timestamptz not null default now(),
  last_attempt_at timestamptz not null default now(),
  -- Reserva da peça enquanto uma chamada de retry-item-images cuida dela.
  claimed_until timestamptz,
  resolved_at timestamptz,
  check ((kind = 'ITEM') = (item_id is not null))
);

create index image_failures_attempt_idx on public.image_failures (last_attempt_at desc);
create index image_failures_open_idx on public.image_failures (created_at) where resolved_at is null and kind = 'ITEM';

-- Só as funções do servidor escrevem e leem; o painel usa admin_image_health.
alter table public.image_failures enable row level security;
revoke all on public.image_failures from anon, authenticated;

-- Peças que ainda esperam a imagem.
create function public.pending_item_images() returns setof public.image_failures
language sql stable security definer set search_path = '' as $$
  select f.*
  from public.image_failures f
  join public.wardrobe_items i on i.id = f.item_id
  where f.kind = 'ITEM' and f.resolved_at is null
    and i.cutout_path is null and i.original_path is not null
    and i.status in ('READY', 'REVIEW_REQUIRED');
$$;

revoke all on function public.pending_item_images() from public, anon, authenticated;
grant execute on function public.pending_item_images() to service_role;

-- Reserva as próximas peças de uma rodada. Cada peça entra uma vez só por
-- rodada (p_run é o início dela), e duas rodadas ao mesmo tempo nunca pegam a
-- mesma peça: cada imagem é cobrada.
create function public.claim_item_images(p_run timestamptz, p_limit integer)
returns table (id uuid, user_id uuid, name text, status text, original_path text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  return query
  with next as (
    select f.id
    from public.image_failures f
    where f.id in (select p.id from public.pending_item_images() p)
      and f.last_attempt_at < p_run
      and (f.claimed_until is null or f.claimed_until < now())
    order by f.created_at
    limit least(greatest(p_limit, 1), 5)
    for update skip locked
  ), claimed as (
    update public.image_failures f
    set last_attempt_at = clock_timestamp(), claimed_until = now() + interval '3 minutes'
    from next
    where f.id = next.id
    returning f.item_id
  )
  select i.id, i.user_id, i.name, i.status::text, i.original_path
  from claimed c
  join public.wardrobe_items i on i.id = c.item_id;
end $$;

revoke all on function public.claim_item_images(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.claim_item_images(timestamptz, integer) to service_role;

-- Painel: o gerador está falhando agora? Quantas peças ficaram sem imagem?
-- IMAGE_REFUSED fica fora da situação do serviço: é recusa de uma foto só.
create function public.admin_image_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_success timestamptz;
  v_last public.image_failures;
  v_count integer;
  v_since timestamptz;
  v_tryon integer;
begin
  perform public.assert_admin();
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

revoke all on function public.admin_image_health() from public, anon;
grant execute on function public.admin_image_health() to authenticated;

-- Peças afetadas antes deste registro existir: desde 25/12/2026, 21h40 de
-- Brasília, o limite mensal de gastos no Google barrou todas as imagens. O uso
-- gravado sem imagem no mesmo instante confirma que foi falha, e não escolha.
insert into public.image_failures (user_id, kind, item_id, code, message, created_at, last_attempt_at)
select i.user_id, 'ITEM', i.id, 'IMAGE_RATE_LIMITED',
  'Your project has exceeded its monthly spending cap. (Registro feito depois, a partir dos logs de 30/12/2026.)',
  i.classified_at, i.classified_at
from public.wardrobe_items i
where i.classified_at >= '2026-12-26 00:40:00+00'
  and i.cutout_path is null and i.original_path is not null
  and i.status in ('READY', 'REVIEW_REQUIRED')
  and exists (
    select 1 from public.usage_events e
    where e.user_id = i.user_id and e.kind = 'CLASSIFICATION' and e.provider <> 'fake' and e.images = 0
      and e.created_at between i.classified_at - interval '10 seconds' and i.classified_at + interval '10 seconds'
  );
