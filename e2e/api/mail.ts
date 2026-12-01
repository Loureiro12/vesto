// Lê os e-mails do Supabase local no Mailpit (porta 54324) para pegar o código
// de 6 dígitos que o app pede na confirmação e na recuperação de senha.
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

type Summary = { ID: string; Created: string };

/** Espera um e-mail para o endereço, mais novo que `since`, e devolve o código. */
export async function waitForCode(email: string, since = new Date(0), timeoutMs = 15_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const { messages } = (await search.json()) as { messages: Summary[] };
    const fresh = messages.find((m) => new Date(m.Created).getTime() >= since.getTime());
    if (fresh) {
      const message = (await (await fetch(`${MAILPIT}/api/v1/message/${fresh.ID}`)).json()) as { Text: string; HTML: string };
      const code = /\b(\d{6})\b/.exec(message.Text || message.HTML)?.[1];
      if (code) return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Nenhum código chegou para ${email}. O Mailpit está no ar (supabase start sem "-x mailpit")?`);
}
