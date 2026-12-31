-- Peça marcada na lista de peças básicas ("Quais destas você tem?"), sem foto
-- própria: catalog_id diz qual foto de exemplo o app mostra
-- (packages/domain/src/catalog.ts). Quando a pessoa fotografa a dela, a mesma
-- linha ganha original_path, que passa a valer no lugar do exemplo.
alter table public.wardrobe_items
  add column if not exists catalog_id text check (char_length(catalog_id) between 1 and 60);
