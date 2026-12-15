// Desenhos das peças da conta de demonstração, com fundo transparente.
import sharp from "sharp";

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
const p = (d, fill, stroke, width = 7) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const line = (d, stroke, width = 5, extra = "") => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;

const LONG = "M300 190 L130 800 L240 835 L350 450 M700 190 L870 800 L760 835 L650 450";
const BODY = "M300 190 Q400 140 435 130 L565 130 Q600 140 700 190 L672 880 L328 880 Z";
const longSleeves = (f, s) => p("M300 190 Q210 260 130 800 L240 830 L350 450 Z", f, s) + p("M700 190 Q790 260 870 800 L760 830 L650 450 Z", f, s);
const shortSleeves = (f, s) => p("M300 190 L130 420 L255 500 L350 390 Z", f, s) + p("M700 190 L870 420 L745 500 L650 390 Z", f, s);
const collar = (f, s) => p("M435 130 L500 230 L565 130 L610 165 L555 285 L500 230 L445 285 L390 165 Z", f, s, 6);

const camisa = (f, s) => longSleeves(f, s) + p(BODY, f, s) + line("M500 235 L500 878", s) + [320, 430, 540, 650, 760].map((y) => `<circle cx="500" cy="${y}" r="8" fill="${s}"/>`).join("") + collar(f, s) + line("M575 400 L650 400 L646 480 L612 500 L578 480 Z", s, 4);
const polo = (f, s) => shortSleeves(f, s) + p(BODY, f, s) + line("M500 235 L500 420", s) + [300, 370].map((y) => `<circle cx="500" cy="${y}" r="8" fill="${s}"/>`).join("") + collar(f, s);
const camiseta = (f, s) => shortSleeves(f, s) + p(BODY, f, s) + line("M425 135 Q500 235 575 135", s, 12);
const sueter = (f, s) => longSleeves(f, s) + p(BODY, f, s) + line("M425 135 Q500 225 575 135", s, 18) + line("M329 840 L671 840", s, 5) + [370, 410, 450, 490, 530, 570, 610].map((x) => line(`M${x} 845 L${x} 876`, s, 4)).join("");
const casaco = (f, s) => longSleeves(f, s) + p(BODY, f, s);
const blazer = (f, s) => casaco(f, s) + p("M435 130 L500 520 L565 130 Z", "#F3F1EA", s, 5) + p("M435 130 L385 200 L405 300 L380 320 L500 540 Z", f, s, 6) + p("M565 130 L615 200 L595 300 L620 320 L500 540 Z", f, s, 6) + line("M500 540 L500 878", s) + [590, 670].map((y) => `<circle cx="522" cy="${y}" r="10" fill="${s}"/>`).join("") + line("M370 660 L450 660 M550 660 L630 660", s, 7);
const bomber = (f, s) => casaco(f, s) + line("M500 150 L500 878", s, 8) + line("M420 140 Q500 200 580 140", s, 22) + p("M328 820 L672 820 L670 885 L330 885 Z", s, s, 4) + line("M380 560 L440 680 M620 560 L560 680", s, 8);
const calca = (f, s, extra = "") => p("M330 90 L670 90 L725 930 L555 930 L500 350 L445 930 L275 930 Z", f, s) + line("M326 155 L674 155 M500 155 L500 350 M355 165 Q395 235 335 270 M645 165 Q605 235 665 270", s, 5) + extra;
const alfaiataria = (f, s) => calca(f, s, line("M412 300 L362 920 M588 300 L638 920", s, 4));
const jeans = (f, s) => calca(f, s, line("M283 895 L440 895 M560 895 L717 895", "#D9A441", 5, 'stroke-dasharray="14 10"'));
const loafer = (f, s) => p("M90 620 Q100 440 310 430 Q450 430 530 520 Q710 560 870 620 Q930 650 920 715 L90 715 Z", f, s) + p("M320 440 Q430 530 550 530 Q450 600 320 560 Z", s, s, 3) + `<rect x="360" y="495" width="130" height="32" rx="8" fill="${f}" stroke="${s}" stroke-width="5"/><rect x="82" y="715" width="846" height="38" rx="12" fill="#2B1B10"/><rect x="82" y="715" width="190" height="66" rx="10" fill="#2B1B10"/>`;
const tenis = (f, s) => p("M90 660 Q80 470 230 420 Q320 420 370 500 Q540 580 790 620 Q925 650 925 715 L90 715 Z", f, s) + [0, 1, 2, 3].map((i) => line(`M${375 + i * 66} ${512 + i * 22} L${425 + i * 66} ${474 + i * 22}`, s, 9)).join("") + `<rect x="80" y="710" width="852" height="66" rx="28" fill="#FFFFFF" stroke="${s}" stroke-width="7"/>`;
const bota = (f, s) => p("M210 220 L480 220 Q485 430 540 500 Q760 560 860 630 Q900 665 890 740 L210 740 Z", f, s) + p("M400 250 L460 250 L470 440 L410 440 Z", s, s, 3) + `<rect x="202" y="740" width="696" height="36" rx="10" fill="#1C1512"/><rect x="202" y="740" width="170" height="72" rx="8" fill="#1C1512"/>`;

const FORMAS = { camisa, polo, camiseta, sueter, blazer, bomber, calca, alfaiataria, jeans, loafer, tenis, bota };

/** PNG/WebP transparente para o app e JPEG com fundo liso para o original. */
export async function desenhar(forma, cor, traco) {
  const base = sharp(Buffer.from(svg(FORMAS[forma](cor, traco))));
  return {
    recorte: await base.clone().webp({ quality: 90 }).toBuffer(),
    miniatura: await base.clone().resize(400).webp({ quality: 85 }).toBuffer(),
    original: await base.clone().flatten({ background: "#E9E6DD" }).jpeg({ quality: 88 }).toBuffer(),
  };
}
