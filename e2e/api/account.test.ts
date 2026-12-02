import { beforeAll, describe, expect, it } from "vitest";
import {
  QUIZ_IMAGES,
  WARDROBE_BUCKET,
  computeDna,
  originalPath,
  referencePath,
  type AnalyzeReferenceResponse,
  type ApiError,
  type GenerateLooksResponse,
  type QuizResponse,
} from "@vesto/domain";
import { TestUser } from "./client.ts";

// Conta, perfil de estilo, organização dos looks, referências e exclusão de
// conta, contra o Supabase local.

type Account = Awaited<ReturnType<typeof TestUser.createWithEmail>>;
let user: Account;
const itemIds: string[] = [];
let lookId: string;

const DINNER = { occasion: "RESTAURANT", climate: "MILD", period: "NIGHT" } as const;
const quiz = (style: string, answer: QuizResponse["answer"]): QuizResponse[] =>
  QUIZ_IMAGES.filter((i) => i.style === style)
    .slice(0, 2)
    .map((i) => ({ imageId: i.id, answer }));

beforeAll(async () => {
  user = await TestUser.createWithEmail();
  for (const filename of ["camisa-linho.jpg", "chino.jpg", "loafer.jpg"]) {
    const id = await user.uploadPhoto(filename);
    await user.classify(id);
    await user.confirm(id);
    itemIds.push(id);
  }
});

describe("perfil de estilo", () => {
  it("grava as respostas do onboarding e o DNA calculado no aparelho", async () => {
    const answers = [...quiz("STREETWEAR", "WEAR"), ...quiz("OLD_MONEY", "WANT")];
    const dna = computeDna({ goal: "IDENTITY", declaredStyle: "URBAN", quiz: answers });
    const { error } = await user.supabase.from("profiles").upsert({
      goal: "IDENTITY",
      routines: ["OFFICE", "RESTAURANTS"],
      dress_code: "CASUAL",
      declared_style: "URBAN",
      avoided_colors: ["PINK"],
      restrictions: ["NO_DRESS_SHOES"],
      quiz: answers,
      style_current: dna.current,
      style_desired: dna.desired,
      primary_current: dna.primaryCurrent,
      primary_desired: dna.primaryDesired,
      dna_conclusive: dna.conclusive,
      onboarding_completed_at: new Date().toISOString(),
    });
    expect(error).toBeNull();
    const { data } = await user.supabase.from("profiles").select("primary_current,primary_desired").single();
    expect(data).toEqual({ primary_current: "STREETWEAR", primary_desired: "OLD_MONEY" });
  });

  it("guarda o nome do usuário, com limite de tamanho", async () => {
    const profiles = () => user.supabase.from("profiles");
    expect((await profiles().update({ first_name: "Andre Loureiro" }).eq("user_id", user.userId)).error).toBeNull();
    expect((await profiles().select("first_name").single()).data).toEqual({ first_name: "Andre Loureiro" });
    expect((await profiles().update({ first_name: "x".repeat(41) }).eq("user_id", user.userId)).error).not.toBeNull();
    expect((await profiles().update({ first_name: "   " }).eq("user_id", user.userId)).error).not.toBeNull();
  });

  it("o motor de looks passa a usar o DNA do usuário", async () => {
    const { status, body } = await user.generate<GenerateLooksResponse>(DINNER);
    expect(status, JSON.stringify(body)).toBe(200);
    lookId = body.outfits[0]!.id;
    const { data } = await user.supabase.from("look_generations").select("request").eq("id", body.generationId).single();
    // "Já me visto assim" também pesa no desejado, então o streetwear entra
    // como segundo estilo (0,58 contra 0,88 do old money).
    expect(data!.request.profile).toEqual({ current: ["STREETWEAR"], desired: ["OLD_MONEY", "STREETWEAR"] });
  });

  it("um perfil mandado no corpo da requisição prevalece", async () => {
    const profile = { current: ["SPORTY"], desired: ["MINIMALIST"] };
    const { body } = await user.generate<GenerateLooksResponse>({ ...DINNER, profile });
    const { data } = await user.supabase.from("look_generations").select("request").eq("id", body.generationId).single();
    expect(data!.request.profile).toEqual(profile);
  });
});

describe("organização dos looks", () => {
  it("cria categorias, recusa nome repetido e põe o look em mais de uma", async () => {
    const categories = user.supabase.from("look_categories");
    const { data: created, error } = await categories.insert([{ name: "Trabalho" }, { name: "Encontros" }]).select("id,name");
    expect(error).toBeNull();
    expect(created).toHaveLength(2);

    const duplicate = await user.supabase.from("look_categories").insert({ name: "  trabalho " });
    expect(duplicate.error?.code).toBe("23505");
    const tooLong = await user.supabase.from("look_categories").insert({ name: "x".repeat(25) });
    expect(tooLong.error).not.toBeNull();

    const links = await user.supabase
      .from("look_category_links")
      .insert(created!.map((c) => ({ look_id: lookId, category_id: c.id })));
    expect(links.error).toBeNull();
    const { data: look } = await user.supabase
      .from("looks")
      .select("look_category_links(look_categories(name))")
      .eq("id", lookId)
      .single();
    expect(look!.look_category_links).toHaveLength(2);
  });

  it("descartar guarda o motivo, não apaga, e o look pode ser restaurado", async () => {
    const looks = () => user.supabase.from("looks");
    await looks().update({ dismissed_at: new Date().toISOString(), dismiss_reasons: ["TOO_FORMAL", "COLORS"] }).eq("id", lookId);
    const { data: dismissed } = await looks().select("dismissed_at,dismiss_reasons").eq("id", lookId).single();
    expect(dismissed!.dismiss_reasons).toEqual(["TOO_FORMAL", "COLORS"]);
    expect(dismissed!.dismissed_at).not.toBeNull();

    // O motivo entra no contexto da próxima geração sem quebrar a função.
    expect((await user.generate<GenerateLooksResponse>(DINNER)).status).toBe(200);

    await looks().update({ dismissed_at: null }).eq("id", lookId);
    expect((await looks().select("dismissed_at").eq("id", lookId).single()).data!.dismissed_at).toBeNull();
  });

  it("outro usuário não vê categorias nem consegue ligar o look alheio", async () => {
    const other = await TestUser.create();
    expect((await other.supabase.from("look_categories").select("id")).data).toEqual([]);
    const { data: own } = await other.supabase.from("look_categories").insert({ name: "Minha" }).select("id").single();
    const link = await other.supabase.from("look_category_links").insert({ look_id: lookId, category_id: own!.id });
    expect(link.error).not.toBeNull();
  });
});

describe("referências de estilo", () => {
  const addReference = async (filename: string, hint: string) => {
    const { data, error } = await user.supabase
      .from("style_references")
      .insert({ liked: ["COLORS"], intent: "DESIRED" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const imagePath = referencePath(user.userId, data.id);
    await user.uploadFixture(filename, imagePath);
    await user.supabase.from("style_references").update({ image_path: imagePath }).eq("id", data.id);
    return { id: data.id, response: await user.call<AnalyzeReferenceResponse>("analyze-reference", { referenceId: data.id, filename: hint }) };
  };

  it("analisa as roupas da imagem e grava características e afinidades", async () => {
    const { id, response } = await addReference("pessoa.jpg", "look-neutro.jpg");
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body.status).toBe("READY");
    expect(response.body.traits.length).toBeGreaterThanOrEqual(2);
    const { data } = await user.supabase.from("style_references").select("status,traits,style_affinities").eq("id", id).single();
    expect(data!.status).toBe("READY");
    expect(data!.style_affinities.SMART_CASUAL).toBeGreaterThan(0.5);
  });

  it("marca como FAILED a imagem sem roupas", async () => {
    const { response } = await addReference("escura.jpg", "paisagem.jpg");
    expect(response.body).toMatchObject({ status: "FAILED", traits: [] });
    expect(response.body.failureReason).toBeTruthy();
  });

  it("recusa referência inexistente ou de outro usuário", async () => {
    expect((await user.call("analyze-reference", { referenceId: crypto.randomUUID() })).status).toBe(404);
    const other = await TestUser.create();
    const { data } = await user.supabase.from("style_references").select("id").limit(1).single();
    expect((await other.call("analyze-reference", { referenceId: data!.id })).status).toBe(404);
  });
});

describe("excluir conta e fotos", () => {
  it("exige a confirmação explícita", async () => {
    const { status, body } = await user.call<ApiError>("delete-account", {});
    expect(status).toBe(400);
    expect(body.error.code).toBe("CONFIRMATION_REQUIRED");
    expect((await user.call("delete-account", { confirm: "EXCLUIR" }, { authenticated: false })).status).toBe(401);
  });

  it("apaga as fotos, os dados e o login", async () => {
    const photo = originalPath(user.userId, itemIds[0]!);
    const witness = await TestUser.create();
    const witnessItem = await witness.uploadPhoto("polo.jpg");

    const { status, body } = await user.call<{ deleted: boolean; filesRemoved: number }>("delete-account", { confirm: "EXCLUIR" });
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.deleted).toBe(true);
    // Três peças e uma referência com imagem válida, pelo menos.
    expect(body.filesRemoved).toBeGreaterThanOrEqual(4);

    const fresh = TestUser.anonymousClient();
    const login = await fresh.auth.signInWithPassword({ email: user.email, password: user.password });
    expect(login.error).not.toBeNull();
    expect(login.data.session).toBeNull();

    // O token antigo deixa de valer nas funções.
    expect((await user.generate(DINNER)).status).toBe(401);

    // A conta de outra pessoa não é afetada.
    expect((await witness.item(witnessItem))?.status).toBe("QUEUED");
    const stillThere = await witness.supabase.storage.from(WARDROBE_BUCKET).download(originalPath(witness.userId, witnessItem));
    expect(stillThere.data).not.toBeNull();
    const gone = await witness.supabase.storage.from(WARDROBE_BUCKET).download(photo);
    expect(gone.data).toBeNull();
  });
});
