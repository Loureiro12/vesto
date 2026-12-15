-- O limite de 50 peças por usuário está suspenso por enquanto: o gatilho sai e
-- a função fica, para o limite poder voltar sem reescrever a regra.
--
-- Para reativar:
--   create trigger wardrobe_items_limit
--     before insert on public.wardrobe_items
--     for each row execute function public.enforce_item_limit();
-- e voltar LIMITS.items para 50 em packages/domain/src/taxonomy.ts.
drop trigger if exists wardrobe_items_limit on public.wardrobe_items;
