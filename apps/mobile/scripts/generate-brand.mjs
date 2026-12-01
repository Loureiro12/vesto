// Gera os arquivos de marca do app a partir dos SVGs oficiais em
// vestory-rebranding-design/arquivos-do-logo: ícone, splash, ícone adaptativo
// do Android, favicon e os traçados usados na abertura animada.
//
// Uso: node scripts/generate-brand.mjs   (Node 22.18 ou mais novo)
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const logos = path.join(here, "../../../vestory-rebranding-design/arquivos-do-logo/logo-svg");
const assets = path.join(here, "../assets");
const FOREST = "#34483A";

const svg = (name) => readFile(path.join(logos, name), "utf8");

/** Monograma "v." centralizado num quadrado transparente de 1024 px. */
async function monogramSquare(source, width) {
  const mark = await sharp(Buffer.from(source)).resize({ width }).png().toBuffer();
  return sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: mark, gravity: "center" }])
    .png();
}

const claro = await svg("vestory-monograma-claro.svg");
const branco = claro.replaceAll(/fill="#[0-9A-Fa-f]{6}"/g, 'fill="#FFFFFF"');

// Ícone das lojas: quadrado sem cantos (o sistema aplica a máscara).
await sharp(Buffer.from(await svg("vestory-icone-app.svg"))).resize(1024, 1024).flatten({ background: FOREST }).png().toFile(path.join(assets, "icon.png"));

// Splash nativa (tela 00a): monograma de 512 px num quadrado de 1024 px. Com
// imageWidth 112 no plugin, o monograma mede 56 dp na tela.
await (await monogramSquare(claro, 512)).toFile(path.join(assets, "splash-icon.png"));

// Ícone adaptativo do Android: o monograma fica dentro da zona segura (os 66%
// centrais), para a máscara circular não cortar o "v" nem o ponto.
await (await monogramSquare(claro, 440)).toFile(path.join(assets, "android-icon-foreground.png"));
await (await monogramSquare(branco, 440)).toFile(path.join(assets, "android-icon-monochrome.png"));
await sharp({ create: { width: 1024, height: 1024, channels: 3, background: FOREST } }).png().toFile(path.join(assets, "android-icon-background.png"));

await sharp(Buffer.from(await svg("vestory-simbolo-forest.svg"))).resize(48, 48).png().toFile(path.join(assets, "favicon.png"));

// Traçados do logo para a abertura animada (tela 00b): o "v", o trecho
// "estory" que surge, e o ponto final. Vêm da versão negativa do logo.
const logo = await svg("vestory-logo-claro.svg");
const [, viewWidth, viewHeight] = /viewBox="0 0 (\d+) (\d+)"/.exec(logo);
const paths = [...logo.matchAll(/<path fill="([^"]+)" d="([^"]+)"/g)].map((m) => ({ fill: m[1], d: m[2] }));
const [letters, dot] = paths;
const subpaths = letters.d.split(/(?=M)/).map((s) => s.trim()).filter(Boolean);
const xs = (d) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
const dotLeft = Math.min(...[...dot.d.matchAll(/([MQLHT])\s*(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[2])));

const brand = {
  width: Number(viewWidth),
  height: Number(viewHeight),
  // Largura do "v": o maior H do primeiro traçado.
  vWidth: Math.max(...[...subpaths[0].matchAll(/H(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]))),
  dotLeft,
  dotWidth: Number(viewWidth) - dotLeft,
  letterColor: letters.fill,
  dotColor: dot.fill,
  v: subpaths[0],
  estory: subpaths.slice(1).join(" "),
  dot: dot.d,
};
if (!(brand.vWidth > 0 && brand.dotLeft > brand.vWidth)) throw new Error("Não consegui separar os traçados do logo.");
void xs;

await writeFile(
  path.join(here, "../src/ui/brand-paths.ts"),
  `// Gerado por scripts/generate-brand.mjs a partir de vestory-logo-claro.svg. Não edite à mão.\nexport const BRAND = ${JSON.stringify(brand, null, 2)} as const;\n`,
);
console.log("marca gerada:", { vWidth: brand.vWidth, dotLeft: brand.dotLeft, dotWidth: brand.dotWidth, subpaths: subpaths.length });
