// Monta as imagens das lojas: foto de fundo (arte/fotos), título e recortes das
// capturas reais do app (capturas/{ios,android}).
// Uso: node lojas/arte/gerar.mjs [apple|google]   (precisa do Google Chrome)
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const LOJAS = fileURLToPath(new URL("../", import.meta.url));

// Tudo é desenhado numa folha de 1320 de largura; a do Google é mais baixa.
// Recortes: [x, y, largura, altura, raio] em pixels da captura.
const FORMATOS = {
  apple: {
    capturas: "ios", w: 1320, h: 2868, folha: 2868, captura: [1178, 2556],
    recortes: {
      parecer: ["5b-parecer", 72, 778, 1035, 815, 72],
      dna: ["7-dna", 72, 1021, 1035, 480, 60],
      destino: ["7-dna", 625, 760, 482, 220, 48],
      alinhamento: ["6-evolucao", 72, 398, 1035, 446, 72],
      armario: ["6-evolucao", 72, 891, 1035, 445, 60],
      look1: ["4-looks", 72, 691, 1035, 229, 60],
      look2: ["4-looks", 72, 1501, 1035, 229, 60],
      look3: ["4-looks", 72, 1771, 1035, 229, 60],
      sapato: ["2-guarda-roupa", 782, 877, 324, 458, 48],
      blazer: ["2-guarda-roupa", 72, 1364, 324, 458, 48],
    },
  },
  google: {
    capturas: "android", w: 1080, h: 1920, folha: 2347, captura: [1080, 2400],
    recortes: {
      parecer: ["5b-parecer", 63, 523, 954, 728, 64],
      dna: ["7-dna", 63, 892, 954, 421, 53],
      destino: ["7-dna", 556, 655, 461, 201, 42],
      alinhamento: ["6-evolucao", 63, 326, 954, 400, 64],
      armario: ["6-evolucao", 63, 761, 954, 400, 53],
      look1: ["4-looks", 63, 587, 954, 199, 53],
      look2: ["4-looks", 63, 1295, 954, 198, 53],
      look3: ["4-looks", 63, 1532, 954, 199, 53],
      sapato: ["2-guarda-roupa", 714, 752, 299, 416, 42],
      blazer: ["2-guarda-roupa", 63, 1193, 299, 416, 42],
    },
  },
};

const peca = (nome, rotulo) => `<div class="peca"><img src="file://${LOJAS}../e2e/demo/fotos/${nome}.webp"><b>${rotulo}</b></div>`;

/** Telas na ordem da loja. `f` é o formato; `A` é verdadeiro na folha alta da Apple. */
const telas = (f, A) => {
  const recorte = (nome, largura, estilo = "") => {
    const [tela, x, y, w, h, r] = f.recortes[nome];
    const k = largura / w;
    return `<div class="cartao" style="width:${largura}px;height:${h * k}px;border-radius:${r * k}px;${estilo}"><img src="file://${LOJAS}capturas/${f.capturas}/${tela}.png" style="width:${f.captura[0] * k}px;left:${-x * k}px;top:${-y * k}px"></div>`;
  };
  const aparelho = (tela, largura, estilo) =>
    `<div class="aparelho" style="width:${largura}px;${estilo}"><img src="file://${LOJAS}capturas/${f.capturas}/${tela}.png"></div>`;
  const foto = (nome, estilo) => `<img class="foto" src="file://${LOJAS}arte/fotos/${nome}.jpg" style="${estilo}">`;
  const solta = (html, estilo) => `<div class="solta" style="${estilo}">${html}</div>`;
  const veu = (css) => `<div class="veu" style="background:${css}"></div>`;

  return [
    {
      nome: "1-vista-melhor",
      html: `${foto("look", A ? "height:2640px;left:-410px;top:0" : "height:2160px;left:-260px;top:0")}
        ${veu("linear-gradient(180deg,#14190f55 0,#0000 18%,#0000 52%,#141a15ee 80%,#141a15 100%)")}
        ${solta(peca("blazer", "Blazer azul"), A ? "left:60px;top:330px;rotate:-4deg" : "left:44px;top:150px;rotate:-4deg")}
        ${solta(peca("oxford", "Camisa oxford"), A ? "right:56px;top:700px;rotate:4deg" : "right:52px;top:470px;rotate:4deg")}
        ${solta(peca("alfaiataria", "Calça cinza"), A ? "left:60px;top:1130px;rotate:3deg" : "left:56px;top:800px;rotate:3deg")}
        ${solta(peca("loafer", "Loafer marrom"), A ? "right:56px;top:1540px;rotate:-4deg" : "right:52px;top:1130px;rotate:-4deg")}
        <h1 style="bottom:${A ? 190 : 120}px">Vista-se melhor com o que você já tem</h1>`,
    },
    {
      nome: "2-looks-prontos",
      html: `${foto("ocasiao", "height:108%;left:50%;top:-4%;translate:-50% 0;filter:blur(5px)")}
        ${veu("linear-gradient(180deg,#141a15d9 0,#141a1599 35%,#141a1580 100%)")}
        <h1 style="top:${A ? 210 : 140}px">Looks prontos para cada ocasião</h1>
        ${aparelho("3-look", A ? 1010 : 800, `left:50%;translate:-50% 0;top:${A ? 600 : 470}px`)}`,
    },
    {
      nome: "3-guarda-roupa",
      html: `${foto("armario", `height:100%;left:${A ? -2350 : -1900}px;top:0;filter:blur(3px)`)}
        ${veu("linear-gradient(180deg,#2a1c12d9 0,#2a1c1280 35%,#2a1c1240 100%)")}
        <h1 style="top:${A ? 210 : 140}px">Seu guarda-roupa na palma da mão</h1>
        ${aparelho("2-guarda-roupa", A ? 960 : 760, `left:50%;translate:-50% 0;top:${A ? 620 : 480}px`)}
        ${solta(recorte("sapato", A ? 470 : 400), `right:${A ? 28 : 60}px;top:${A ? 1130 : 900}px;rotate:5deg`)}
        ${solta(recorte("blazer", A ? 470 : 400), `left:${A ? 28 : 60}px;top:${A ? 1720 : 1420}px;rotate:-5deg`)}`,
    },
    {
      nome: "4-vale-a-compra",
      html: `${foto("desejo", A ? "height:2720px;left:-400px;top:330px" : "height:2300px;left:-190px;top:260px")}
        ${foto("desejo", A ? "height:2720px;left:-400px;top:-2389px;scale:1 -1" : "height:2300px;left:-190px;top:-2039px;scale:1 -1")}
        ${veu("linear-gradient(180deg,#1b2733cc 0,#1b273366 22%,#0000 34%,#0000 60%,#141a1599 100%)")}
        <h1 style="top:${A ? 210 : 140}px">Saiba se a peça vale a compra</h1>
        ${solta(recorte("parecer", A ? 1140 : 1000), `left:50%;translate:-50% 0;bottom:${A ? 150 : 90}px`)}`,
    },
    {
      nome: "5-dna",
      html: `${foto("dna", A ? "height:2868px;left:-340px;top:0" : "height:2560px;left:-240px;top:0")}
        ${veu("linear-gradient(180deg,#5a2f12d9 0,#5a2f1266 20%,#0000 34%,#0000 60%,#2a170a99 100%)")}
        <h1 style="top:${A ? 210 : 140}px">Descubra o seu estilo</h1>
        ${solta(recorte("dna", A ? 1140 : 1060), `left:50%;translate:-50% 0;bottom:${A ? 190 : 110}px`)}
        ${solta(recorte("destino", A ? 620 : 540), `right:${A ? 50 : 70}px;bottom:${A ? 750 : 640}px;rotate:3deg`)}`,
    },
    {
      nome: "6-evolucao",
      html: `${foto("evolucao", A ? "height:2868px;left:-330px;top:0" : "height:2620px;left:-250px;top:-90px")}
        ${veu("linear-gradient(180deg,#14100ce6 0,#14100c80 20%,#0000 36%,#0000 60%,#14100cb3 100%)")}
        <h1 style="top:${A ? 210 : 140}px">Veja o seu estilo evoluir</h1>
        ${solta(recorte("armario", A ? 1160 : 1040), `left:50%;translate:-50% 0;bottom:${A ? 120 : 70}px`)}
        ${solta(recorte("alinhamento", A ? 1160 : 1040), `left:50%;translate:-50% 0;bottom:${A ? 655 : 550}px`)}`,
    },
    {
      nome: "7-seus-looks",
      fundoClaro: true,
      html: `${foto("looks", A ? "height:2868px;left:-390px;top:0" : "height:2600px;left:-320px;top:-30px")}
        ${veu("linear-gradient(180deg,#f5f3edcc 0,#f5f3ed66 18%,#0000 30%,#0000 100%)")}
        <h1 class="escuro" style="top:${A ? 210 : 130}px">Guarde os looks que funcionam</h1>
        ${solta(recorte("look1", A ? 1140 : 1040), `left:${A ? 60 : 90}px;bottom:${A ? 740 : 600}px;rotate:-2deg`)}
        ${solta(recorte("look2", A ? 1140 : 1040), `right:${A ? 60 : 90}px;bottom:${A ? 450 : 350}px;rotate:1.5deg`)}
        ${solta(recorte("look3", A ? 1140 : 1040), `left:${A ? 60 : 90}px;bottom:${A ? 160 : 100}px;rotate:-1deg`)}`,
    },
  ];
};

const CSS = `*{box-sizing:border-box}body{margin:0;overflow:hidden;position:relative;background:#202420}
h1{position:absolute;left:80px;right:80px;margin:0;text-align:center;text-wrap:balance;font:700 124px/1.04 'Space Grotesk';letter-spacing:-.035em;color:#fff;text-shadow:0 4px 40px #0006}
h1.escuro{color:#202420;text-shadow:none}
.logo{position:absolute;left:50%;translate:-50% 0}
.foto,.veu,.solta,.aparelho{position:absolute}.foto{max-width:none}.veu{inset:0}
.cartao{position:relative;overflow:hidden;box-shadow:0 40px 90px #0007,0 8px 24px #0004}.cartao img{position:absolute;max-width:none}
.aparelho{padding:20px;border-radius:150px;background:#111411;box-shadow:0 0 0 3px #ffffff30,0 60px 140px #000a}.aparelho img{display:block;width:100%;border-radius:130px}
.peca{width:360px;height:420px;padding:34px 24px 26px;display:flex;flex-direction:column;align-items:center;gap:20px;border-radius:52px;background:#fff;box-shadow:0 40px 90px #0007,0 8px 24px #0004}
.peca img{flex:1;min-height:0;max-width:100%;object-fit:contain}.peca b{font:600 36px/1 Inter;color:#202420}`;

const temp = mkdtempSync(join(tmpdir(), "lojas-"));
const pedidos = process.argv[2] ? [process.argv[2]] : Object.keys(FORMATOS);
try {
  for (const pasta of pedidos) {
    const f = FORMATOS[pasta];
    const destino = join(LOJAS, "imagens", pasta);
    mkdirSync(destino, { recursive: true });
    for (const { nome, html, fundoClaro } of telas(f, pasta === "apple")) {
      const pagina = join(temp, "tela.html");
      writeFileSync(
        pagina,
        `<!doctype html><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@600&family=Space+Grotesk:wght@700&display=swap" rel="stylesheet"><style>${CSS}body{width:1320px;height:${f.folha}px}</style>${html}<img class="logo" src="file://${LOJAS}../apps/site/assets/img/logo-vestory${fundoClaro ? "" : "-claro"}.svg" style="${pasta === "apple" ? "top:84px;height:88px" : "top:48px;height:68px"}">`,
      );
      execFileSync(
        CHROME,
        ["--headless=new", "--hide-scrollbars", "--allow-file-access-from-files", `--user-data-dir=${join(temp, "perfil")}`, `--force-device-scale-factor=${f.w / 1320}`, `--window-size=1320,${f.folha}`, "--virtual-time-budget=8000", `--screenshot=${join(destino, `${nome}.png`)}`, `file://${pagina}`],
        { stdio: "ignore" },
      );
      console.log(`${pasta}/${nome}.png`);
      // O espaço "medium display" da App Store (6,1" e 6,3") só aceita o tamanho próprio dele.
      if (pasta === "apple") {
        const media = join(destino, "iphone-6.3");
        mkdirSync(media, { recursive: true });
        execFileSync("sips", ["-z", "2622", "1206", join(destino, `${nome}.png`), "--out", join(media, `${nome}.png`)], { stdio: "ignore" });
      }
    }
  }
  // Artes avulsas: banner do Google, cabeçalho e resultados de busca da Apple.
  for (const [pasta, arte, saida, w, h] of [
    ["google", "destaque", "destaque-1024x500", 1024, 500],
    ["apple", "apple-cabecalho", "criativos/cabecalho-3840x1646", 3840, 1646],
    ["apple", "apple-busca", "criativos/busca-3840x2560", 3840, 2560],
  ]) {
    if (!pedidos.includes(pasta)) continue;
    const png = join(LOJAS, "imagens", pasta, `${saida}.png`);
    mkdirSync(dirname(png), { recursive: true });
    execFileSync(CHROME, ["--headless=new", "--hide-scrollbars", "--allow-file-access-from-files", `--user-data-dir=${join(temp, "perfil")}`, "--force-device-scale-factor=1", `--window-size=${w},${h}`, "--virtual-time-budget=8000", `--screenshot=${png}`, `file://${join(LOJAS, `arte/${arte}.html`)}`], { stdio: "ignore" });
    console.log(`${pasta}/${saida}.png`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
