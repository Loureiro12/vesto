-- Look com peça faltando: a tentativa guarda as combinações sugeridas, com as
-- peças do usuário e peças do catálogo do app (packages/domain/src/catalog.ts).
-- Não vão para looks: não é um look que a pessoa possa vestir ainda.
alter table public.look_generations add column suggestions jsonb;

-- Uso de IA das sugestões: limite próprio, fora do limite de gerações.
alter table public.usage_events drop constraint usage_events_kind_check;
alter table public.usage_events add constraint usage_events_kind_check
  check (kind in ('CLASSIFICATION', 'GENERATION', 'WISH_ANALYSIS', 'STORE_SEARCH', 'WARDROBE_ANALYSIS', 'SUGGESTION', 'TRYON'));
