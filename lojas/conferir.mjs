// Confere os limites de tamanho de lojas/textos.md.
import { readFileSync } from "node:fs";
const texto = readFileSync(new URL("./textos.md", import.meta.url), "utf8");
const LIMITES = { "nome-apple": 30, subtitulo: 30, promocional: 170, "palavras-chave": 100, descricao: 4000, "nome-google": 30, "descricao-curta": 80, notas: 500 };
let erro = false;
for (const [campo, limite] of Object.entries(LIMITES)) {
  const valor = texto.match(new RegExp("```" + campo + "\\n([\\s\\S]*?)\\n```"))?.[1];
  const tamanho = valor === undefined ? NaN : campo === "palavras-chave" ? Buffer.byteLength(valor) : [...valor].length;
  const ok = tamanho <= limite;
  erro ||= !ok;
  console.log(`${ok ? "ok  " : "ERRO"} ${campo}: ${tamanho} de ${limite}`);
}
process.exit(erro ? 1 : 0);
