// Gera as 54 fotos do teste visual (tela 06) e o mapa de assets usado pelo app.
// Cada foto mostra as peças de um look do catálogo em
// packages/domain/src/quiz-catalog.ts, arrumadas em fundo claro e vistas de
// cima. As fotos são criadas pelo Gemini, o mesmo gerador do provador.
//
// Uso (Node 22.18 ou mais novo), a partir de apps/mobile:
//   node scripts/generate-quiz.mjs                    gera só as que faltam
//   node scripts/generate-quiz.mjs --only CASUAL-1,SPORTY-2   refaz estas
//   node scripts/generate-quiz.mjs --map              só reescreve o mapa
//
// A chave vem de GEMINI_API_KEY ou de supabase/functions/.env. Cada foto é uma
// geração cobrada na conta do Google.
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { QUIZ_CATALOG } from "../../../packages/domain/src/quiz-catalog.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "../assets/quiz");
const envFile = path.join(here, "../../../supabase/functions/.env");

// Proporção 3:4. O app mostra a foto inteira, sem cortar.
const W = 768;
const H = 1024;
const CONCURRENCY = 4;

// O que pedir em cada foto. As peças e as cores são as do catálogo; o texto
// acrescenta o corte e o tecido que diferenciam um estilo do outro.
const PIECES = {
  "CASUAL-1": "a plain white cotton crew-neck t-shirt, classic mid-blue straight jeans, clean white low-top sneakers",
  "CASUAL-2": "a heather grey cotton crew-neck t-shirt, khaki cotton chino shorts, clean white low-top sneakers",
  "CASUAL-3": "a plain black cotton crew-neck t-shirt, dark indigo straight jeans, plain black leather low-top sneakers with a black sole",
  "CASUAL-4": "a dusty blue long-sleeve henley with a three-button placket, khaki chino trousers, off-white low-top sneakers",
  "CASUAL-5": "a sage green cotton crew-neck t-shirt, light-wash blue straight jeans, clean white low-top sneakers",
  "CASUAL-6": "a light grey crew-neck cotton sweatshirt, classic mid-blue straight jeans, clean white low-top sneakers",

  "SMART_CASUAL-1": "a navy blue piqué polo shirt, beige chino trousers, brown leather penny loafers",
  "SMART_CASUAL-2": "an off-white linen button-up shirt, olive green chino trousers, brown leather penny loafers",
  "SMART_CASUAL-3": "a light blue oxford button-down shirt, navy chino trousers, minimal white leather sneakers",
  "SMART_CASUAL-4": "a beige fine-knit crew-neck sweater, mid-grey tailored wool trousers with a pressed crease, brown leather penny loafers",
  "SMART_CASUAL-5": "a navy blue blazer worn open over a white dress shirt, beige chino trousers, brown leather loafers",
  "SMART_CASUAL-6": "a dark green piqué polo shirt, khaki chino trousers, minimal white leather sneakers",

  "STREETWEAR-1": "a black oversized pullover hoodie, olive green cargo trousers with side pockets, bright red chunky high-top sneakers",
  "STREETWEAR-2": "a white oversized boxy heavyweight t-shirt, light-wash baggy jeans, black chunky skate sneakers",
  "STREETWEAR-3": "a mustard yellow oversized pullover hoodie, black jogger trousers with elastic cuffs, white chunky sneakers",
  "STREETWEAR-4": "a black nylon bomber jacket worn open over a white t-shirt, black slim jeans, bright red high-top sneakers",
  "STREETWEAR-5": "a purple oversized boxy t-shirt, black cargo trousers with side pockets, white chunky sneakers",
  "STREETWEAR-6": "a light grey oversized pullover hoodie, black long baggy shorts, bright blue low-top sneakers with a thick white sole",

  "MINIMALIST-1": "a plain white fitted crew-neck t-shirt, black tailored trousers with a pressed crease, minimal white leather sneakers with no visible details",
  "MINIMALIST-2": "a mid-grey fine merino crew-neck sweater, charcoal grey tailored trousers, minimal white leather sneakers",
  "MINIMALIST-3": "a crisp white button-up shirt with a small collar, light beige tailored trousers, black leather loafers",
  "MINIMALIST-4": "a plain black fitted crew-neck t-shirt, black tailored trousers, minimal all-black leather sneakers",
  "MINIMALIST-5": "an off-white fine-knit crew-neck sweater, off-white tailored trousers, minimal white leather sneakers",
  "MINIMALIST-6": "a pale grey button-up shirt with a small collar, navy tailored trousers, minimal white leather sneakers",

  "OLD_MONEY-1": "an off-white knitted polo shirt, beige pleated chino trousers, brown suede loafers",
  "OLD_MONEY-2": "a navy blue cable-knit crew-neck sweater, white tailored trousers, brown leather penny loafers",
  "OLD_MONEY-3": "a light blue linen button-up shirt, beige tailored bermuda shorts, brown leather loafers",
  "OLD_MONEY-4": "a beige wool blazer worn open over a white dress shirt, navy tailored trousers, brown leather penny loafers",
  "OLD_MONEY-5": "a bottle green lambswool crew-neck sweater, khaki chino trousers, brown leather penny loafers",
  "OLD_MONEY-6": "a navy blue knitted polo shirt, off-white linen trousers, caramel tan suede loafers",

  "CLASSIC_FORMAL-1": "a navy blue suit jacket worn open over a white dress shirt, matching navy suit trousers with a pressed crease, black leather oxford shoes",
  "CLASSIC_FORMAL-2": "a mid-grey suit jacket worn open over a light blue dress shirt, matching mid-grey suit trousers, brown leather oxford shoes",
  "CLASSIC_FORMAL-3": "a crisp white dress shirt, black suit trousers with a pressed crease, black leather oxford shoes",
  "CLASSIC_FORMAL-4": "a black suit jacket worn open over a white dress shirt, matching black suit trousers, black leather oxford shoes",
  "CLASSIC_FORMAL-5": "a light blue dress shirt, navy suit trousers with a pressed crease, brown leather oxford shoes",
  "CLASSIC_FORMAL-6": "a charcoal grey suit jacket worn open over a white dress shirt, matching charcoal suit trousers, black leather oxford shoes",

  "SPORTY-1": "a black technical training t-shirt in smooth performance fabric, grey athletic jogger trousers with elastic cuffs, red and orange running shoes",
  "SPORTY-2": "a white athletic tank top in performance fabric, black running shorts, bright blue running shoes",
  "SPORTY-3": "a navy blue athletic pullover hoodie, matching navy athletic jogger trousers, white running shoes",
  "SPORTY-4": "a lime green technical training t-shirt, grey athletic shorts, black running shoes",
  "SPORTY-5": "a bright blue lightweight windbreaker worn open over a white t-shirt, black athletic jogger trousers, white running shoes",
  "SPORTY-6": "a grey technical training t-shirt, navy athletic shorts, grey running shoes",

  "CONTEMPORARY-1": "an off-white oversized button-up shirt with dropped shoulders, black wide-leg pleated trousers, minimal white leather sneakers",
  "CONTEMPORARY-2": "a terracotta rust chunky-knit sweater with a simple round crew neck, mid-grey straight wool trousers, black leather chelsea boots",
  "CONTEMPORARY-3": "an olive green overshirt worn open over a white t-shirt, beige relaxed trousers, white leather sneakers",
  "CONTEMPORARY-4": "a black heavyweight boxy t-shirt, mid-grey wide-leg tailored trousers with pleats, black leather loafers",
  "CONTEMPORARY-5": "a lilac relaxed button-up shirt, navy straight trousers, white leather sneakers",
  "CONTEMPORARY-6": "a beige unstructured soft blazer worn open over a white t-shirt, mid-blue straight jeans, white leather sneakers",

  "WORKWEAR-1": "a khaki canvas chore jacket with patch pockets worn open over a white t-shirt, dark indigo raw denim jeans, brown leather lace-up work boots with plain dark soles",
  "WORKWEAR-2": "a burnt red heavy flannel work shirt with two chest pockets, mid-blue straight denim jeans, brown leather lace-up work boots",
  "WORKWEAR-3": "a mid-blue denim trucker jacket worn open over a grey t-shirt, khaki chino trousers, brown leather lace-up work boots",
  "WORKWEAR-4": "an off-white waffle-knit long-sleeve henley, brown canvas work trousers, brown leather lace-up work boots",
  "WORKWEAR-5": "an olive green heavy cotton overshirt worn open over a black t-shirt, mid-blue straight denim jeans, black leather lace-up work boots",
  "WORKWEAR-6": "a navy blue ribbed crew-neck fisherman sweater, khaki canvas work trousers, brown leather lace-up work boots",
};

const prompt = (pieces) => `Editorial flat-lay product photograph for a men's style app, shot from directly above.

The outfit, and nothing else: ${pieces}.

Arrange the pieces the way a menswear catalogue would: the top at the upper left of the frame (an open jacket or blazer shows the layer underneath), the trousers or shorts neatly folded at the right, the shoes as a pair at the bottom left. Every piece is fully visible inside the frame with a comfortable margin; nothing is cut off by the edges. Do not add accessories, props or extra garments.

Plain warm off-white background (#F1EDE4) filling the whole image, soft even daylight, gentle natural shadows under each piece, true fabric texture and realistic colours exactly as described.

No person, no mannequin, no hands, no hanger. No brand logos, no labels, no text, no watermark, no frame. Photorealistic. Vertical 3:4 image.`;

async function readKey() {
  if (process.env.GEMINI_API_KEY) return { key: process.env.GEMINI_API_KEY, model: process.env.GEMINI_IMAGE_MODEL };
  const env = {};
  for (const line of (await readFile(envFile, "utf8").catch(() => "")).split("\n")) {
    const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
    if (match) env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }
  return { key: env.GEMINI_API_KEY, model: env.GEMINI_IMAGE_MODEL };
}

async function generate(id, { key, model }) {
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20" },
    body: JSON.stringify({
      model: model || "gemini-nano-banana-2.1",
      input: [{ type: "text", text: prompt(PIECES[id]) }],
      response_format: { type: "image", mime_type: "image/jpeg", image_size: "1K", aspect_ratio: "3:4" },
    }),
    signal: AbortSignal.timeout(180_000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`HTTP ${response.status} ${String(body?.error?.message ?? "").replaceAll(key, "<chave>").slice(0, 300)}`);
  const image = (body?.steps ?? [])
    .filter((step) => step.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .find((block) => block.type === "image" && block.data);
  if (!image) throw new Error("o gerador não devolveu imagem");
  const jpeg = await sharp(Buffer.from(image.data, "base64")).resize(W, H, { fit: "cover" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  await writeFile(path.join(outDir, `${id}.jpg`), jpeg);
  return jpeg.length;
}

async function writeMap() {
  const map = QUIZ_CATALOG.map((image) => `  "${image.id}": require("../../assets/quiz/${image.id}.jpg"),`).join("\n");
  await writeFile(
    path.join(here, "../src/lib/quiz-assets.ts"),
    `// Gerado por scripts/generate-quiz.mjs. Não edite à mão.\nexport const QUIZ_ASSETS: Record<string, number> = {\n${map}\n};\n`,
  );
}

const args = process.argv.slice(2);
const missing = QUIZ_CATALOG.filter((image) => !PIECES[image.id]).map((image) => image.id);
if (missing.length > 0) throw new Error(`Falta a descrição de: ${missing.join(", ")}`);

await mkdir(outDir, { recursive: true });
await writeMap();
if (args.includes("--map")) process.exit(0);

const onlyAt = args.indexOf("--only");
const only = onlyAt >= 0 ? new Set((args[onlyAt + 1] ?? "").split(",").filter(Boolean)) : null;
const unknown = only ? [...only].filter((id) => !PIECES[id]) : [];
if (unknown.length > 0) throw new Error(`Look desconhecido: ${unknown.join(", ")}`);

// Sem --only, uma foto que já existe no tamanho novo não é refeita.
const isPhoto = async (id) => {
  const file = path.join(outDir, `${id}.jpg`);
  if (!(await stat(file).catch(() => null))) return false;
  const meta = await sharp(file).metadata();
  return meta.width === W && meta.height === H;
};
const queue = [];
for (const image of QUIZ_CATALOG) {
  if (only ? only.has(image.id) : !(await isPhoto(image.id))) queue.push(image.id);
}
if (queue.length === 0) {
  console.log("Nada a gerar.");
  process.exit(0);
}

const credentials = await readKey();
if (!credentials.key) throw new Error("GEMINI_API_KEY não está definida (ambiente ou supabase/functions/.env).");

const failed = [];
let bytes = 0;
const work = async () => {
  for (let id = queue.shift(); id; id = queue.shift()) {
    try {
      const size = await generate(id, credentials);
      bytes += size;
      console.log(`ok    ${id}`);
    } catch (error) {
      failed.push(id);
      console.log(`falha ${id}: ${error.message}`);
    }
  }
};
const total = queue.length;
await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, work));
console.log(`${total - failed.length} de ${total} fotos, ${Math.round(bytes / 1024)} kB`);
if (failed.length > 0) {
  console.log(`Refazer: --only ${failed.join(",")}`);
  process.exit(1);
}
