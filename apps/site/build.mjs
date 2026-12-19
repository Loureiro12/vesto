// Prepara a pasta public/ que a Vercel publica. Sem dependências.
// - Copia só o que é do site.
// - Em produção, para se ainda houver {{CAMPO}} sem preencher nas páginas.
// - Completa o endereço canônico e a imagem de compartilhamento com o domínio do projeto.
// - Na Vercel, inclui o script do Web Analytics em todas as páginas.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";

const producao = process.env.VERCEL_ENV === "production";
const dominio = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const paginas = readdirSync(".").filter((nome) => nome.endsWith(".html"));

const pendentes = paginas.flatMap((nome) =>
  [...new Set(readFileSync(nome, "utf8").match(/\{\{[A-Z_]+\}\}/g) ?? [])].map((campo) => `${nome}: ${campo}`),
);
if (pendentes.length > 0) {
  console.error(`Campos sem preencher:\n  ${pendentes.join("\n  ")}`);
  if (producao) {
    console.error("Publicação interrompida. Preencha os campos (veja o README) e envie de novo.");
    process.exit(1);
  }
}

rmSync("public", { recursive: true, force: true });
mkdirSync("public");
for (const pasta of ["assets", "css", "js"]) cpSync(pasta, `public/${pasta}`, { recursive: true });

for (const nome of paginas) {
  let html = readFileSync(nome, "utf8");
  if (dominio && nome !== "404.html") {
    const caminho = nome === "index.html" ? "/" : `/${nome.replace(/\.html$/, "")}`;
    const url = `https://${dominio}${caminho}`;
    const tags = [
      `<link rel="canonical" href="${url}">`,
      `<meta property="og:url" content="${url}">`,
      `<meta property="og:image" content="https://${dominio}/assets/img/compartilhar.png">`,
      `<meta property="og:image:width" content="1200">`,
      `<meta property="og:image:height" content="630">`,
      `<meta name="twitter:card" content="summary_large_image">`,
    ];
    html = html.replace("</head>", `${tags.join("\n")}\n</head>`);
  }
  // Web Analytics da Vercel: o script só existe no site publicado (/_vercel/...),
  // por isso entra aqui e não nas páginas. Mede visitas sem cookies. Precisa
  // estar ativado no painel do projeto (aba Analytics).
  if (process.env.VERCEL) html = html.replace("</head>", `<script defer src="/_vercel/insights/script.js"></script>\n</head>`);
  writeFileSync(`public/${nome}`, html);
}
console.log(`Site pronto em public/ (${paginas.length} páginas).`);
