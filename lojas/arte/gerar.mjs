// Monta as imagens das lojas a partir das capturas em lojas/capturas/{ios,android}.
// Uso: node lojas/arte/gerar.mjs   (precisa do Google Chrome)
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const LOJAS = fileURLToPath(new URL("../", import.meta.url));

const TELAS = [
  ["3-look", "Looks prontos com o que você já tem", "#34483A", "#F5F3ED"],
  ["2-guarda-roupa", "Seu guarda-roupa na palma da mão", "#D6C8B2", "#202420"],
  ["7-dna", "Descubra o seu estilo", "#F5F3ED", "#202420"],
  ["5-desejo", "Saiba se a peça vale a compra", "#A7AD9B", "#202420"],
  ["1-inicio", "Seu estilo tem história", "#34483A", "#F5F3ED"],
  ["6-evolucao", "Acompanhe a sua evolução", "#D6C8B2", "#202420"],
  ["4-looks", "Todos os seus looks em um lugar", "#202420", "#F5F3ED"],
];
// App Store: iPhone de 6,9 polegadas. Google Play: 9:16.
const FORMATOS = [
  { pasta: "apple", capturas: "ios", w: 1320, h: 2868, titulo: 112, topo: 170, tela: 1040, raio: 150, borda: 22, alto: 560 },
  { pasta: "google", capturas: "android", w: 1080, h: 1920, titulo: 78, topo: 92, tela: 700, raio: 76, borda: 16, alto: 360 },
];

const temp = mkdtempSync(join(tmpdir(), "lojas-"));
try {
  for (const f of FORMATOS) {
    mkdirSync(join(LOJAS, "imagens", f.pasta), { recursive: true });
    TELAS.forEach(([tela, titulo, fundo, texto], i) => {
      const imagem = readFileSync(join(LOJAS, "capturas", f.capturas, `${tela}.png`)).toString("base64");
      const html = join(temp, "tela.html");
      writeFileSync(
        html,
        `<!doctype html><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@700&display=swap" rel="stylesheet">
<style>body{margin:0;width:${f.w}px;height:${f.h}px;overflow:hidden;background:${fundo};position:relative}
h1{position:absolute;inset:${f.topo}px 8% auto;margin:0;text-align:center;text-wrap:balance;font:700 ${f.titulo}px/1.08 'Space Grotesk';letter-spacing:-.03em;color:${texto}}
div{position:absolute;top:${f.alto}px;left:50%;translate:-50% 0;width:${f.tela}px;padding:${f.borda}px;border-radius:${f.raio + f.borda}px;background:#202420;box-shadow:0 0 0 3px ${fundo === "#202420" ? "#4A524A" : "transparent"}}
img{display:block;width:100%;border-radius:${f.raio}px}</style><h1>${titulo}</h1><div><img src="data:image/png;base64,${imagem}"></div>`,
      );
      const saida = join(LOJAS, "imagens", f.pasta, `${i + 1}-${tela.slice(2)}.png`);
      execFileSync(CHROME, ["--headless=new", "--hide-scrollbars", `--user-data-dir=${join(temp, "perfil")}`, `--window-size=${f.w},${f.h}`, "--virtual-time-budget=8000", `--screenshot=${saida}`, `file://${html}`], { stdio: "ignore" });
      console.log(`${f.pasta}/${i + 1}-${tela.slice(2)}.png`);
    });
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
