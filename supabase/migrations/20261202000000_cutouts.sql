-- Recorte sem fundo e miniatura de cada peça, gerados pelo serviço de imagens.
-- Ficam ao lado da original: users/{userId}/wardrobe/{itemId}/cutout.webp e
-- thumbnail.webp. Nulos quando o recorte falhou: o app mostra a original.
alter table public.wardrobe_items
  add column cutout_path text,
  add column thumbnail_path text;
