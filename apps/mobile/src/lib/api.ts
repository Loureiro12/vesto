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
  type ItemAttributes,
  type MissingCategory,
  type OutfitType,
  type Slot,
  type WardrobeItemRow,
} from "@vesto/domain";
import { supabase } from "./supabase";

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
export function useSignedUrls(paths: (string | null | undefined)[]) {
  const wanted = [...new Set(paths.filter((p): p is string => Boolean(p)))].sort();
  const query = useQuery({
    queryKey: keys.signed(wanted),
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
    onSuccess: () => client.invalidateQueries({ queryKey: keys.usage }),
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
    onSuccess: () => client.invalidateQueries({ queryKey: keys.generation(generationId) }),
  });
}
