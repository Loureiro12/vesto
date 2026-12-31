import type { SupabaseClient } from "@supabase/supabase-js";

// Alerta por e-mail quando o gerador de imagens para, enviado pelo Resend.
// Quem decide se cabe um e-mail é claim_image_alert, no banco. O texto leva só
// contagens e o motivo: nada que identifique cliente.
//
// Secrets: RESEND_API_KEY e ALERT_EMAIL_TO (endereços separados por vírgula).
// Sem os dois, o alerta fica desligado. ALERT_EMAIL_FROM é opcional.

const DEFAULT_FROM = "Vestory <alertas@appvesto.com.br>";

export type ImageHealth = {
  since: string | null;
  code: string | null;
  message: string | null;
  tryon_failures: number;
  pending_items: number;
  pending_users: number;
};

function config() {
  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  const to = (Deno.env.get("ALERT_EMAIL_TO") ?? "").split(",").map((address) => address.trim()).filter(Boolean);
  if (!apiKey || to.length === 0) return null;
  return {
    apiKey,
    to,
    from: Deno.env.get("ALERT_EMAIL_FROM")?.trim() || DEFAULT_FROM,
    // Só para testes: aponta para um servidor que imita a API.
    baseUrl: Deno.env.get("RESEND_BASE_URL") || "https://api.resend.com",
  };
}

type Reason = { text: string; link?: { label: string; url: string } };

/** Mesmos motivos de imageProblem em apps/admin/js/app.js. */
function reason(code: string | null, message: string | null): Reason {
  if (/spending cap/i.test(message ?? "")) {
    return {
      text: "O projeto do Gemini atingiu o limite mensal de gastos definido no Google. Aumente o limite para as imagens voltarem.",
      link: { label: "Abrir limite de gastos no Google", url: "https://aistudio.google.com/spend" },
    };
  }
  switch (code) {
    case "IMAGE_RATE_LIMITED":
      return {
        text: "O Google recusou os pedidos por excesso de uso ou falta de cota. Confira o uso e a cobrança do projeto.",
        link: { label: "Abrir uso no Google", url: "https://aistudio.google.com/usage" },
      };
    case "IMAGE_AUTH":
      return {
        text: "O Google recusou a chave do Gemini. Confira a chave e atualize GEMINI_API_KEY no Supabase.",
        link: { label: "Abrir chaves no Google", url: "https://aistudio.google.com/apikey" },
      };
    case "IMAGE_NOT_CONFIGURED":
      return { text: "A chave do Gemini (GEMINI_API_KEY) não está definida no Supabase." };
    case "IMAGE_UPSTREAM":
      return { text: "O serviço de imagens do Google está com erro ou fora do ar. Costuma voltar sozinho." };
    default:
      return { text: "As imagens não puderam ser geradas ou gravadas." };
  }
}

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!);

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function render(title: string, paragraphs: string[], link?: Reason["link"], detail?: string) {
  const p = (text: string, style = "font-size:15px;line-height:22px;color:#202420") => `<p style="margin:0 0 16px;${style}">${escape(text)}</p>`;
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:32px 16px;background:#F5F3ED;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#FFFFFF;border-radius:20px"><tr><td style="padding:32px">
<p style="margin:0 0 24px;font-size:24px;font-weight:700;color:#34483A">vestory.</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:28px;color:#202420">${escape(title)}</h1>
${paragraphs.map((text) => p(text)).join("\n")}
${link ? `<p style="margin:8px 0 24px"><a href="${link.url}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#34483A;color:#FFFFFF;font-size:15px;font-weight:600;text-decoration:none">${escape(link.label)}</a></p>` : ""}
${detail ? p(`Detalhe técnico: ${detail}`, "font-size:12px;line-height:18px;color:#626B62;word-break:break-word") : ""}
</td></tr></table></td></tr></table></body></html>`;
  const text = [title, ...paragraphs, link ? `${link.label}: ${link.url}` : null, detail ? `Detalhe técnico: ${detail}` : null].filter(Boolean).join("\n\n");
  return { html, text };
}

async function send(subject: string, content: { html: string; text: string }): Promise<number> {
  const settings = config();
  if (!settings) throw new Error("RESEND_API_KEY ou ALERT_EMAIL_TO não estão definidos.");
  const response = await fetch(`${settings.baseUrl}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${settings.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: settings.from, to: settings.to, subject, ...content }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(`Resend ${response.status}: ${body?.message ?? "sem detalhe"}`);
  }
  await response.body?.cancel();
  return settings.to.length;
}

export const alertConfigured = () => config() !== null;

/** Envia um e-mail de exemplo. Devolve quantos endereços receberam. */
export function sendTestAlert(): Promise<number> {
  return send(
    "Teste do alerta de imagens do Vestory",
    render("O alerta está funcionando", [
      "Este é um teste enviado pelo painel. Nenhuma imagem falhou.",
      "Quando o gerador de imagens parar, você recebe um e-mail como este, com o motivo e o que fazer.",
    ]),
  );
}

async function alertIfDown(admin: SupabaseClient): Promise<void> {
  if (!alertConfigured()) return;
  const { data, error } = await admin.rpc("claim_image_alert");
  if (error) throw new Error(error.message);
  if (!data) return;
  const health = data as ImageHealth & { alert_id: string };
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const why = reason(health.code, health.message);
  const paragraphs = [
    `${health.since ? `Falhando desde ${when(health.since)}. ` : ""}${why.text}`,
    health.pending_items > 0
      ? `${count(health.pending_items, "peça", "peças")} de ${count(health.pending_users, "cliente", "clientes")} até agora com a foto original, sem o fundo removido.`
      : null,
    health.tryon_failures > 0 ? `O provador também falhou ${count(health.tryon_failures, "vez", "vezes")}.` : null,
    "Depois de resolver, abra a Visão geral do painel e use o botão de refazer imagens.",
  ].filter((text) => text !== null);
  try {
    await send("As imagens do Vestory pararam de ser geradas", render("As imagens pararam de ser geradas", paragraphs, why.link, `${health.code}: ${health.message ?? ""}`));
  } catch (sendError) {
    // Desfaz a reserva: a próxima falha tenta avisar de novo.
    await admin.from("image_alerts").delete().eq("id", health.alert_id);
    throw sendError;
  }
}

/** Avisa depois de responder: a pessoa não espera o e-mail, e um erro aqui só vai para o log. */
export function alertInBackground(admin: SupabaseClient): void {
  const task = alertIfDown(admin).catch((error) => console.error(`alerta de imagens não enviado: ${error instanceof Error ? error.message : error}`));
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(task: Promise<unknown>): void } }).EdgeRuntime;
  runtime?.waitUntil(task);
}
