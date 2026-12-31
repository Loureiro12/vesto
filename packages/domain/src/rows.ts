import { catalogItemId } from "./catalog.ts";
import { ItemAttributesSchema, type ItemAttributes, type WardrobeItem } from "./contracts.ts";
import type { Availability, ItemStatus } from "./taxonomy.ts";

/** Linha de public.wardrobe_items como o PostgREST devolve. */
export type WardrobeItemRow = {
  id: string;
  user_id: string;
  status: ItemStatus;
  source: "PHOTO" | "MANUAL";
  availability: Availability;
  original_path: string | null;
  original_filename: string | null;
  cutout_path: string | null;
  thumbnail_path: string | null;
  /** Peça marcada na lista de peças básicas (catalog.ts): a foto de exemplo até a pessoa enviar a dela. */
  catalog_id: string | null;
  failure_reason: string | null;
  name: string | null;
  category: string | null;
  subcategory: string | null;
  color_primary: unknown;
  colors_secondary: unknown;
  pattern: string | null;
  formality_min: number | null;
  formality_max: number | null;
  climates: string[];
  material: string | null;
  material_inferred: boolean;
  fit: string | null;
  fit_inferred: boolean;
  layer: string | null;
  style_affinities: unknown;
  ai_provider: string | null;
  ai_model: string | null;
  classified_at: string | null;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
};

export const ITEM_COLUMNS =
  "id,user_id,status,source,availability,original_path,original_filename,cutout_path,thumbnail_path,catalog_id,failure_reason,name,category,subcategory," +
  "color_primary,colors_secondary,pattern,formality_min,formality_max,climates,material,material_inferred,fit," +
  "fit_inferred,layer,style_affinities,ai_provider,ai_model,classified_at,confirmed_at,created_at,updated_at";

export function attributesToRow(a: ItemAttributes) {
  return {
    name: a.name,
    category: a.category,
    subcategory: a.subcategory,
    color_primary: a.colorPrimary,
    colors_secondary: a.colorsSecondary,
    pattern: a.pattern,
    formality_min: a.formalityMin,
    formality_max: a.formalityMax,
    climates: a.climates,
    material: a.material,
    material_inferred: a.materialInferred,
    fit: a.fit,
    fit_inferred: a.fitInferred,
    layer: a.layer,
    style_affinities: a.styleAffinities,
  };
}

/** Devolve null quando a linha ainda não tem atributos completos e válidos. */
export function rowToAttributes(row: WardrobeItemRow): ItemAttributes | null {
  const parsed = ItemAttributesSchema.safeParse({
    name: row.name,
    category: row.category,
    subcategory: row.subcategory,
    colorPrimary: row.color_primary,
    colorsSecondary: row.colors_secondary,
    pattern: row.pattern,
    formalityMin: row.formality_min,
    formalityMax: row.formality_max,
    climates: row.climates,
    material: row.material,
    materialInferred: row.material_inferred,
    fit: row.fit,
    fitInferred: row.fit_inferred,
    layer: row.layer,
    styleAffinities: row.style_affinities ?? {},
  });
  return parsed.success ? parsed.data : null;
}

export function rowToWardrobeItem(row: WardrobeItemRow): WardrobeItem | null {
  const attributes = rowToAttributes(row);
  return attributes ? { ...attributes, id: row.id, availability: row.availability } : null;
}

export const WARDROBE_BUCKET = "wardrobe";

export function originalPath(userId: string, itemId: string): string {
  return `users/${userId}/wardrobe/${itemId}/original.jpg`;
}

export function cutoutPath(userId: string, itemId: string): string {
  return `users/${userId}/wardrobe/${itemId}/cutout.webp`;
}

/** Foto preparada pelo gerador de imagens: só a peça, em fundo branco. */
export function preparedPath(userId: string, itemId: string): string {
  return `users/${userId}/wardrobe/${itemId}/prepared.jpg`;
}

export function thumbnailPath(userId: string, itemId: string): string {
  return `users/${userId}/wardrobe/${itemId}/thumbnail.webp`;
}

type ItemPaths = Pick<WardrobeItemRow, "original_path" | "cutout_path" | "thumbnail_path"> & Partial<Pick<WardrobeItemRow, "catalog_id">>;

/** A foto de exemplo não está no Storage: vai dentro do app, com este endereço. */
const catalogPhoto = (item: ItemPaths) => (item.catalog_id ? catalogItemId(item.catalog_id) : null);

/** Peça que ainda mostra a foto de exemplo no lugar da foto da pessoa. */
export const isExample = (item: Pick<WardrobeItemRow, "catalog_id" | "original_path">): boolean =>
  item.catalog_id !== null && item.original_path === null;

/** Imagem para grades e listas: a miniatura recortada, ou a original. */
export function thumbnailOf(item: ItemPaths | undefined | null): string | null {
  return item ? (item.thumbnail_path ?? item.original_path ?? catalogPhoto(item)) : null;
}

/** Imagem para telas de detalhe: o recorte sem fundo, ou a original. */
export function cutoutOf(item: ItemPaths | undefined | null): string | null {
  return item ? (item.cutout_path ?? item.original_path ?? catalogPhoto(item)) : null;
}

/** Foto enviada para verificação; só vira a foto em uso depois de confirmada. */
export function tryonCandidatePath(userId: string): string {
  return `users/${userId}/tryon/candidate.jpg`;
}

export function tryonPhotoPath(userId: string): string {
  return `users/${userId}/tryon/person.jpg`;
}

export function tryonPreviewPath(userId: string, previewId: string): string {
  return `users/${userId}/tryon/previews/${previewId}.jpg`;
}

export function tryonFolder(userId: string): string {
  return `users/${userId}/tryon`;
}

export function referencePath(userId: string, referenceId: string): string {
  return `users/${userId}/references/${referenceId}.jpg`;
}

/** Raiz de tudo o que o usuário tem no Storage. */
export function userFolder(userId: string): string {
  return `users/${userId}`;
}
