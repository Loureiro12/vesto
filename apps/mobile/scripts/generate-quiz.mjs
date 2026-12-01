// Gera as 54 imagens do teste visual (tela 06) a partir do catálogo em
// packages/domain/src/quiz-catalog.ts, e o mapa de assets usado pelo app.
//
// São ilustrações de apoio: o handoff pede 54 fotos curadas e com direitos de
// uso. Quando elas existirem, basta trocar os arquivos em assets/quiz mantendo
// os nomes.
//
// Uso: node scripts/generate-quiz.mjs   (Node 22.18 ou mais novo)
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { QUIZ_CATALOG } from "../../../packages/domain/src/quiz-catalog.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "../assets/quiz");

const W = 1026;
const H = 828;

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(mix);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}
const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};
// Contorno mais escuro em peças claras e mais claro em peças escuras.
const outline = (hex) => (luminance(hex) > 0.35 ? shade(hex, -0.3) : shade(hex, 0.28));

// Cada peça é desenhada numa caixa de 300 x 400.
const torso = (f, s, long) => `
  ${long
    ? `<path d="M62 70 L8 330 L52 340 L92 150 Z M238 70 L292 330 L248 340 L208 150 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>`
    : `<path d="M62 70 L10 160 L58 186 L92 140 Z M238 70 L290 160 L242 186 L208 140 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>`}
  <path d="M62 70 Q110 48 128 46 L172 46 Q190 48 238 70 L226 380 L74 380 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>`;
const roundNeck = (s) => `<path d="M124 48 Q150 82 176 48" fill="none" stroke="${s}" stroke-width="5"/>`;
const collar = (f, s) =>
  `<path d="M120 50 L150 96 L180 50 L168 36 L132 36 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>
   <path d="M120 50 L138 90 L150 68 Z M180 50 L162 90 L150 68 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>`;

const TOPS = {
  tee: (f, s) => torso(f, s, false) + roundNeck(s),
  polo: (f, s) =>
    torso(f, s, false) + collar(f, s) + `<line x1="150" y1="92" x2="150" y2="150" stroke="${s}" stroke-width="4"/><circle cx="150" cy="112" r="4" fill="${s}"/><circle cx="150" cy="134" r="4" fill="${s}"/>`,
  shirt: (f, s) =>
    torso(f, s, true) + collar(f, s) + `<line x1="150" y1="92" x2="150" y2="378" stroke="${s}" stroke-width="4"/>${[130, 180, 230, 280, 330].map((y) => `<circle cx="150" cy="${y}" r="4" fill="${s}"/>`).join("")}`,
  sweater: (f, s) =>
    torso(f, s, true) + roundNeck(s) + `<path d="M76 356 L224 356" stroke="${s}" stroke-width="4"/><path d="M118 46 Q150 66 182 46" fill="none" stroke="${s}" stroke-width="9"/>`,
  hoodie: (f, s) =>
    torso(f, s, true) +
    `<path d="M112 52 Q150 -8 188 52 Q150 96 112 52 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>
     <path d="M104 250 L196 250 L208 320 L92 320 Z" fill="none" stroke="${s}" stroke-width="4" stroke-linejoin="round"/>
     <path d="M140 84 L138 150 M160 84 L162 150" stroke="${s}" stroke-width="3"/>`,
  blazer: (f, s) =>
    torso(f, s, true) +
    `<path d="M128 46 L150 190 L172 46 Z" fill="#F4F2EC" stroke="${s}" stroke-width="4" stroke-linejoin="round"/>
     <path d="M128 46 L98 120 L150 200 Z M172 46 L202 120 L150 200 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>
     <line x1="150" y1="200" x2="150" y2="378" stroke="${s}" stroke-width="4"/><circle cx="158" cy="240" r="5" fill="${s}"/><circle cx="158" cy="290" r="5" fill="${s}"/>
     <path d="M92 290 L128 290 M172 290 L208 290" stroke="${s}" stroke-width="4"/>`,
  jacket: (f, s) =>
    torso(f, s, true) +
    `<path d="M118 44 L182 44 L176 66 L124 66 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>
     <line x1="150" y1="66" x2="150" y2="378" stroke="${s}" stroke-width="5"/><path d="M76 352 L224 352" stroke="${s}" stroke-width="5"/>
     <path d="M92 250 L126 262 M208 250 L174 262" stroke="${s}" stroke-width="4"/>`,
};

const legs = (f, s, bottom) => `
  <path d="M78 20 L222 20 L${bottom === 380 ? 246 : 236} ${bottom} L164 ${bottom} L150 ${bottom === 380 ? 140 : 110} L136 ${bottom} L${bottom === 380 ? 54 : 64} ${bottom} Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>
  <path d="M78 20 L222 20 L224 52 L76 52 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>
  <line x1="150" y1="52" x2="150" y2="${bottom === 380 ? 140 : 110}" stroke="${s}" stroke-width="4"/>`;
const BOTTOMS = {
  trousers: (f, s) => legs(f, s, 380) + `<path d="M108 54 L112 372 M192 54 L188 372" stroke="${s}" stroke-width="2" opacity="0.6"/>`,
  jeans: (f, s) =>
    legs(f, s, 380) + `<path d="M90 58 Q112 92 84 106 M210 58 Q188 92 216 106" fill="none" stroke="${s}" stroke-width="4"/><path d="M60 360 L132 360 M168 360 L240 360" stroke="#D9A441" stroke-width="3" stroke-dasharray="8 6"/>`,
  shorts: (f, s) => legs(f, s, 210),
};

const SHOES = {
  sneaker: (f, s) => `
    <path d="M20 250 Q16 170 70 150 Q104 150 122 182 Q186 214 262 228 Q290 238 288 268 L20 268 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>
    ${[0, 1, 2].map((i) => `<line x1="${124 + i * 28}" y1="${188 + i * 9}" x2="${144 + i * 28}" y2="${170 + i * 9}" stroke="${s}" stroke-width="5" stroke-linecap="round"/>`).join("")}
    <rect x="16" y="266" width="276" height="26" rx="12" fill="#FFFFFF" stroke="${s}" stroke-width="5"/>`,
  loafer: (f, s) => `
    <path d="M24 246 Q28 178 104 174 Q150 174 178 206 Q232 222 274 244 Q292 254 290 276 L24 276 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M108 178 Q146 210 184 210 Q152 232 108 220 Z" fill="${s}" opacity="0.55"/>
    <rect x="20" y="276" width="274" height="16" rx="6" fill="${shade(f, -0.55)}"/><rect x="20" y="276" width="62" height="26" rx="5" fill="${shade(f, -0.55)}"/>`,
  boot: (f, s) => `
    <path d="M40 84 L128 84 L132 190 Q200 214 268 236 Q290 246 288 272 L40 272 Z" fill="${f}" stroke="${s}" stroke-width="5" stroke-linejoin="round"/>
    ${[0, 1, 2, 3].map((i) => `<line x1="96" y1="${106 + i * 24}" x2="128" y2="${106 + i * 24}" stroke="${s}" stroke-width="4"/>`).join("")}
    <rect x="34" y="272" width="258" height="20" rx="6" fill="${shade(f, -0.6)}"/><rect x="34" y="272" width="70" height="32" rx="5" fill="${shade(f, -0.6)}"/>`,
};

function draw(image) {
  const piece = (set, p, x, y, scale) =>
    `<g transform="translate(${x},${y}) scale(${scale})">${set[p.shape](p.color, outline(p.color))}</g>`;
  // Com terceira peça, quatro colunas; sem ela, três, como no desenho.
  const parts = image.outer
    ? [
        piece(TOPS, image.outer, 40, 280, 0.82),
        piece(TOPS, image.top, 292, 294, 0.76),
        piece(BOTTOMS, image.bottom, 536, 310, 0.76),
        piece(SHOES, image.shoe, 770, 398, 0.78),
      ]
    : [
        piece(TOPS, image.top, 80, 250, 0.92),
        piece(BOTTOMS, image.bottom, 376, 266, 0.88),
        piece(SHOES, image.shoe, 668, 360, 0.96),
      ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <rect width="${W}" height="${H}" fill="#E4DDCF"/>${parts.join("")}</svg>`;
}

await mkdir(outDir, { recursive: true });
let bytes = 0;
for (const image of QUIZ_CATALOG) {
  const jpeg = await sharp(Buffer.from(draw(image))).jpeg({ quality: 80 }).toBuffer();
  bytes += jpeg.length;
  await writeFile(path.join(outDir, `${image.id}.jpg`), jpeg);
}

const map = QUIZ_CATALOG.map((image) => `  "${image.id}": require("../../assets/quiz/${image.id}.jpg"),`).join("\n");
await writeFile(
  path.join(here, "../src/lib/quiz-assets.ts"),
  `// Gerado por scripts/generate-quiz.mjs. Não edite à mão.\nexport const QUIZ_ASSETS: Record<string, number> = {\n${map}\n};\n`,
);
console.log(`${QUIZ_CATALOG.length} imagens, ${Math.round(bytes / 1024)} kB`);
