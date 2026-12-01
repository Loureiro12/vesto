import { FunctionsHttpError } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ITEM_COLUMNS,
  LIMITS,
  WARDROBE_BUCKET,
  attributesToRow,
  type Availability,
  type GenerateLooksInput,
  type GenerateLooksRequest,
  type GenerateLooksResponse,
  type GenerateTryonResponse,
  type PhotoCheck,
  type TryonPhotoResponse,
  TRYON_CONSENT_VERSION,
  tryonCandidatePath,
  tryonFolder,
  type ItemAttributes,
  type MissingCategory,
  type OutfitType,
  type Slot,
  type WardrobeItemRow,
} from "@vesto/domain";
import { ensureSession, supabase } from "./supabase";

export const IN_FLIGHT = ["UPLOADING", "QUEUED", "PROCESSING"] as const;
const isInFlight = (row: WardrobeItemRow) => (IN_FLIGHT as readonly string[]).includes(row.status);

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

async function invoke<T>(fn: string, body: unknown): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(fn, { body: body as Record<string, unknown> });
  if (!error) return data as T;
  if (error instanceof FunctionsHttpError) {
    const response = error.context as Response;
    const payload = (await response.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
    throw new ApiError(payload?.error?.code ?? "HTTP_ERROR", payload?.error?.message ?? "Erro no servidor.", response.status);
  }
  throw new ApiError("NETWORK", "Sem conexão com o servidor. Verifique a rede e tente de novo.");
}

export const keys = {
  items: ["items"] as const,
  usage: ["usage"] as const,
  generation: (id: string) => ["generation", id] as const,
  signed: (paths: string[]) => ["signed", ...paths] as const,
  looks: ["looks"] as const,
  tryonProfile: ["tryon-profile"] as const,
  previews: (lookId: string) => ["previews", lookId] as const,
  previewUsage: ["preview-usage"] as const,
};

/** Todas as peças do usuário. Faz polling enquanto houver peça em processamento. */
export function useItems() {
  return useQuery({
    queryKey: keys.items,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("wardrobe_items")
        .select(ITEM_COLUMNS)
        .order("created_at")
        .returns<WardrobeItemRow[]>();
      if (error) throw new Error(error.message);
      return data;
    },
    refetchInterval: (query) => (query.state.data?.some(isInFlight) ? 1200 : false),
  });
}

/** URLs assinadas de curta duração para as fotos do bucket privado. */
export function useSignedUrls(paths: (string | null | undefined)[], version = "") {
  const wanted = [...new Set(paths.filter((p): p is string => Boolean(p)))].sort();
  const query = useQuery({
    // `version` força uma URL nova quando o arquivo é trocado no mesmo caminho.
    queryKey: [...keys.signed(wanted), version],
    enabled: wanted.length > 0,
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(WARDROBE_BUCKET).createSignedUrls(wanted, 60 * 60);
      if (error) throw new Error(error.message);
      const urls: Record<string, string> = {};
      for (const entry of data) if (entry.path && entry.signedUrl) urls[entry.path] = entry.signedUrl;
      return urls;
    },
  });
  return query.data ?? {};
}

export async function classify(itemId: string): Promise<void> {
  await invoke("classify-item", { itemId });
}

export function useConfirmItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, attributes }: { id: string; attributes: ItemAttributes }) => {
      const { error } = await supabase
        .from("wardrobe_items")
        .update({ ...attributesToRow(attributes), status: "READY", confirmed_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.items }),
  });
}

export function useSetAvailability() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, availability }: { id: string; availability: Availability }) => {
      const { error } = await supabase.from("wardrobe_items").update({ availability }).eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.items }),
  });
}

export function useDeleteItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (item: Pick<WardrobeItemRow, "id" | "original_path">) => {
      if (item.original_path) await supabase.storage.from(WARDROBE_BUCKET).remove([item.original_path]);
      const { error } = await supabase.from("wardrobe_items").delete().eq("id", item.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.items }),
  });
}

/** Peça cadastrada sem foto: vai direto para a revisão, com os campos vazios. */
export async function createManualItem(): Promise<string> {
  const { data, error } = await supabase
    .from("wardrobe_items")
    .insert({ source: "MANUAL", status: "REVIEW_REQUIRED" })
    .select("id")
    .single<{ id: string }>();
  if (error) throw new Error(itemLimitMessage(error.message));
  return data.id;
}

export function itemLimitMessage(message: string): string {
  return message.includes("ITEM_LIMIT_REACHED") ? `O beta permite até ${LIMITS.items} peças.` : message;
}

/** Gerações bem-sucedidas no mês corrente (o limite é aplicado no backend). */
export function useGenerationUsage() {
  return useQuery({
    queryKey: keys.usage,
    queryFn: async () => {
      const now = new Date();
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
      const { count, error } = await supabase
        .from("look_generations")
        .select("id", { count: "exact", head: true })
        .eq("status", "SUCCEEDED")
        .gte("created_at", monthStart);
      if (error) throw new Error(error.message);
      return { used: count ?? 0, limit: LIMITS.generationsPerMonth };
    },
  });
}

export function useGenerateLooks() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (request: GenerateLooksInput) => invoke<GenerateLooksResponse>("generate-looks", request),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: keys.usage });
      client.invalidateQueries({ queryKey: keys.looks });
    },
  });
}

export type SavedLook = {
  id: string;
  type: OutfitType;
  name: string;
  explanation: string;
  styling_tips: string[];
  favorited: boolean;
  worn_at: string | null;
  look_items: { item_id: string; slot: Slot; position: number }[];
};

export type SavedGeneration = {
  id: string;
  request: GenerateLooksRequest;
  status: "SUCCEEDED" | "MISSING_ITEMS" | "FAILED";
  missing_categories: MissingCategory[];
  slot_options: { category: MissingCategory["category"]; options: number }[];
  limitations: string[];
  looks: SavedLook[];
};

/** A tela do look lê o que foi gravado, não a resposta da função. */
export function useGeneration(id: string) {
  return useQuery({
    queryKey: keys.generation(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("look_generations")
        .select(
          "id,request,status,missing_categories,slot_options,limitations," +
            "looks(id,type,name,explanation,styling_tips,favorited,worn_at,look_items(item_id,slot,position))",
        )
        .eq("id", id)
        .single<SavedGeneration>();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export function useUpdateLook(generationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: { favorited?: boolean; worn_at?: string } }) => {
      const { error } = await supabase.from("looks").update(patch).eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: keys.generation(generationId) });
      client.invalidateQueries({ queryKey: keys.looks });
    },
  });
}

function monthStartIso(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export type LibraryLook = {
  id: string;
  generation_id: string;
  type: OutfitType;
  name: string;
  favorited: boolean;
  worn_at: string | null;
  created_at: string;
  look_generations: { request: GenerateLooksRequest } | null;
  look_items: { item_id: string; slot: Slot; position: number }[];
};

/** Biblioteca de looks (tela 18): todo look gerado fica salvo. */
export function useLooks() {
  return useQuery({
    queryKey: keys.looks,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("looks")
        .select("id,generation_id,type,name,favorited,worn_at,created_at,look_generations(request),look_items(item_id,slot,position)")
        .is("dismissed_at", null)
        .order("created_at", { ascending: false })
        .limit(100)
        .returns<LibraryLook[]>();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

/** Favoritar direto da lista, sem abrir o look. */
export function useToggleFavorite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, favorited }: { id: string; favorited: boolean }) => {
      const { error } = await supabase.from("looks").update({ favorited }).eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.looks }),
  });
}

export type TryonProfile = { photo_path: string | null; consent_at: string | null; updated_at: string };

export function useTryonProfile() {
  return useQuery({
    queryKey: keys.tryonProfile,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tryon_profiles")
        .select("photo_path,consent_at,updated_at")
        .maybeSingle<TryonProfile>();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

/** Envia a foto candidata e pede a verificação (tela 29). */
export async function checkTryonPhoto(bytes: ArrayBuffer, filename?: string | null): Promise<PhotoCheck> {
  const userId = await ensureSession();
  const { error } = await supabase.storage
    .from(WARDROBE_BUCKET)
    .upload(tryonCandidatePath(userId), bytes, { contentType: "image/jpeg", upsert: true });
  if (error) throw new ApiError("UPLOAD", "Não conseguimos enviar a foto. Verifique a conexão e tente de novo.");
  const response = await invoke<TryonPhotoResponse>("tryon-photo", { action: "check", filename: filename ?? undefined });
  return response.check;
}

export function useConfirmTryonPhoto() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => invoke<TryonPhotoResponse>("tryon-photo", { action: "confirm", consentVersion: TRYON_CONSENT_VERSION }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.tryonProfile }),
  });
}

export type Preview = {
  id: string;
  status: "PROCESSING" | "READY" | "FAILED";
  image_path: string | null;
  failure_reason: string | null;
  created_at: string;
};

/** Uma prévia PROCESSING há mais tempo que isto é tratada como perdida. */
export const PREVIEW_TIMEOUT_MS = 3 * 60 * 1000;
export const isStale = (preview: Preview) =>
  preview.status === "PROCESSING" && Date.now() - new Date(preview.created_at).getTime() > PREVIEW_TIMEOUT_MS;

/** Prévia mais recente do look. Faz polling enquanto ela está sendo gerada. */
export function useLatestPreview(lookId: string, expecting: boolean) {
  return useQuery({
    queryKey: keys.previews(lookId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tryon_previews")
        .select("id,status,image_path,failure_reason,created_at")
        .eq("look_id", lookId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle<Preview>();
      if (error) throw new Error(error.message);
      return data;
    },
    refetchInterval: (query) => {
      const preview = query.state.data;
      return expecting || (preview?.status === "PROCESSING" && !isStale(preview)) ? 2000 : false;
    },
  });
}

export function usePreviewUsage() {
  return useQuery({
    queryKey: keys.previewUsage,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("tryon_previews")
        .select("id", { count: "exact", head: true })
        .eq("status", "READY")
        .gte("created_at", monthStartIso());
      if (error) throw new Error(error.message);
      return { used: count ?? 0, limit: LIMITS.previewsPerMonth };
    },
  });
}

export function useGenerateTryon(lookId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => invoke<GenerateTryonResponse>("generate-tryon", { lookId }),
    onSettled: () => {
      client.invalidateQueries({ queryKey: keys.previews(lookId) });
      client.invalidateQueries({ queryKey: keys.previewUsage });
    },
  });
}

/** "Apagar foto e todas as prévias" (tela 32): arquivos e registros. */
export function useDeleteTryonData() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const userId = await ensureSession();
      const storage = supabase.storage.from(WARDROBE_BUCKET);
      const folder = tryonFolder(userId);
      for (const dir of [folder, `${folder}/previews`]) {
        const { data, error } = await storage.list(dir, { limit: 1000 });
        if (error) throw new Error(error.message);
        const files = data.filter((entry) => entry.id !== null).map((entry) => `${dir}/${entry.name}`);
        if (files.length > 0) {
          const { error: removeError } = await storage.remove(files);
          if (removeError) throw new Error(removeError.message);
        }
      }
      const previews = await supabase.from("tryon_previews").delete().eq("user_id", userId);
      if (previews.error) throw new Error(previews.error.message);
      const profile = await supabase.from("tryon_profiles").delete().eq("user_id", userId);
      if (profile.error) throw new Error(profile.error.message);
    },
    onSuccess: () => client.invalidateQueries(),
  });
}
