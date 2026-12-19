import { encodeBase64 } from "@std/encoding/base64";
import { z } from "zod";
import { AiError, assessWish, createProvider, readWish, type ClassifyInput, type ImageMediaType } from "@vesto/ai";
import {
  AVOID_COLORS,
  AffinitiesSchema,
  DEFAULT_STYLE_PROFILE,
  ITEM_COLUMNS,
  RESTRICTION_LABELS,
  WARDROBE_BUCKET,
  WISH_COLUMNS,
  rowToWardrobeItem,
  styleProfileFromDna,
  wishImagePath,
  type AnalyzeWishResponse,
  type Restriction,
  type WardrobeItem,
  type WardrobeItemRow,
  type WishPage,
  type WishRow,
} from "@vesto/domain";
import { HttpError, aiErrorResponse, authenticate, json, readJson, serve } from "../_shared/http.ts";
import { adminClient, checkQuota, recordUsage } from "../_shared/plan.ts";
import { downloadImage, readProductPage } from "../_shared/product-page.ts";

// POST /functions/v1/analyze-wish { wishId }
// Lê a peça desejada (imagem, descrição ou página da loja), mede com código o
// quanto ela combina com o estilo e o guarda-roupa, e pede o parecer à IA.
// Pode ser chamada de novo: o guarda-roupa muda, e o parecer acompanha.

const BodySchema = z.object({ wishId: z.uuid() });
const MEDIA_TYPES: ImageMediaType[] = ["image/jpeg", "image/png", "image/webp"];
const GENERIC_FAILURE = "Não conseguimos analisar esta peça agora. Tente de novo.";
const UNREADABLE_LINK = "Não conseguimos ler a página deste link. Envie um print da peça ou descreva como ela é.";
const NOT_AN_ITEM = "Não conseguimos identificar uma peça. Descreva o tipo e a cor, ou envie uma foto só dela.";

type ProfileRow = { avoided_colors: string[]; restrictions: string[]; style_current: unknown; style_desired: unknown };

serve(async (req) => {
  const { supabase, userId } = await authenticate(req);
  const body = BodySchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "INVALID_BODY", "Informe wishId (uuid).");
  const { wishId } = body.data;

  const { data: row, error: loadError } = await supabase.from("wishlist_items").select(WISH_COLUMNS).eq("id", wishId).maybeSingle<WishRow>();
  if (loadError) throw loadError;
  if (!row) throw new HttpError(404, "WISH_NOT_FOUND", "Desejo não encontrado.");

  const update = async (patch: Record<string, unknown>) => {
    const { error } = await supabase.from("wishlist_items").update(patch).eq("id", wishId);
    if (error) throw error;
  };
  const respond = (status: "READY" | "FAILED", provider: string, verdict: AnalyzeWishResponse["verdict"], failureReason: string | null) =>
    json({ wishId, status, provider, verdict, failureReason } satisfies AnalyzeWishResponse);
  const fail = async (reason: string, provider = "none") => {
    await update({ status: "FAILED", failure_reason: reason });
    return respond("FAILED", provider, null, reason);
  };

  // Só análise concluída conta no limite mensal do plano.
  const admin = adminClient();
  const quota = await checkQuota(admin, userId, "WISH_ANALYSIS");
  if (quota.blocked) {
    // O desejo recém-criado não pode ficar em PROCESSING para sempre.
    if (row.status === "PROCESSING") {
      await update({ status: "FAILED", failure_reason: "Você usou as análises de compra deste mês." });
    }
    return quota.blocked;
  }

  await update({ status: "PROCESSING", failure_reason: null });

  try {
    const storage = supabase.storage.from(WARDROBE_BUCKET);
    let image: ClassifyInput | undefined;
    let pageText: string | undefined;
    let pagePatch: Record<string, unknown> = {};

    if (row.image_path) {
      const { data: file } = await storage.download(row.image_path);
      if (file) {
        image = {
          imageBase64: encodeBase64(await file.arrayBuffer()),
          mediaType: MEDIA_TYPES.find((t) => t === file.type) ?? "image/jpeg",
          filename: row.original_filename ?? undefined,
        };
      }
    }

    if (row.product_url) {
      const page = await readProductPage(row.product_url);
      if (page) {
        pageText = [page.title, page.description].filter(Boolean).join("\n") || undefined;
        pagePatch = { page: { title: page.title, site: page.site, price: page.price } satisfies WishPage };
        // Sem foto enviada pelo usuário, a imagem do produto na página vira a imagem do desejo.
        if (!image && page.imageUrl) {
          const downloaded = await downloadImage(page.imageUrl);
          if (downloaded) {
            const path = wishImagePath(userId, wishId);
            const upload = await storage.upload(path, downloaded.bytes, { contentType: downloaded.mediaType, upsert: true });
            if (!upload.error) pagePatch.image_path = path;
            image = { imageBase64: encodeBase64(downloaded.bytes), mediaType: downloaded.mediaType };
          }
        }
      }
    }

    const description = row.description?.trim() || undefined;
    if (!image && !description && !pageText) return await fail(UNREADABLE_LINK);

    const provider = createProvider(Deno.env.toObject());
    const reading = await readWish(provider, { image, description, pageText });
    if (!reading.result.usable) {
      await update({ ...pagePatch, status: "FAILED", failure_reason: NOT_AN_ITEM, ai_provider: provider.name, ai_model: reading.model });
      return respond("FAILED", provider.name, null, NOT_AN_ITEM);
    }
    const wish = reading.result.attributes;

    const [items, profile] = await Promise.all([
      supabase.from("wardrobe_items").select(ITEM_COLUMNS).eq("status", "READY").order("created_at").returns<WardrobeItemRow[]>(),
      supabase.from("profiles").select("avoided_colors,restrictions,style_current,style_desired").maybeSingle<ProfileRow>(),
    ]);
    if (items.error) throw items.error;
    if (profile.error) throw profile.error;
    const wardrobe = (items.data ?? []).map(rowToWardrobeItem).filter((i): i is WardrobeItem => i !== null);

    const current = AffinitiesSchema.safeParse(profile.data?.style_current);
    const desired = AffinitiesSchema.safeParse(profile.data?.style_desired);
    const hasDna = current.success && desired.success && Object.keys(desired.data).length > 0;
    const avoided = profile.data?.avoided_colors ?? [];

    const assessment = await assessWish(provider, {
      wish,
      items: wardrobe,
      context: { current: hasDna ? current.data : null, desired: hasDna ? desired.data : null, avoidedColors: avoided },
      profile: hasDna ? styleProfileFromDna({ current: current.data, desired: desired.data }, DEFAULT_STYLE_PROFILE) : null,
      preferences: {
        avoidedColors: avoided.flatMap((code) => AVOID_COLORS.find((c) => c.code === code)?.label ?? []),
        restrictions: (profile.data?.restrictions ?? []).flatMap((code) => RESTRICTION_LABELS[code as Restriction] ?? []),
      },
    });

    await update({
      ...pagePatch,
      status: "READY",
      failure_reason: null,
      attributes: wish,
      fit: assessment.fit,
      verdict: assessment.verdict,
      analysis: { ...assessment.analysis, searchQuery: reading.searchQuery || wish.name },
      ai_provider: provider.name,
      ai_model: assessment.model,
      ai_usage: {
        inputTokens: reading.usage.inputTokens + assessment.usage.inputTokens,
        outputTokens: reading.usage.outputTokens + assessment.usage.outputTokens,
      },
      analyzed_at: new Date().toISOString(),
    });
    await recordUsage(admin, userId, {
      kind: "WISH_ANALYSIS",
      provider: provider.name,
      // As duas chamadas entram somadas ao preço do modelo do parecer, o mais caro.
      model: assessment.model,
      inputTokens: reading.usage.inputTokens + assessment.usage.inputTokens,
      outputTokens: reading.usage.outputTokens + assessment.usage.outputTokens,
    });
    return respond("READY", provider.name, assessment.verdict, null);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    // O desejo nunca fica preso em PROCESSING.
    await update({ status: "FAILED", failure_reason: GENERIC_FAILURE });
    if (error instanceof AiError) {
      console.error(`analyze-wish ${wishId}: ${error.code} ${error.message}`);
      return aiErrorResponse(error);
    }
    throw error;
  }
});
