// Gera as fotos de exemplo (ilustrações simples, uma peça por imagem) usadas
// pelo teste de API e pelo botão "Fotos de exemplo" do app.
// O nome do arquivo carrega a palavra-chave que o provedor fake reconhece.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const targets = [here, path.join(here, "../../apps/mobile/assets/samples")];

const W = 1200;
const H = 1500;
const frame = (body, background = "#E4E0D6") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <rect width="${W}" height="${H}" fill="${background}"/>${body}</svg>`;

const shirt = (fill, stroke, { collar = "point", buttons = true, sleeve = "long" } = {}) => {
  const sleeves =
    sleeve === "long"
      ? `<path d="M330 330 L150 1010 L270 1045 L400 560 Z M870 330 L1050 1010 L930 1045 L800 560 Z" fill="${fill}" stroke="${stroke}" stroke-width="8" stroke-linejoin="round"/>`
      : `<path d="M330 330 L170 600 L300 670 L400 520 Z M870 330 L1030 600 L900 670 L800 520 Z" fill="${fill}" stroke="${stroke}" stroke-width="8" stroke-linejoin="round"/>`;
  const neck =
    collar === "point"
      ? `<path d="M500 290 L600 420 L700 290 L660 250 L540 250 Z" fill="${fill}" stroke="${stroke}" stroke-width="8" stroke-linejoin="round"/>
         <path d="M500 290 L560 400 L600 340 Z M700 290 L640 400 L600 340 Z" fill="${fill}" stroke="${stroke}" stroke-width="8" stroke-linejoin="round"/>`
      : `<path d="M510 280 Q600 390 690 280" fill="none" stroke="${stroke}" stroke-width="10"/>`;
  const placket = buttons
    ? `<line x1="600" y1="400" x2="600" y2="${collar === "polo" ? 620 : 1180}" stroke="${stroke}" stroke-width="6"/>
       ${[470, 560, ...(collar === "polo" ? [] : [700, 840, 980, 1120])]
         .map((y) => `<circle cx="600" cy="${y}" r="11" fill="${stroke}"/>`)
         .join("")}`
    : "";
  return `${sleeves}
    <path d="M330 330 Q460 270 520 260 L680 260 Q740 270 870 330 L830 1200 L370 1200 Z" fill="${fill}" stroke="${stroke}" stroke-width="8" stroke-linejoin="round"/>
    ${neck}${placket}`;
};

const trousers = (fill, stroke, { stitch = false } = {}) => `
  <path d="M390 250 L810 250 L880 1280 L660 1280 L600 560 L540 1280 L320 1280 Z" fill="${fill}" stroke="${stroke}" stroke-width="8" stroke-linejoin="round"/>
  <path d="M390 250 L810 250 L816 330 L384 330 Z" fill="${fill}" stroke="${stroke}" stroke-width="8" stroke-linejoin="round"/>
  <line x1="600" y1="330" x2="600" y2="560" stroke="${stroke}" stroke-width="6"/>
  <path d="M420 340 Q470 430 400 470 M780 340 Q730 430 800 470" fill="none" stroke="${stroke}" stroke-width="6"/>
  ${stitch ? `<path d="M345 1230 L530 1230 M670 1230 L855 1230" stroke="#D9A441" stroke-width="5" stroke-dasharray="14 10"/>` : ""}`;

const loafer = (fill, stroke) => `
  <g transform="translate(0,120)">
    <path d="M190 780 Q200 600 420 590 Q560 590 640 680 Q820 720 990 780 Q1050 810 1040 880 L190 880 Z" fill="${fill}" stroke="${stroke}" stroke-width="8" stroke-linejoin="round"/>
    <path d="M430 600 Q540 690 660 690 Q560 760 430 720 Z" fill="${stroke}" opacity="0.55"/>
    <rect x="470" y="655" width="130" height="34" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="6"/>
    <rect x="180" y="880" width="870" height="42" rx="12" fill="#2B1B10"/>
    <rect x="180" y="880" width="190" height="70" rx="10" fill="#2B1B10"/>
  </g>`;

const sneaker = (fill, stroke) => `
  <g transform="translate(0,120)">
    <path d="M190 800 Q180 610 330 560 Q420 560 470 640 Q640 720 900 760 Q1040 790 1040 860 L190 860 Z" fill="${fill}" stroke="${stroke}" stroke-width="8" stroke-linejoin="round"/>
    ${[0, 1, 2, 3].map((i) => `<line x1="${470 + i * 70}" y1="${650 + i * 22}" x2="${520 + i * 70}" y2="${610 + i * 22}" stroke="${stroke}" stroke-width="9" stroke-linecap="round"/>`).join("")}
    <rect x="180" y="860" width="870" height="72" rx="30" fill="#FFFFFF" stroke="${stroke}" stroke-width="8"/>
    <path d="M330 760 Q520 800 720 790" fill="none" stroke="${stroke}" stroke-width="6"/>
  </g>`;

// Manequim neutro para a foto do provador.
const person = ({ crop = false } = {}) => `
  <g transform="${crop ? "translate(-600,-80) scale(2)" : ""}">
    <circle cx="600" cy="230" r="92" fill="#B9A58C"/>
    <rect x="566" y="310" width="68" height="60" fill="#B9A58C"/>
    <path d="M430 370 L770 370 L800 780 L400 780 Z" fill="#8E9A8B"/>
    <path d="M430 370 L330 760 L390 780 L470 470 Z M770 370 L870 760 L810 780 L730 470 Z" fill="#8E9A8B"/>
    <circle cx="358" cy="800" r="34" fill="#B9A58C"/><circle cx="842" cy="800" r="34" fill="#B9A58C"/>
    <path d="M410 780 L790 780 L770 1330 L630 1330 L600 900 L570 1330 L430 1330 Z" fill="#4A4F57"/>
    <rect x="410" y="1330" width="170" height="60" rx="20" fill="#2B2B2B"/>
    <rect x="620" y="1330" width="170" height="60" rx="20" fill="#2B2B2B"/>
  </g>`;

const images = {
  "camisa-linho.jpg": frame(shirt("#F2EEE3", "#B9B19C")),
  "polo.jpg": frame(shirt("#1F2A44", "#111827", { collar: "polo", sleeve: "short" })),
  "chino.jpg": frame(trousers("#C8B897", "#8F8263")),
  "jeans.jpg": frame(trousers("#3B5B8C", "#243A5E", { stitch: true })),
  "loafer.jpg": frame(loafer("#6B4226", "#3D2412")),
  "tenis.jpg": frame(sneaker("#F7F7F5", "#9AA0A6")),
  // Fotos que a classificação deve recusar.
  "varias-pecas.jpg": frame(
    `<g transform="translate(-40,60) scale(0.62)">${shirt("#F2EEE3", "#B9B19C")}</g>
     <g transform="translate(500,520) scale(0.62)">${trousers("#3B5B8C", "#243A5E")}</g>`,
  ),
  // Fotos de pessoa para o provador: uma boa e uma cortada na cintura.
  "pessoa.jpg": frame(person(), "#D9D2C5"),
  "pessoa-meio-corpo.jpg": frame(person({ crop: true }), "#D9D2C5"),
  "escura.jpg": frame(`<g opacity="0.05">${shirt("#2A2A2A", "#222222")}</g>`, "#060606"),
};

for (const dir of targets) await mkdir(dir, { recursive: true });
for (const [name, svg] of Object.entries(images)) {
  const jpeg = await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
  for (const dir of targets) await sharp(jpeg).toFile(path.join(dir, name));
  console.log(name, `${Math.round(jpeg.length / 1024)} kB`);
}
