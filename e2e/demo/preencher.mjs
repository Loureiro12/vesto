// Preenche uma conta de demonstração: perfil, guarda-roupa, looks, diário e
// lista de desejos. Serve para o revisor das lojas e para as capturas de tela.
// Não usa IA nem chave de administrador: entra com o e-mail e a senha da conta.
//
//   DEMO_URL=... DEMO_KEY=<chave pública> DEMO_EMAIL=... DEMO_PASSWORD=... \
//     node --experimental-transform-types e2e/demo/preencher.mjs
//
// Só age em conta vazia: se já houver peças, para sem mudar nada.
import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import WebSocket from "ws";
import {
  QUIZ_IMAGES,
  STYLES,
  WARDROBE_BUCKET,
  attributesToRow,
  computeDna,
  computeWishFit,
  cutoutPath,
  originalPath,
  thumbnailPath,
  wishImagePath,
} from "@vesto/domain";

// Fotos reais, já recortadas (créditos em fotos/CREDITOS.md).
const foto = (nome) => readFile(new URL(`./fotos/${nome}`, import.meta.url));

const { DEMO_URL, DEMO_KEY, DEMO_EMAIL, DEMO_PASSWORD } = process.env;
if (!DEMO_URL || !DEMO_KEY || !DEMO_EMAIL || !DEMO_PASSWORD) {
  console.error("Defina DEMO_URL, DEMO_KEY, DEMO_EMAIL e DEMO_PASSWORD.");
  process.exit(1);
}

const supabase = createClient(DEMO_URL, DEMO_KEY, { auth: { persistSession: false }, realtime: { transport: WebSocket } });
const ok = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};

const { user } = ok(await supabase.auth.signInWithPassword({ email: DEMO_EMAIL, password: DEMO_PASSWORD }));
const { count, error: countError } = await supabase.from("wardrobe_items").select("id", { count: "exact", head: true });
if (countError) throw new Error(countError.message);
if (count > 0) {
  console.error(`A conta já tem ${count} peças. Nada foi mudado.`);
  process.exit(1);
}
const files = supabase.storage.from(WARDROBE_BUCKET);
const enviar = async (path, bytes, contentType) => ok(await files.upload(path, bytes, { contentType, upsert: true }));
const agora = new Date();
const diasAtras = (dias) => new Date(agora.getTime() - dias * 86_400_000).toISOString();

// Perfil: hoje casual básico, quer chegar em casual elegante.
const respostas = (style, answer, n) => QUIZ_IMAGES.filter((i) => i.style === style).slice(0, n).map((i) => ({ imageId: i.id, answer }));
const quiz = [...respostas("CASUAL", "WEAR", 3), ...respostas("SMART_CASUAL", "WANT", 4), ...respostas("OLD_MONEY", "WANT", 1), ...respostas("STREETWEAR", "NOT_ME", 2)];
const dna = computeDna({ goal: "CONFIDENCE", declaredStyle: "CASUAL", quiz });
ok(
  await supabase.from("profiles").upsert({
    first_name: "Rafael",
    goal: "CONFIDENCE",
    routines: ["OFFICE", "RESTAURANTS"],
    dress_code: "CASUAL",
    declared_style: "CASUAL",
    avoided_colors: ["PINK"],
    restrictions: [],
    quiz,
    style_current: dna.current,
    style_desired: dna.desired,
    primary_current: dna.primaryCurrent,
    primary_desired: dna.primaryDesired,
    dna_conclusive: dna.conclusive,
    onboarding_completed_at: agora.toISOString(),
  }),
);

const afinidades = (fortes) => Object.fromEntries(STYLES.map((s) => [s, fortes.includes(s) ? 0.85 : 0.2]));
const peca = (name, subcategory, category, cor, formalidade, climates, material, estilos, layer = "BASE") => ({
  name,
  category,
  subcategory,
  colorPrimary: { name: cor[0], family: cor[1], hex: cor[2] },
  colorsSecondary: [],
  pattern: "SOLID",
  formalityMin: formalidade[0],
  formalityMax: formalidade[1],
  climates,
  material,
  materialInferred: false,
  fit: "REGULAR",
  fitInferred: false,
  layer,
  styleAffinities: afinidades(estilos),
});
const TODOS = ["HOT", "MILD", "COLD"];
const SMART = ["SMART_CASUAL", "OLD_MONEY"];
const BASICO = ["CASUAL", "MINIMALIST", "SMART_CASUAL"];
const PECAS = [
  ["oxford", peca("Camisa oxford azul", "CASUAL_SHIRT", "TOP", ["Azul-claro", "BLUE", "#9DB2DE"], [2, 4], TODOS, "COTTON", SMART)],
  ["alfaiataria", peca("Calça de alfaiataria cinza", "TAILORED_TROUSERS", "BOTTOM", ["Cinza", "GRAY", "#55595B"], [3, 5], TODOS, "WOOL", SMART)],
  ["loafer", peca("Loafer marrom", "LOAFER", "FOOTWEAR", ["Marrom", "BROWN", "#8A4520"], [3, 4], TODOS, "LEATHER", SMART)],
  ["blazer", peca("Blazer azul", "BLAZER", "OUTERWEAR", ["Azul", "BLUE", "#1F3C86"], [3, 5], ["MILD", "COLD"], "WOOL", SMART, "OUTER")],
  ["linho", peca("Camisa de linho", "LINEN_SHIRT", "TOP", ["Off-white", "WHITE", "#E9E0D4"], [2, 4], ["HOT", "MILD"], "LINEN", SMART)],
  ["calca-bege", peca("Chino bege", "CHINO", "BOTTOM", ["Bege", "BEIGE", "#A8988A"], [2, 4], TODOS, "COTTON", SMART)],
  ["tenis", peca("Tênis branco", "CASUAL_SNEAKER", "FOOTWEAR", ["Branco", "WHITE", "#EDEDED"], [1, 3], TODOS, "LEATHER", BASICO)],
  ["sueter", peca("Suéter marinho", "SWEATER", "TOP", ["Azul-marinho", "NAVY", "#1C2140"], [2, 4], ["MILD", "COLD"], "WOOL", SMART, "MID")],
  ["camisa-branca", peca("Camisa branca", "CASUAL_SHIRT", "TOP", ["Branco", "WHITE", "#F2F3F2"], [3, 5], TODOS, "COTTON", SMART)],
  ["jeans", peca("Jeans azul", "JEANS", "BOTTOM", ["Azul", "BLUE", "#2F5580"], [1, 3], TODOS, "DENIM", ["CASUAL", "SMART_CASUAL"])],
  ["camiseta", peca("Camiseta branca", "T_SHIRT", "TOP", ["Branco", "WHITE", "#F4F4F4"], [1, 2], ["HOT", "MILD"], "COTTON", BASICO)],
  ["bota", peca("Bota de couro", "BOOT", "FOOTWEAR", ["Marrom", "BROWN", "#70452F"], [2, 4], ["MILD", "COLD"], "LEATHER", SMART)],
];

const itens = {};
for (const [indice, [arquivo, atributos]] of PECAS.entries()) {
  const id = crypto.randomUUID();
  const recorte = await foto(`${arquivo}.webp`);
  const imagens = {
    recorte,
    miniatura: await sharp(recorte).resize(400, 400, { fit: "inside" }).webp({ quality: 85 }).toBuffer(),
    original: await sharp(recorte).flatten({ background: "#FFFFFF" }).jpeg({ quality: 88 }).toBuffer(),
  };
  const paths = { original_path: originalPath(user.id, id), cutout_path: cutoutPath(user.id, id), thumbnail_path: thumbnailPath(user.id, id) };
  await enviar(paths.original_path, imagens.original, "image/jpeg");
  await enviar(paths.cutout_path, imagens.recorte, "image/webp");
  await enviar(paths.thumbnail_path, imagens.miniatura, "image/webp");
  ok(
    await supabase.from("wardrobe_items").insert({
      id,
      ...attributesToRow(atributos),
      ...paths,
      status: "READY",
      created_at: new Date(agora.getTime() - 20 * 86_400_000 + indice * 60_000).toISOString(),
      classified_at: diasAtras(20),
      confirmed_at: diasAtras(20),
    }),
  );
  itens[atributos.name] = { id, availability: "AVAILABLE", ...atributos };
}

const SLOT = { TOP: "TOP", BOTTOM: "BOTTOM", FOOTWEAR: "FOOTWEAR", OUTERWEAR: "OUTERWEAR" };
const LOOKS = [
  {
    dias: 9,
    pedido: { occasion: "WORK", climate: "MILD", period: "MORNING" },
    looks: [
      ["SAFE", "Segunda sem esforço", ["Camisa branca", "Chino bege", "Loafer marrom"], "A camisa branca ilumina o bege do chino, e o loafer marrom deixa o conjunto pronto para o escritório.", "Deixe a camisa por dentro da calça para alongar a silhueta.", { worn: 9 }],
    ],
  },
  {
    dias: 4,
    pedido: { occasion: "OTHER", occasionText: "almoço de domingo com a família", climate: "HOT", period: "AFTERNOON" },
    looks: [
      ["SAFE", "Domingo em família", ["Camisa de linho", "Jeans azul", "Tênis branco"], "O linho é leve para o calor, e o jeans com tênis branco mantém o clima de domingo sem perder o capricho.", "Dobre as mangas até o antebraço.", { worn: 3, favorited: true }],
    ],
  },
  {
    dias: 0,
    pedido: { occasion: "RESTAURANT", climate: "MILD", period: "NIGHT" },
    looks: [
      ["SAFE", "Jantar sem erro", ["Camisa oxford azul", "Calça de alfaiataria cinza", "Loafer marrom", "Blazer azul"], "O blazer azul dá presença, o cinza equilibra e o loafer traz um tom quente. Elegante, sem parecer que você se esforçou demais.", "Dispense a gravata e deixe o primeiro botão aberto.", { favorited: true }],
      ["ELEGANT", "Noite em marinho", ["Suéter marinho", "Calça de alfaiataria cinza", "Bota de couro"], "Marinho e cinza formam uma base sóbria, e a bota de couro aquece o conjunto.", "Uma camisa branca por baixo dá acabamento na gola.", {}],
      ["CREATIVE", "Linho à noite", ["Camisa de linho", "Jeans azul", "Bota de couro"], "O linho claro quebra o peso do jeans e da bota, um contraste de texturas que funciona à noite.", "Dobre a barra do jeans para mostrar a bota.", {}],
    ],
  },
];
for (const { dias, pedido, looks } of LOOKS) {
  const geracao = ok(
    await supabase
      .from("look_generations")
      .insert({ request: { ...pedido, mode: "TRANSITION" }, status: "SUCCEEDED", created_at: diasAtras(dias) })
      .select("id")
      .single(),
  );
  for (const [type, name, nomes, explanation, dica, extra] of looks) {
    const look = ok(
      await supabase
        .from("looks")
        .insert({
          generation_id: geracao.id,
          type,
          name,
          explanation,
          styling_tips: [dica],
          favorited: extra.favorited ?? false,
          worn_at: extra.worn ? diasAtras(extra.worn) : null,
          created_at: diasAtras(dias),
        })
        .select("id")
        .single(),
    );
    ok(await supabase.from("look_items").insert(nomes.map((n, position) => ({ look_id: look.id, item_id: itens[n].id, slot: SLOT[itens[n].category], position }))));
  }
}

// Desejo: uma jaqueta verde, com as medidas calculadas pelo mesmo código do app.
const jaqueta = peca("Jaqueta verde", "BOMBER", "OUTERWEAR", ["Verde-militar", "GREEN", "#4C6A22"], [2, 3], ["MILD", "COLD"], "COTTON", ["SMART_CASUAL", "CASUAL", "CONTEMPORARY"], "OUTER");
const wishId = crypto.randomUUID();
const fit = computeWishFit(jaqueta, Object.values(itens), { current: dna.current, desired: dna.desired, avoidedColors: ["PINK"] });
await enviar(wishImagePath(user.id, wishId), await foto("desejo-jaqueta.jpg"), "image/jpeg");
const combinacao = (name, pecas, explanation) => ({ name, explanation, items: [...pecas.map((n) => ({ slot: SLOT[itens[n].category], itemId: itens[n].id })), { slot: "OUTERWEAR", itemId: "wish" }] });
ok(
  await supabase.from("wishlist_items").insert({
    id: wishId,
    status: "READY",
    source: "PHOTO",
    description: "Jaqueta verde com gola",
    image_path: wishImagePath(user.id, wishId),
    attributes: jaqueta,
    fit,
    verdict: "BUY",
    analysis: {
      headline: "Uma boa próxima peça",
      summary: `A jaqueta conversa com o seu estilo e combina com ${fit.pairCount} das ${fit.pairTotal} peças que você já tem.`,
      reasons: ["Preenche uma lacuna: você tem só um casaco.", "O verde funciona com os seus tons neutros."],
      cautions: ["Prefira um modelo sem estampas para usar também no trabalho."],
      outfits: [
        combinacao("Fim de semana", ["Camiseta branca", "Jeans azul", "Tênis branco"], "A jaqueta arruma a base mais simples do seu armário."),
        combinacao("Jantar casual", ["Suéter marinho", "Chino bege", "Bota de couro"], "Verde, marinho e bege: três tons que se entendem."),
      ],
      searchQuery: "jaqueta verde militar masculina com gola",
    },
    analyzed_at: agora.toISOString(),
  }),
);
console.log(`Pronto: ${PECAS.length} peças, ${LOOKS.flatMap((l) => l.looks).length} looks e 1 desejo na conta ${DEMO_EMAIL}.`);
console.log(`Jaqueta: ${fit.pairCount}/${fit.pairTotal} peças, ${fit.outfitCount} looks, estilo ${fit.styleFit}%.`);
