// Sugestão para e-mail digitado errado no cadastro ("gmial.com", "hotmail.con").
// É só uma sugestão na tela: nunca bloqueia nem troca o e-mail sozinha. A
// confirmação por código continua sendo o que garante que o endereço existe.

/** Provedores para os quais vale sugerir a correção. */
const POPULAR = [
  "gmail.com",
  "hotmail.com",
  "hotmail.com.br",
  "outlook.com",
  "outlook.com.br",
  "yahoo.com",
  "yahoo.com.br",
  "icloud.com",
  "live.com",
  "uol.com.br",
  "bol.com.br",
  "terra.com.br",
];

/** Domínios reais parecidos com os de cima: nunca recebem sugestão. */
const LEGIT = new Set([
  ...POPULAR,
  "mail.com",
  "ymail.com",
  "rocketmail.com",
  "googlemail.com",
  "me.com",
  "mac.com",
  "msn.com",
  "live.com.pt",
  "aol.com",
  "gmx.com",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "hey.com",
  "zoho.com",
  "globo.com",
  "ig.com.br",
  "r7.com",
]);

/** Erros comuns que ficam a mais de uma letra do certo. */
const KNOWN_TYPOS: Record<string, string> = {
  "gmail.com.br": "gmail.com",
  "icloud.com.br": "icloud.com",
  "gmail.co": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmal.co": "gmail.com",
  "hotmail.co": "hotmail.com",
  "hotmai.co": "hotmail.com",
  "outlook.co": "outlook.com",
  "yahoo.co": "yahoo.com",
};

/** Distância de edição com troca de letras vizinhas contando 1, limitada a `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) rows[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, rows[i - 2]![j - 2]! + 1);
      rows[i]![j] = value;
    }
  }
  return rows[a.length]![b.length]!;
}

/**
 * O e-mail corrigido, quando o domínio parece um erro de digitação de um
 * provedor conhecido; null quando não há o que sugerir.
 */
export function suggestEmail(email: string): string | null {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return null;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1).toLowerCase();
  if (LEGIT.has(domain)) return null;
  const fixed = KNOWN_TYPOS[domain] ?? POPULAR.find((known) => distance(domain, known, 1) === 1);
  return fixed ? `${local}@${fixed}` : null;
}
