import { FunctionsHttpError } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Application from "expo-application";
import { useMemo } from "react";
import { Platform } from "react-native";
import {
  WARDROBE_ANALYSIS_COLUMNS,
  parseWardrobeAnalysis,
  type AnalyzeWardrobeResponse,
  type WardrobeAnalysis,
  type WardrobeAnalysisRow,
  ITEM_COLUMNS,
  PLAN_LIMITS,
  SUBSCRIPTION_COLUMNS,
  USAGE_KINDS,
  effectivePlan,
  monthlyLimit,
  tryonAllowance,
  type PlanUsage,
  type SubscriptionRow,
  type UsageKind,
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
  referencePath,
  type Affinities,
  type AnalyzeReferenceResponse,
  type DismissReason,
  type ReferenceIntent,
  type ReferenceLike,
  tryonFolder,
  type ItemAttributes,
  type MissingCategory,
  type OutfitType,
  type Slot,
  type WardrobeItemRow,
  WISH_COLUMNS,
  WISH_LIMITS,
  originalPath,
  parseWish,
  wishImagePath,
  type AnalyzeWishResponse,
  type FindWishStoresResponse,
  type ParsedWish,
  type WishRow,
  type WishSource,
  AVOID_COLORS,
  catalogPiece,
  computeWishFit,
  firstLookRequest,
  rowToWardrobeItem,
  type SuggestLooksResponse,
  type SuggestedLook,
  type WardrobeItem,
  type FeedbackTopic,
  type ReportReason,
  type ReportTarget,
} from "@vesto/domain";
import { appleAuthorizationCode } from "./auth";
import { ensureAiConsent } from "./ai-consent";
import { openPaywall, planKey } from "./paywall";
import { noteSetback } from "./review";
import { SIGNED_TTL_MS, clearImageCache, entryKey, isCatalogPhoto, lookupSigned, rememberSigned, signedOnDisk, useSignedEpoch } from "./signed";
import { track } from "./analytics";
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

/** Funções que não enviam nada a serviços de IA. */
const WITHOUT_AI = new Set(["delete-account", "sync-subscription"]);

/** Mostra o pedido de permissão, se for a primeira vez, e recusa o envio sem ela. */
export async function requireAiConsent(): Promise<void> {
  const accepted = await ensureAiConsent().catch(() => {
    throw new ApiError("NETWORK", "Sem conexão com o servidor. Verifique a rede e tente de novo.");
  });
  if (!accepted) throw new ApiError("AI_CONSENT_REQUIRED", "Este recurso só funciona com a sua permissão para o envio dos dados.");
}

// Ações que passam pelo servidor e interessam à análise de uso (src/lib/analytics.ts).
const TRACKED: Record<string, string> = {
  "classify-item": "peca_classificada",
  "generate-looks": "look_gerado",
  "suggest-looks": "sugestao_montada",
  "generate-tryon": "previa_gerada",
  "tryon-photo": "foto_provador_enviada",
  "analyze-wish": "desejo_analisado",
  "find-wish-stores": "lojas_buscadas",
  "analyze-wardrobe": "guarda_roupa_analisado",
  "analyze-reference": "referencia_analisada",
  "delete-account": "conta_excluida",
};

async function invoke<T>(fn: string, body: unknown): Promise<T> {
  if (!WITHOUT_AI.has(fn)) await requireAiConsent();
  const event = TRACKED[fn];
  // O código do erro mostra, por exemplo, quantas pessoas batem no limite do plano.
  const fail = (error: ApiError): never => {
    noteSetback();
    if (event) track("acao_falhou", { acao: event, codigo: error.code });
    throw error;
  };
  const { data, error } = await supabase.functions.invoke<T>(fn, { body: body as Record<string, unknown> });
  if (!error) {
    if (event) track(event);
    return data as T;
  }
  if (error instanceof FunctionsHttpError) {
    const response = error.context as Response;
    const payload = (await response.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
    return fail(new ApiError(payload?.error?.code ?? "HTTP_ERROR", payload?.error?.message ?? "Erro no servidor.", response.status));
  }
  return fail(new ApiError("NETWORK", "Sem conexão com o servidor. Verifique a rede e tente de novo."));
}

export const keys = {
  items: ["items"] as const,
  /** Plano, uso do mês e créditos: uma consulta só, da qual saem os quatro medidores abaixo. */
  plan: planKey,
  usage: ["plan"] as const,
  generation: (id: string) => ["generation", id] as const,
  signed: (paths: string[]) => ["signed", ...paths] as const,
  looks: ["looks"] as const,
  tryonProfile: ["tryon-profile"] as const,
  previews: (lookId: string) => ["previews", lookId] as const,
  previewUsage: ["plan"] as const,
  categories: ["categories"] as const,
  references: ["references"] as const,
  wishes: ["wishes"] as const,
  storeUsage: ["plan"] as const,
  wardrobeAnalysis: ["wardrobe-analysis"] as const,
  analysisUsage: ["plan"] as const,
};

/** Todas as peças do usuário. Faz polling enquanto houver peça em processamento. */
export async function fetchItems(): Promise<WardrobeItemRow[]> {
  const { data, error } = await supabase.from("wardrobe_items").select(ITEM_COLUMNS).order("created_at").returns<WardrobeItemRow[]>();
  if (error) throw new Error(error.message);
  return data;
}

export function useItems() {
  return useQuery({
    queryKey: keys.items,
    queryFn: fetchItems,
    refetchInterval: (query) => (query.state.data?.some(isInFlight) ? 1200 : false),
  });
}

// Ao sair da conta (ou apagá-la), as fotos guardadas no aparelho também saem.
supabase.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") void clearImageCache();
});

/** Versão da imagem de cada peça: muda quando a foto é reprocessada no mesmo caminho. */
const versionsByRows = new WeakMap<WardrobeItemRow[], Map<string, string>>();
function itemImageVersions(rows: WardrobeItemRow[] | undefined): Map<string, string> | undefined {
  if (!rows) return undefined;
  let versions = versionsByRows.get(rows);
  if (!versions) {
    versions = new Map();
    for (const row of rows) {
      // A foto que trocou a de exemplo pode ser refeita no mesmo caminho.
      const original = row.catalog_id ? row.original_path : null;
      for (const path of [row.cutout_path, row.thumbnail_path, original]) if (path && row.classified_at) versions.set(path, row.classified_at);
    }
    versionsByRows.set(rows, versions);
  }
  return versions;
}

/**
 * Endereços das fotos do bucket privado, por caminho. O endereço guardado no
 * aparelho aparece na hora; um novo só é pedido para a foto que ainda não
 * está no cache em disco (ver signed.ts). Sem rede, o que já foi visto abre.
 */
export function useSignedUrls(paths: (string | null | undefined)[], version = "") {
  const epoch = useSignedEpoch();
  const versions = itemImageVersions(useItems().data);
  const all = [...new Set(paths.filter((p): p is string => Boolean(p)))].sort();
  // As fotos de exemplo vão dentro do app: o "endereço" delas é o próprio caminho.
  const wanted = all.filter((path) => !isCatalogPhoto(path));
  const examples = all.filter(isCatalogPhoto);
  // `version` (ou a data de processamento da peça) troca a chave quando o arquivo muda no mesmo caminho.
  const keyed = wanted.map((path) => ({ path, key: entryKey(path, version || versions?.get(path) || "") }));
  const unsettled = epoch === 0 ? [] : keyed.filter(({ key }) => !lookupSigned(key)?.settled);
  const query = useQuery({
    queryKey: keys.signed(unsettled.map(({ key }) => key)),
    enabled: unsettled.length > 0,
    // Roda mesmo sem rede: conferir o que já está em disco não depende dela.
    networkMode: "always",
    staleTime: SIGNED_TTL_MS,
    queryFn: async () => {
      const missing: typeof unsettled = [];
      await Promise.all(
        unsettled.map(async (entry) => {
          // Endereço vencido com a foto em disco: nada a pedir.
          if (lookupSigned(entry.key) && (await signedOnDisk(entry.key))) return;
          missing.push(entry);
        }),
      );
      if (missing.length > 0) {
        const { data, error } = await supabase.storage.from(WARDROBE_BUCKET).createSignedUrls(missing.map(({ path }) => path), 60 * 60);
        if (error) throw new Error(error.message);
        const keyOf = new Map(missing.map(({ path, key }) => [path, key]));
        for (const entry of data) {
          const key = entry.path ? keyOf.get(entry.path) : undefined;
          if (key && entry.signedUrl) rememberSigned(key, entry.signedUrl);
        }
      }
      return missing.length;
    },
  });
  const wantedKey = [...examples, ...keyed.map(({ key }) => key)].join("|");
  const unsettledKey = unsettled.map(({ key }) => key).join("|");
  // Recalcula quando a lista muda ou quando chegam endereços. Depende do que
  // ainda falta, e não só do horário da busca: assim que os endereços chegam,
  // a consulta troca de chave e o horário dela volta a zero.
  return useMemo(() => {
    const urls: Record<string, string> = Object.fromEntries(examples.map((path) => [path, path]));
    for (const { path, key } of keyed) {
      const url = lookupSigned(key)?.url;
      if (url) urls[path] = url;
    }
    return urls;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedKey, unsettledKey, epoch, query.dataUpdatedAt, query.errorUpdatedAt]);
}

export async function classify(itemId: string): Promise<void> {
  await invoke("classify-item", { itemId });
}

export function useConfirmItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, attributes }: { id: string; attributes: ItemAttributes }) => {
      const confirmedAt = new Date().toISOString();
      const { error } = await supabase
        .from("wardrobe_items")
        .update({ ...attributesToRow(attributes), status: "READY", confirmed_at: confirmedAt })
        .eq("id", id);
      if (error) throw new Error(error.message);
      return confirmedAt;
    },
    onSuccess: (confirmedAt, { id, attributes }) => {
      // A lista local já recebe o que foi gravado, para a tela avançar sem
      // esperar o servidor devolver todas as peças de novo; a conferência com
      // o servidor segue em segundo plano.
      client.setQueryData<WardrobeItemRow[]>(keys.items, (rows) =>
        rows?.map((row) =>
          row.id === id ? { ...row, ...attributesToRow(attributes), status: "READY", confirmed_at: confirmedAt } : row,
        ),
      );
      void client.invalidateQueries({ queryKey: keys.items });
    },
  });
}

/**
 * "Descartar" a foto que ia trocar a de exemplo: a peça volta a ser a do
 * catálogo, em vez de sair do guarda-roupa e dos looks.
 */
export function useRestoreExample() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (item: Pick<WardrobeItemRow, "id" | "catalog_id" | "original_path" | "cutout_path" | "thumbnail_path">) => {
      const piece = catalogPiece(item.catalog_id);
      if (!piece) throw new Error("Esta peça não tem foto de exemplo.");
      const { error } = await supabase
        .from("wardrobe_items")
        .update({ ...attributesToRow(piece.attributes), status: "READY", failure_reason: null, original_path: null, cutout_path: null, thumbnail_path: null })
        .eq("id", item.id);
      if (error) throw new Error(error.message);
      const files = [...new Set([item.original_path, item.cutout_path, item.thumbnail_path])].filter((p): p is string => Boolean(p));
      if (files.length > 0) await supabase.storage.from(WARDROBE_BUCKET).remove(files);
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
    mutationFn: async (item: Pick<WardrobeItemRow, "id" | "original_path" | "cutout_path" | "thumbnail_path">) => {
      const files = [...new Set([item.original_path, item.cutout_path, item.thumbnail_path])].filter((p): p is string => Boolean(p));
      if (files.length > 0) await supabase.storage.from(WARDROBE_BUCKET).remove(files);
      const { error } = await supabase.from("wardrobe_items").delete().eq("id", item.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.items }),
  });
}

/**
 * "Tentar de novo" de uma peça que falhou: refaz a chamada de processamento
 * com a foto que já foi enviada, sem pedir outra. Só serve para peças que têm
 * `original_path`; se o envio da foto é que falhou, não há o que reprocessar.
 */
export function useRetryItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (item: Pick<WardrobeItemRow, "id">) => {
      // Mostra "Processando" na hora; a função grava o estado real em seguida.
      client.setQueryData<WardrobeItemRow[]>(keys.items, (rows) =>
        rows?.map((row) => (row.id === item.id ? { ...row, status: "PROCESSING", failure_reason: null } : row)),
      );
      try {
        await classify(item.id);
      } catch (error) {
        // A função grava FAILED quando a falha acontece nela. Se a chamada nem
        // chegou lá (sem rede), a peça não pode ficar presa em andamento.
        const { data } = await supabase.from("wardrobe_items").select("status").eq("id", item.id).maybeSingle();
        if (data?.status === "QUEUED" || data?.status === "PROCESSING") {
          await supabase
            .from("wardrobe_items")
            .update({
              status: "FAILED",
              failure_reason:
                error instanceof ApiError && error.code === "CLASSIFICATION_LIMIT_REACHED"
                  ? error.message
                  : "Não conseguimos processar a foto agora. Tente de novo.",
            })
            .eq("id", item.id);
        }
        throw error;
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: keys.items }),
  });
}

/**
 * "Usar a foto original": descarta a imagem preparada quando ela não ficou
 * fiel à peça. A original nunca é apagada pela preparação.
 */
export function useRevertItemImage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (item: Pick<WardrobeItemRow, "id" | "cutout_path" | "thumbnail_path">) => {
      const { error } = await supabase.from("wardrobe_items").update({ cutout_path: null, thumbnail_path: null }).eq("id", item.id);
      if (error) throw new Error(error.message);
      const files = [...new Set([item.cutout_path, item.thumbnail_path])].filter((p): p is string => Boolean(p));
      if (files.length > 0) await supabase.storage.from(WARDROBE_BUCKET).remove(files);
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
  return message.includes("ITEM_LIMIT_REACHED") ? "Você chegou ao limite de peças." : message;
}

/**
 * Plano em vigor, uso do mês, peças e créditos do provador. Os limites são
 * aplicados no backend; aqui é só o retrato para as telas.
 */
export function usePlanUsage() {
  return useQuery({
    queryKey: keys.plan,
    // O uso do mês muda no servidor a cada recurso de IA usado: confere com mais frequência.
    staleTime: 15_000,
    queryFn: async (): Promise<PlanUsage> => {
      const [subscription, events, tryonEver, ledger, items] = await Promise.all([
        supabase.from("subscriptions").select(SUBSCRIPTION_COLUMNS).maybeSingle<SubscriptionRow>(),
        supabase.from("usage_events").select("kind").eq("counted", true).eq("trial", false).gte("created_at", monthStartIso()).returns<{ kind: UsageKind }[]>(),
        supabase.from("usage_events").select("id", { count: "exact", head: true }).eq("counted", true).eq("kind", "TRYON"),
        supabase.from("tryon_credit_ledger").select("delta").returns<{ delta: number }[]>(),
        supabase.from("wardrobe_items").select("id", { count: "exact", head: true }),
      ]);
      const failed = [subscription, events, tryonEver, ledger, items].find((r) => r.error);
      if (failed?.error) throw new Error(failed.error.message);
      const plan = effectivePlan(subscription.data);
      const used = Object.fromEntries(USAGE_KINDS.map((kind) => [kind, 0])) as Record<UsageKind, number>;
      for (const event of events.data ?? []) used[event.kind] += 1;
      return {
        plan,
        subscription: subscription.data,
        limits: PLAN_LIMITS[plan],
        used,
        items: items.count ?? 0,
        tryon: tryonAllowance(plan, {
          usedThisMonth: used.TRYON,
          usedEver: tryonEver.count ?? 0,
          credits: (ledger.data ?? []).reduce((sum, row) => sum + row.delta, 0),
        }),
      };
    },
  });
}

function useQuota(kind: Exclude<UsageKind, "TRYON">) {
  const query = usePlanUsage();
  const data = query.data ? { used: query.data.used[kind], limit: monthlyLimit(query.data.plan, kind), plan: query.data.plan } : undefined;
  return { ...query, data };
}

/** Gerações bem-sucedidas no mês corrente contra o limite do plano. */
export const useGenerationUsage = () => useQuota("GENERATION");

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

/**
 * Primeiro look: guarda as peças marcadas na lista (já prontas, com a foto de
 * exemplo) e pede o look com elas. Pode ser repetido depois de um erro: as
 * peças que já entraram não entram de novo.
 */
export function useFirstLook() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ catalogIds, routines, now }: { catalogIds: string[]; routines: readonly string[]; now: Parameters<typeof firstLookRequest>[2] }) => {
      await ensureSession();
      const saved = new Set((await fetchItems()).map((row) => row.catalog_id));
      const rows = catalogIds.flatMap((id) => {
        const piece = catalogPiece(id);
        if (!piece || saved.has(id)) return [];
        return [{ ...attributesToRow(piece.attributes), source: "MANUAL", status: "READY", catalog_id: id, confirmed_at: new Date().toISOString() }];
      });
      if (rows.length > 0) {
        const { error } = await supabase.from("wardrobe_items").insert(rows);
        if (error) throw new Error(itemLimitMessage(error.message));
        track("pecas_marcadas", { total: rows.length });
      }
      const items = await fetchItems();
      client.setQueryData(keys.items, items);
      const ready = items
        .filter((row) => row.status === "READY")
        .map(rowToWardrobeItem)
        .filter((item): item is WardrobeItem => item !== null);
      const request = firstLookRequest(ready, routines, now);
      return { request, response: await invoke<GenerateLooksResponse>("generate-looks", request) };
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: keys.items });
      void client.invalidateQueries({ queryKey: keys.plan });
      void client.invalidateQueries({ queryKey: keys.looks });
    },
  });
}

/** Já existe alguma prévia de look na pessoa? Atualiza junto com o uso do plano. */
export function useHasPreview() {
  return useQuery({
    queryKey: [...keys.plan, "has-preview"],
    queryFn: async () => {
      const { count, error } = await supabase.from("tryon_previews").select("id", { count: "exact", head: true }).eq("status", "READY");
      if (error) throw new Error(error.message);
      return (count ?? 0) > 0;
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
  dismissed_at: string | null;
  look_items: { item_id: string; slot: Slot; position: number }[];
  look_category_links: { category_id: string }[];
};

export type SavedGeneration = {
  id: string;
  request: GenerateLooksRequest;
  status: "SUCCEEDED" | "MISSING_ITEMS" | "FAILED";
  missing_categories: MissingCategory[];
  slot_options: { category: MissingCategory["category"]; options: number }[];
  limitations: string[];
  /** Combinações com peças do catálogo, quando faltou peça (parseSuggestions). */
  suggestions: unknown;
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
          "id,request,status,missing_categories,slot_options,limitations,suggestions," +
            "looks(id,type,name,explanation,styling_tips,favorited,worn_at,dismissed_at," +
            "look_items(item_id,slot,position),look_category_links(category_id))",
        )
        .eq("id", id)
        .single<SavedGeneration>();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

/** Look com peça faltando: completa com peças do catálogo. Não gasta geração. */
export function useSuggestLooks(generationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => invoke<SuggestLooksResponse>("suggest-looks", { generationId }),
    onSuccess: ({ looks }) =>
      client.setQueryData<SavedGeneration>(keys.generation(generationId), (saved) => saved && { ...saved, suggestions: looks }),
  });
}

/** "Trocar a sugestão": a tela muda na hora e a escolha fica gravada. */
export function useSaveSuggestions(generationId: string) {
  const client = useQueryClient();
  const key = keys.generation(generationId);
  return useMutation({
    mutationFn: async (looks: SuggestedLook[]) => {
      const { error } = await supabase.from("look_generations").update({ suggestions: looks }).eq("id", generationId);
      if (error) throw new Error("Não foi possível guardar a troca. Verifique a conexão e tente de novo.");
    },
    onMutate: (looks) => client.setQueryData<SavedGeneration>(key, (saved) => saved && { ...saved, suggestions: looks }),
    onError: () => client.invalidateQueries({ queryKey: key }),
  });
}

export function useUpdateLook(generationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: { favorited?: boolean; worn_at?: string } }) => {
      const { error } = await supabase.from("looks").update(patch).eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: (_data, { patch }) => {
      if (patch.worn_at) track("look_usado");
      if (patch.favorited) track("look_favoritado");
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
  dismissed_at: string | null;
  created_at: string;
  look_category_links: { category_id: string }[];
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
        .select(
          "id,generation_id,type,name,favorited,worn_at,dismissed_at,created_at,look_generations(request)," +
            "look_items(item_id,slot,position),look_category_links(category_id)",
        )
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
    onSuccess: (_data, { favorited }) => {
      if (favorited) track("look_favoritado");
      return client.invalidateQueries({ queryKey: keys.looks });
    },
  });
}

export type TryonProfile = {
  photo_path: string | null;
  consent_at: string | null;
  updated_at: string;
  auto_preview: boolean;
  height_cm: number | null;
  weight_kg: number | null;
  shirt_size: string | null;
  pants_size: string | null;
  shoe_size: string | null;
};

export function useTryonProfile() {
  return useQuery({
    queryKey: keys.tryonProfile,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tryon_profiles")
        .select("photo_path,consent_at,updated_at,auto_preview,height_cm,weight_kg,shirt_size,pants_size,shoe_size")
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

/**
 * Prévias do provador incluídas no plano (cota do mês no Premium, degustação
 * no Grátis) e créditos comprados.
 */
export function usePreviewUsage() {
  const query = usePlanUsage();
  const data = query.data
    ? { ...query.data.tryon.included, credits: query.data.tryon.credits, allowed: query.data.tryon.allowed, source: query.data.tryon.source, plan: query.data.plan }
    : undefined;
  return { ...query, data };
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
    // A foto de corpo e as prévias também saem do cache de imagens do aparelho.
    onSuccess: () => clearImageCache().then(() => client.invalidateQueries()),
  });
}

export const isNetworkError = (error: unknown) => error instanceof ApiError && error.code === "NETWORK";

/** Medidas e prévia automática (tela 32). Cria a linha se ainda não existir. */
export function useUpdateTryonSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<Omit<TryonProfile, "photo_path" | "consent_at" | "updated_at">>) => {
      const userId = await ensureSession();
      const { error } = await supabase.from("tryon_profiles").upsert({ user_id: userId, ...patch });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.tryonProfile }),
  });
}

export type Category = { id: string; name: string };

export function useCategories() {
  return useQuery({
    queryKey: keys.categories,
    queryFn: async () => {
      const { data, error } = await supabase.from("look_categories").select("id,name").order("created_at").returns<Category[]>();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export function useCreateCategory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const { data, error } = await supabase.from("look_categories").insert({ name: name.trim() }).select("id,name").single<Category>();
      if (error) {
        if (error.code === "23505") throw new Error("Você já tem uma categoria com este nome.");
        if (error.message.includes("CATEGORY_LIMIT_REACHED")) throw new Error("Você chegou ao limite de 20 categorias.");
        throw new Error("Não foi possível criar a categoria.");
      }
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.categories }),
  });
}

function invalidateLooks(client: ReturnType<typeof useQueryClient>, generationId?: string) {
  client.invalidateQueries({ queryKey: keys.looks });
  if (generationId) client.invalidateQueries({ queryKey: keys.generation(generationId) });
}

/** "Salvar" do painel Categorizar (tela 21): troca o conjunto de categorias do look. */
export function useSetLookCategories(generationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ lookId, categoryIds }: { lookId: string; categoryIds: string[] }) => {
      const removal = await supabase.from("look_category_links").delete().eq("look_id", lookId);
      if (removal.error) throw new Error(removal.error.message);
      if (categoryIds.length === 0) return;
      const { error } = await supabase
        .from("look_category_links")
        .insert(categoryIds.map((category_id) => ({ look_id: lookId, category_id })));
      if (error) throw new Error(error.message);
    },
    onSuccess: () => invalidateLooks(client, generationId),
  });
}

/** Descartar não apaga: o look vai para Descartados, com o motivo. */
export function useDismissLook(generationId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reasons }: { id: string; reasons: DismissReason[] }) => {
      const { error } = await supabase
        .from("looks")
        .update({ dismissed_at: new Date().toISOString(), dismiss_reasons: reasons })
        .eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => invalidateLooks(client, generationId),
  });
}

export function useRestoreLook() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("looks").update({ dismissed_at: null, dismiss_reasons: [] }).eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => invalidateLooks(client),
  });
}

export type StyleReference = {
  id: string;
  image_path: string | null;
  status: "PROCESSING" | "READY" | "FAILED";
  failure_reason: string | null;
  traits: string[];
  style_affinities: Affinities;
  intent: ReferenceIntent;
  created_at: string;
};

export const REFERENCE_LIMIT = 12;

export function useReferences() {
  return useQuery({
    queryKey: keys.references,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("style_references")
        .select("id,image_path,status,failure_reason,traits,style_affinities,intent,created_at")
        .order("created_at", { ascending: false })
        .returns<StyleReference[]>();
      if (error) throw new Error(error.message);
      return data;
    },
    refetchInterval: (query) => (query.state.data?.some((r) => r.status === "PROCESSING") ? 2000 : false),
  });
}

/** Envia a imagem e pede a análise (tela 34). A grade acompanha por polling. */
export function useAddReference() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { bytes: ArrayBuffer; liked: ReferenceLike[]; intent: ReferenceIntent; filename?: string | null }) => {
      const userId = await ensureSession();
      const { data, error } = await supabase
        .from("style_references")
        .insert({ liked: input.liked, intent: input.intent })
        .select("id")
        .single<{ id: string }>();
      if (error) {
        throw new Error(
          error.message.includes("REFERENCE_LIMIT_REACHED")
            ? `Você chegou ao limite de ${REFERENCE_LIMIT} referências. Apague uma para adicionar outra.`
            : "Não foi possível adicionar a referência.",
        );
      }
      const path = referencePath(userId, data.id);
      const upload = await supabase.storage.from(WARDROBE_BUCKET).upload(path, input.bytes, { contentType: "image/jpeg", upsert: true });
      if (upload.error) {
        await supabase.from("style_references").delete().eq("id", data.id);
        throw new Error("Não conseguimos enviar a imagem. Verifique a conexão e tente de novo.");
      }
      await supabase.from("style_references").update({ image_path: path }).eq("id", data.id);
      await client.invalidateQueries({ queryKey: keys.references });
      // A função grava READY ou FAILED; um erro de rede aqui deixaria PROCESSING.
      try {
        await invoke<AnalyzeReferenceResponse>("analyze-reference", { referenceId: data.id, filename: input.filename ?? undefined });
      } catch {
        await supabase
          .from("style_references")
          .update({ status: "FAILED", failure_reason: "Não conseguimos analisar esta imagem agora." })
          .eq("id", data.id)
          .eq("status", "PROCESSING");
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: keys.references }),
  });
}

export function useDeleteReference() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (reference: Pick<StyleReference, "id" | "image_path">) => {
      if (reference.image_path) await supabase.storage.from(WARDROBE_BUCKET).remove([reference.image_path]);
      const { error } = await supabase.from("style_references").delete().eq("id", reference.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.references }),
  });
}

/** Excluir conta e fotos: o backend apaga o Storage e o usuário; as tabelas saem em cascata. */
export async function deleteAccount(): Promise<void> {
  // Quem entrou com a Apple confirma de novo, para o servidor revogar o acesso.
  const code = await appleAuthorizationCode();
  await invoke("delete-account", { confirm: "EXCLUIR", ...(code ? { appleAuthorizationCode: code } : {}) });
}

/**
 * Compras: pede ao servidor para conferir a assinatura e os créditos no
 * RevenueCat e atualiza o plano na tela. `action` devolve false quando a
 * pessoa desistiu na tela da loja.
 */
export function usePurchase() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (action: () => Promise<boolean | void>): Promise<boolean> => {
      if ((await action()) === false) {
        track("compra_desistida");
        return false;
      }
      track("compra_concluida");
      await invoke("sync-subscription", {});
      return true;
    },
    onSettled: () => client.invalidateQueries({ queryKey: keys.plan }),
  });
}

export function useReportContent() {
  return useMutation({
    mutationFn: async (input: { target: ReportTarget; targetId: string; reason: ReportReason; details: string }) => {
      const { error } = await supabase
        .from("content_reports")
        .insert({ target_type: input.target, target_id: input.targetId, reason: input.reason, details: input.details.trim() || null });
      if (error) throw new Error("Não foi possível enviar. Verifique a conexão e tente de novo.");
    },
  });
}

export function useSendFeedback() {
  return useMutation({
    mutationFn: async ({ topic, message }: { topic: FeedbackTopic; message: string }) => {
      const { error } = await supabase.from("app_feedback").insert({
        topic,
        message: message.trim(),
        platform: Platform.OS === "ios" ? "IOS" : "ANDROID",
        app_version: Application.nativeApplicationVersion,
      });
      if (error) throw new Error("Não foi possível enviar. Verifique a conexão e tente de novo.");
      track("sugestao_enviada", { assunto: topic });
    },
  });
}

/** Desejo com os campos de análise já lidos e validados. */
export type Wish = WishRow & ParsedWish;

/** Uma análise ou busca em andamento há mais tempo que isto é tratada como perdida. */
const WISH_TIMEOUT_MS = 3 * 60 * 1000;
const recent = (wish: Pick<WishRow, "updated_at">) => Date.now() - new Date(wish.updated_at).getTime() < WISH_TIMEOUT_MS;
export const isAnalyzing = (wish: Pick<WishRow, "status" | "updated_at">) => wish.status === "PROCESSING" && recent(wish);
export const isSearchingStores = (wish: Pick<WishRow, "stores_status" | "updated_at">) => wish.stores_status === "SEARCHING" && recent(wish);

/** Lista de desejos. Faz polling enquanto houver análise ou busca em andamento. */
export function useWishes() {
  return useQuery({
    queryKey: keys.wishes,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("wishlist_items")
        .select(WISH_COLUMNS)
        .order("created_at", { ascending: false })
        .returns<WishRow[]>();
      if (error) throw new Error(error.message);
      return data.map((row): Wish => ({ ...row, ...parseWish(row) }));
    },
    refetchInterval: (query) => (query.state.data?.some((w) => isAnalyzing(w) || isSearchingStores(w)) ? 2000 : false),
  });
}

/** Pede a análise. A função grava READY ou FAILED; se a chamada nem chegou lá, o desejo não fica preso. */
async function analyzeWish(wishId: string): Promise<void> {
  try {
    await invoke<AnalyzeWishResponse>("analyze-wish", { wishId });
  } catch (error) {
    const limited = error instanceof ApiError && error.code === "WISH_ANALYSIS_LIMIT_REACHED";
    if (limited) openPaywall({ name: "limit", kind: "WISH_ANALYSIS" });
    await supabase
      .from("wishlist_items")
      .update({ status: "FAILED", failure_reason: limited ? error.message : "Não conseguimos analisar esta peça agora. Tente de novo." })
      .eq("id", wishId)
      .eq("status", "PROCESSING");
  }
}

export type NewWish = {
  /** Foto já normalizada (JPEG), quando houver. */
  bytes?: ArrayBuffer;
  filename?: string | null;
  description?: string;
  productUrl?: string;
};

/** Cria o desejo, envia a foto e dispara a análise em segundo plano. Devolve o id para abrir o detalhe. */
export function useAddWish() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: NewWish) => {
      const userId = await ensureSession();
      const source: WishSource = input.bytes ? "PHOTO" : input.productUrl ? "LINK" : "TEXT";
      const { data, error } = await supabase
        .from("wishlist_items")
        .insert({
          source,
          description: input.description || null,
          product_url: input.productUrl || null,
          original_filename: input.filename ?? null,
        })
        .select("id")
        .single<{ id: string }>();
      if (error) {
        throw new Error(
          error.message.includes("WISHLIST_LIMIT_REACHED")
            ? `Sua lista chegou ao limite de ${WISH_LIMITS.items} peças. Remova uma para adicionar outra.`
            : "Não foi possível salvar o desejo. Verifique a conexão e tente de novo.",
        );
      }
      if (input.bytes) {
        const path = wishImagePath(userId, data.id);
        const upload = await supabase.storage.from(WARDROBE_BUCKET).upload(path, input.bytes, { contentType: "image/jpeg", upsert: true });
        if (upload.error) {
          await supabase.from("wishlist_items").delete().eq("id", data.id);
          throw new Error("Não conseguimos enviar a foto. Verifique a conexão e tente de novo.");
        }
        await supabase.from("wishlist_items").update({ image_path: path }).eq("id", data.id);
      }
      await client.invalidateQueries({ queryKey: keys.wishes });
      void analyzeWish(data.id).finally(() => {
        void client.invalidateQueries({ queryKey: keys.wishes });
        void client.invalidateQueries({ queryKey: keys.plan });
      });
      return data.id;
    },
  });
}

/**
 * "Quero comprar" de uma peça sugerida. A ficha dela já é conhecida, então o
 * desejo nasce pronto, com as medidas feitas aqui, sem gastar uma análise. O
 * parecer da IA continua disponível no detalhe. Devolve os ids, na ordem.
 */
export function useAddCatalogWishes() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (catalogIds: string[]): Promise<string[]> => {
      const [items, profile, wishes] = await Promise.all([
        supabase.from("wardrobe_items").select(ITEM_COLUMNS).eq("status", "READY").returns<WardrobeItemRow[]>(),
        supabase.from("profiles").select("avoided_colors,style_current,style_desired").maybeSingle<{ avoided_colors: string[]; style_current: unknown; style_desired: unknown }>(),
        supabase.from("wishlist_items").select("id,description").is("purchased_at", null).eq("status", "READY").returns<{ id: string; description: string | null }[]>(),
      ]);
      if (items.error || profile.error || wishes.error) throw new Error("Não foi possível salvar. Verifique a conexão e tente de novo.");
      const wardrobe = (items.data ?? []).map(rowToWardrobeItem).filter((i): i is WardrobeItem => i !== null);
      const affinities = (value: unknown) => (value && Object.keys(value).length > 0 ? (value as Affinities) : null);
      const fitContext = {
        current: affinities(profile.data?.style_current),
        desired: affinities(profile.data?.style_desired),
        avoidedColors: (profile.data?.avoided_colors ?? []).filter((code) => AVOID_COLORS.some((c) => c.code === code)),
      };
      const ids: string[] = [];
      for (const catalogId of catalogIds) {
        const attributes = catalogPiece(catalogId)?.attributes;
        if (!attributes) continue;
        const existing = wishes.data?.find((w) => w.description === attributes.name);
        if (existing) {
          ids.push(existing.id);
          continue;
        }
        const fit = computeWishFit(attributes, wardrobe, fitContext);
        const { data, error } = await supabase
          .from("wishlist_items")
          .insert({
            source: "TEXT",
            status: "READY",
            description: attributes.name,
            attributes,
            fit,
            analysis: {
              headline: "Completa o seu look",
              summary: "Uma peça básica, sugerida para o look que você pediu.",
              reasons: fit.fillsGap ? ["Cobre uma categoria com pouca opção no seu guarda-roupa."] : [],
              cautions: [],
              outfits: [],
              searchQuery: `${attributes.name.toLowerCase()} masculino`,
            },
          })
          .select("id")
          .single<{ id: string }>();
        if (error) {
          throw new Error(
            error.message.includes("WISHLIST_LIMIT_REACHED")
              ? `Sua lista chegou ao limite de ${WISH_LIMITS.items} peças. Remova uma para adicionar outra.`
              : "Não foi possível salvar o desejo. Verifique a conexão e tente de novo.",
          );
        }
        ids.push(data.id);
      }
      if (ids.length === 0) throw new Error("Esta peça não está mais disponível.");
      return ids;
    },
    onSettled: () => client.invalidateQueries({ queryKey: keys.wishes }),
  });
}

/** "Analisar de novo": o guarda-roupa mudou, ou a primeira análise falhou. */
export function useReanalyzeWish() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (wishId: string) => {
      client.setQueryData<Wish[]>(keys.wishes, (rows) =>
        rows?.map((row) => (row.id === wishId ? { ...row, status: "PROCESSING", failure_reason: null, updated_at: new Date().toISOString() } : row)),
      );
      await analyzeWish(wishId);
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: keys.wishes });
      void client.invalidateQueries({ queryKey: keys.plan });
    },
  });
}

export const useStoreSearchUsage = () => useQuota("STORE_SEARCH");

/** "Buscar em lojas": a IA procura a peça na web. Demora alguns segundos. */
export function useFindStores() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (wishId: string) => {
      client.setQueryData<Wish[]>(keys.wishes, (rows) =>
        rows?.map((row) => (row.id === wishId ? { ...row, stores_status: "SEARCHING", stores_note: null, updated_at: new Date().toISOString() } : row)),
      );
      try {
        return await invoke<FindWishStoresResponse>("find-wish-stores", { wishId });
      } catch (error) {
        await supabase
          .from("wishlist_items")
          .update({ stores_status: "FAILED", stores_note: error instanceof ApiError ? error.message : "Não conseguimos buscar em lojas agora." })
          .eq("id", wishId)
          .eq("stores_status", "SEARCHING");
        throw error;
      }
    },
    onSettled: () => {
      client.invalidateQueries({ queryKey: keys.wishes });
      client.invalidateQueries({ queryKey: keys.storeUsage });
    },
  });
}

export function useDeleteWish() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (wish: Pick<WishRow, "id" | "image_path">) => {
      if (wish.image_path) await supabase.storage.from(WARDROBE_BUCKET).remove([wish.image_path]);
      const { error } = await supabase.from("wishlist_items").delete().eq("id", wish.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.wishes }),
  });
}

/**
 * "Comprei": a peça vai para o guarda-roupa com a ficha já preenchida e a
 * imagem do desejo, e para na revisão para o usuário conferir. Devolve o id da
 * peça criada.
 */
export function useBuyWish() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (wish: Pick<Wish, "id" | "image_path" | "attributes" | "original_filename">) => {
      if (!wish.attributes) throw new Error("Esta peça ainda não foi analisada.");
      const userId = await ensureSession();
      const { data, error } = await supabase
        .from("wardrobe_items")
        .insert({
          ...attributesToRow(wish.attributes),
          source: wish.image_path ? "PHOTO" : "MANUAL",
          status: "REVIEW_REQUIRED",
          original_filename: wish.original_filename,
        })
        .select("id")
        .single<{ id: string }>();
      if (error) throw new Error(itemLimitMessage(error.message));
      if (wish.image_path) {
        // Sem a cópia, a peça segue sem foto; o usuário pode fotografar depois.
        const path = originalPath(userId, data.id);
        const copy = await supabase.storage.from(WARDROBE_BUCKET).copy(wish.image_path, path);
        if (!copy.error) await supabase.from("wardrobe_items").update({ original_path: path }).eq("id", data.id);
      }
      await supabase.from("wishlist_items").update({ purchased_at: new Date().toISOString(), wardrobe_item_id: data.id }).eq("id", wish.id);
      return data.id;
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: keys.wishes });
      client.invalidateQueries({ queryKey: keys.items });
    },
  });
}

export type SavedWardrobeAnalysis = WardrobeAnalysisRow & { parsed: WardrobeAnalysis | null };

/** A análise do guarda-roupa mais recente, ou null se nunca foi feita. */
export function useWardrobeAnalysis() {
  return useQuery({
    queryKey: keys.wardrobeAnalysis,
    queryFn: async (): Promise<SavedWardrobeAnalysis | null> => {
      const { data, error } = await supabase.from("wardrobe_analyses").select(WARDROBE_ANALYSIS_COLUMNS).maybeSingle<WardrobeAnalysisRow>();
      if (error) throw new Error(error.message);
      return data ? { ...data, parsed: parseWardrobeAnalysis(data) } : null;
    },
  });
}

export const useAnalysisUsage = () => useQuota("WARDROBE_ANALYSIS");

/** "Analisar meu guarda-roupa": a IA faz o diagnóstico e sugere as próximas compras. Demora alguns segundos. */
export function useAnalyzeWardrobe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => invoke<AnalyzeWardrobeResponse>("analyze-wardrobe", {}),
    onSettled: () => {
      client.invalidateQueries({ queryKey: keys.wardrobeAnalysis });
      client.invalidateQueries({ queryKey: keys.analysisUsage });
    },
  });
}
