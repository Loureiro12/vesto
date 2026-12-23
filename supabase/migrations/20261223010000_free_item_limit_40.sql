-- O plano Grátis passa a guardar até 40 peças (eram 25). O mesmo número está
-- em PLAN_LIMITS.FREE.items (packages/domain/src/plans.ts) e na cópia do
-- painel (apps/admin/js/app.js): mude nos três lugares.
create or replace function public.enforce_item_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.current_plan(new.user_id) = 'FREE'
     and (select count(*) from public.wardrobe_items where user_id = new.user_id) >= 40 then
    raise exception 'ITEM_LIMIT_REACHED' using errcode = 'P0001',
      hint = 'O plano Grátis permite até 40 peças.';
  end if;
  return new;
end $$;
