// Painel do Vestory: visão geral, faturamento, clientes, influenciadores (lista e ficha de cada um) e notificações.
// Página única com rotas por #. Todo texto vindo do banco entra por
// textContent (função h), nunca por innerHTML.
import { ApiError, callFunction, currentEmail, rpc, signIn, signOut, signedIn } from "./api.js";

const app = document.getElementById("app");
const tip = document.getElementById("dica");

// ---------- utilitários

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

const SVG = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}) {
  const el = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
}

const int = new Intl.NumberFormat("pt-BR");
const usd = (value, digits = 2) => `US$ ${Number(value ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const pct = (part, whole) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");
const day = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "–");
const dayTime = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "–");

const KINDS = {
  CLASSIFICATION: "Cadastro de peça",
  GENERATION: "Geração de looks",
  WISH_ANALYSIS: "Análise de compra",
  STORE_SEARCH: "Busca em lojas",
  WARDROBE_ANALYSIS: "Análise do guarda-roupa",
  SUGGESTION: "Sugestão de look",
  TRYON: "Provador virtual",
};
// Tetos de cada plano. Cópia de PLAN_LIMITS em packages/domain/src/plans.ts, que
// é o que o servidor aplica: mudou lá, mude aqui. null = sem teto.
const PLAN_NAMES = { FREE: "Grátis", PREMIUM: "Premium" };
const PLAN_LIMITS = {
  FREE: { items: 40, CLASSIFICATION: 30, GENERATION: 5, WISH_ANALYSIS: 3, STORE_SEARCH: 2, WARDROBE_ANALYSIS: 1, SUGGESTION: 10, previewsPerMonth: null, previewsTrial: 2 },
  PREMIUM: { items: null, CLASSIFICATION: null, GENERATION: 30, WISH_ANALYSIS: 30, STORE_SEARCH: 15, WARDROBE_ANALYSIS: 5, SUGGESTION: 10, previewsPerMonth: 10, previewsTrial: 0 },
};
const STATUS = { ACTIVE: "Ativa", TRIAL: "Em teste", GRACE: "Cobrança pendente", CANCELLED: "Cancelada", EXPIRED: "Vencida" };
const EVENTS = {
  INITIAL_PURCHASE: "Primeira compra",
  RENEWAL: "Renovação",
  CANCELLATION: "Cancelamento",
  UNCANCELLATION: "Cancelamento desfeito",
  NON_RENEWING_PURCHASE: "Compra avulsa",
  EXPIRATION: "Vencimento",
  BILLING_ISSUE: "Problema de cobrança",
  PRODUCT_CHANGE: "Troca de plano",
  TRANSFER: "Transferência",
};

const PLATFORMS = { IOS: "iPhone", ANDROID: "Android" };
const PLATFORM_SOURCES = { APP: "informado pelo app", SESSION: "deduzido pelo último login", STORE: "deduzido pela loja da compra" };

// PostHog: o app identifica a pessoa pelo id da conta, o mesmo desta ficha, então
// a página dela lá se abre direto por esse id. É só um link: o painel não lê nada
// do PostHog, e quem clica precisa estar logado lá.
const POSTHOG_PERSON = "https://us.posthog.com/project/835815/person/";
function posthogLinks(userId) {
  const person = POSTHOG_PERSON + encodeURIComponent(userId);
  return h(
    "span",
    {},
    h("a", { href: `${person}#activeTab=sessionRecordings`, target: "_blank", rel: "noopener" }, "Gravações de sessão"),
    " · ",
    h("a", { href: `${person}#activeTab=events`, target: "_blank", rel: "noopener" }, "Eventos"),
  );
}

// Conta criada por e-mail que nunca digitou o código: em geral, e-mail digitado errado.
const unconfirmedTag = () => h("span", { class: "tag tag-aviso" }, "E-mail não confirmado");
const planTag = (plan) => h("span", { class: `tag ${plan === "PREMIUM" ? "tag-forte" : ""}` }, plan === "PREMIUM" ? "Premium" : "Grátis");

function table(headers, rows, empty = "Nada por aqui ainda.") {
  if (rows.length === 0) return h("p", { class: "vazio" }, empty);
  return h(
    "div",
    { class: "tabela-rolagem" },
    h(
      "table",
      {},
      h("thead", {}, h("tr", {}, headers.map((head) => h("th", { class: head.num ? "num" : "" }, head.label)))),
      h("tbody", {}, rows),
    ),
  );
}

// ---------- gráfico de barras diário (uma série, uma cor; valores no hover e na tabela)

function barChart(points, { label, format, sum = true }) {
  const width = 560;
  const height = 150;
  const pad = { top: 8, right: 4, bottom: 20, left: 4 };
  const max = Math.max(...points.map((p) => p.value), 0);
  const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": `${label} por dia` });
  const plotH = height - pad.top - pad.bottom;
  const step = (width - pad.left - pad.right) / points.length;
  const barW = Math.max(2, step - 2);
  root.append(svg("line", { x1: pad.left, x2: width - pad.right, y1: pad.top + plotH, y2: pad.top + plotH, class: "eixo" }));
  points.forEach((point, index) => {
    const barH = max > 0 ? Math.max(point.value > 0 ? 2 : 0, (point.value / max) * plotH) : 0;
    const x = pad.left + index * step + (step - barW) / 2;
    const y = pad.top + plotH - barH;
    const r = Math.min(4, barW / 2, barH);
    // Topo arredondado, base reta apoiada no eixo.
    const bar = svg("path", {
      d: `M${x},${y + barH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${y + barH} Z`,
      class: "barra",
    });
    // Área de toque maior que a barra: a coluna inteira.
    const hit = svg("rect", { x: pad.left + index * step, y: pad.top, width: step, height: plotH, class: "alvo" });
    const show = (event) => {
      tip.replaceChildren(h("strong", {}, format(point.value)), h("span", {}, `${label} · ${point.day}`));
      tip.hidden = false;
      const box = tip.getBoundingClientRect();
      tip.style.left = `${Math.min(window.innerWidth - box.width - 8, Math.max(8, event.clientX - box.width / 2))}px`;
      tip.style.top = `${event.clientY - box.height - 14 + window.scrollY}px`;
      bar.classList.add("ativa");
    };
    hit.addEventListener("pointermove", show);
    hit.addEventListener("pointerleave", () => {
      tip.hidden = true;
      bar.classList.remove("ativa");
    });
    if (barH > 0) root.append(bar);
    root.append(hit);
  });
  const first = svg("text", { x: pad.left, y: height - 5, class: "rotulo" });
  first.textContent = points[0]?.day ?? "";
  const last = svg("text", { x: width - pad.right, y: height - 5, class: "rotulo", "text-anchor": "end" });
  last.textContent = points.at(-1)?.day ?? "";
  root.append(first, last);
  const total = points.reduce((sum, p) => sum + p.value, 0);
  return h(
    "figure",
    { class: "cartao grafico" },
    h("figcaption", {}, h("span", {}, label), h("strong", {}, sum ? `${format(total)} no período · pico de ${format(max)}` : `Média de ${format(Math.round(total / Math.max(1, points.length)))} por dia · pico de ${format(max)}`)),
    root,
  );
}

// ---------- telas

function shell(active, content) {
  const link = (href, label) => h("a", { href, class: active === href ? "ativo" : "" }, label);
  app.replaceChildren(
    h(
      "header",
      { class: "topo" },
      h("strong", { class: "marca" }, "Vestory · Painel"),
      h("nav", {}, link("#/", "Visão geral"), link("#/faturamento", "Faturamento"), link("#/clientes", "Clientes"), link("#/influenciadores", "Influenciadores"), link("#/notificacoes", "Notificações"), link("#/sugestoes", "Sugestões")),
      h(
        "div",
        { class: "conta" },
        h("span", {}, currentEmail() ?? ""),
        h("button", { class: "botao-texto", onclick: () => signOut().then(route) }, "Sair"),
      ),
    ),
    h("main", {}, content),
  );
}

function loginScreen(message) {
  const email = h("input", { type: "email", autocomplete: "username", required: true, placeholder: "E-mail" });
  const password = h("input", { type: "password", autocomplete: "current-password", required: true, placeholder: "Senha" });
  const error = h("p", { class: "erro", role: "alert" }, message ?? "");
  const button = h("button", { class: "botao", type: "submit" }, "Entrar");
  const form = h(
    "form",
    {
      class: "cartao entrar",
      onsubmit: async (event) => {
        event.preventDefault();
        button.disabled = true;
        error.textContent = "";
        try {
          await signIn(email.value.trim(), password.value);
          await route();
        } catch (e) {
          error.textContent = e.message;
          button.disabled = false;
        }
      },
    },
    h("h1", {}, "Vestory · Painel"),
    h("p", { class: "apoio" }, "Acesso restrito a administradores."),
    email,
    password,
    button,
    error,
  );
  app.replaceChildren(form);
}

const tile = (label, value, note) => h("div", { class: "cartao numero" }, h("span", {}, label), h("strong", {}, value), note ? h("small", {}, note) : null);

// Quadro "usou X de Y" de um recurso com teto no plano. limit null = sem teto.
function quotaTile(label, used, limit, note) {
  if (limit === null) return h("div", { class: "cartao numero" }, h("span", {}, label), h("strong", {}, int.format(used)), h("small", {}, note ?? "Sem teto neste plano"));
  const left = Math.max(limit - used, 0);
  return h(
    "div",
    { class: `cartao numero cota${left === 0 ? " esgotada" : ""}` },
    h("span", {}, label),
    h("strong", {}, `${int.format(used)} de ${int.format(limit)}`),
    h("progress", { max: String(Math.max(limit, 1)), value: String(Math.min(used, limit)), "aria-label": `${label}: usou ${used} de ${limit}` }),
    h("small", {}, [left === 0 ? "Limite atingido" : left === 1 ? "Resta 1" : `Restam ${int.format(left)}`, note ? ` · ${note}` : ""]),
  );
}

// Limites do plano em vigor contra o uso do cliente na janela que o servidor conta.
function quotaSection(data, quota) {
  const limits = PLAN_LIMITS[data.plan];
  if (!quota || !limits) return [];
  const used = (kind) => Number(quota.used?.[kind] ?? 0);
  // Os limites mensais zeram na virada do mês em UTC, que é 21h do último dia no horário de Brasília.
  const start = new Date(quota.month_start);
  const reset = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const credits = Number(data.credits);
  const creditNote = credits > 0 ? `mais ${int.format(credits)} ${credits === 1 ? "crédito comprado" : "créditos comprados"}` : null;
  const tryon =
    limits.previewsPerMonth !== null
      ? quotaTile("Provador virtual", used("TRYON"), limits.previewsPerMonth, creditNote)
      : quotaTile("Provador virtual (degustação)", Math.min(Number(quota.tryon_ever), limits.previewsTrial), limits.previewsTrial, creditNote ?? "uma vez só, não renova");
  return [
    h("h2", {}, `Limites do plano ${PLAN_NAMES[data.plan] ?? data.plan}`),
    h("p", { class: "apoio" }, `Uso deste mês contra o teto do plano em vigor. Os limites mensais voltam a zero em ${dayTime(reset.toISOString())}.`),
    h(
      "section",
      { class: "numeros" },
      Object.keys(KINDS)
        .filter((kind) => kind !== "TRYON")
        .map((kind) => quotaTile(KINDS[kind], used(kind), limits[kind])),
      tryon,
      quotaTile("Peças no guarda-roupa", Number(data.counts.items), limits.items, limits.items === null ? null : "total, não é por mês"),
    ),
  ];
}

// ---------- aviso do gerador de imagens

// Cópia de DEFAULT_IMAGE_COST_USD em packages/ai/src/cost.ts.
const IMAGE_COST_USD = 0.04;
const plural = (n, one, many) => `${int.format(n)} ${n === 1 ? one : many}`;

/** O motivo da falha em português, com o que fazer. */
function imageProblem(code, message) {
  if (/spending cap/i.test(message ?? "")) {
    return {
      text: "O projeto do Gemini atingiu o limite mensal de gastos definido no Google. Aumente o limite e depois refaça as imagens.",
      link: ["Abrir limite de gastos no Google", "https://aistudio.google.com/spend"],
    };
  }
  if (code === "IMAGE_RATE_LIMITED") {
    return { text: "O Google recusou os pedidos por excesso de uso ou falta de cota. Confira o uso e a cobrança do projeto.", link: ["Abrir uso no Google", "https://aistudio.google.com/usage"] };
  }
  if (code === "IMAGE_AUTH") return { text: "O Google recusou a chave do Gemini. Confira a chave e atualize GEMINI_API_KEY no Supabase.", link: ["Abrir chaves no Google", "https://aistudio.google.com/apikey"] };
  if (code === "IMAGE_NOT_CONFIGURED") return { text: "A chave do Gemini (GEMINI_API_KEY) não está definida no Supabase." };
  if (code === "IMAGE_REFUSED") return { text: "O gerador recusou a foto." };
  if (code === "IMAGE_UPSTREAM") return { text: "O serviço de imagens do Google está com erro ou fora do ar. Costuma voltar sozinho; tente de novo mais tarde." };
  return { text: "A imagem não pôde ser gerada ou gravada. O detalhe técnico está abaixo." };
}

async function imageHealth() {
  try {
    return await rpc("admin_image_health");
  } catch (error) {
    // Painel publicado antes da migração: segue sem o aviso.
    if (error.code === "PGRST202") return null;
    throw error;
  }
}

/** Aviso da Visão geral. Vazio quando as imagens saem e nenhuma peça ficou para trás. */
function imageAlert(health) {
  const box = h("div", { class: "aviso-imagens" });
  const refresh = async (result) => draw(await imageHealth(), result);

  function draw(state, result) {
    const pending = Number(state?.pending_items ?? 0);
    if (!state?.failing && pending === 0) {
      box.replaceChildren(result ? h("section", { class: "cartao aviso resolvido", role: "status" }, h("strong", {}, "Imagens refeitas"), h("p", {}, result)) : "");
      return;
    }
    const problem = state.code ? imageProblem(state.code, state.message) : null;
    const waiting = pending > 0 ? `${plural(pending, "peça", "peças")} de ${plural(Number(state.pending_users), "cliente", "clientes")} ${pending === 1 ? "está" : "estão"} com a foto original, sem o fundo removido.` : null;
    const previews = Number(state.tryon_failures);
    const status = h("p", { class: "apoio", role: "status" }, result ?? "");
    const button = h("button", { class: "botao", onclick: () => void run(pending, button, status) }, pending === 1 ? "Refazer 1 imagem" : `Refazer ${int.format(pending)} imagens`);

    box.replaceChildren(
      h(
        "section",
        { class: `cartao aviso${state.failing ? " grave" : ""}`, "aria-label": "Situação das imagens das peças" },
        h("strong", {}, state.failing ? "As imagens das peças pararam de ser geradas" : "Há peças sem a imagem tratada"),
        state.failing
          ? h("p", {}, `Falhando desde ${dayTime(state.since)}. ${problem.text} `, problem.link ? h("a", { href: problem.link[1], target: "_blank", rel: "noopener" }, problem.link[0]) : null)
          : h("p", {}, "O gerador está funcionando, mas estas peças falharam no cadastro e podem ser refeitas."),
        waiting ? h("p", {}, waiting) : null,
        state.failing && previews > 0 ? h("p", {}, `O provador também falhou ${plural(previews, "vez", "vezes")} nesse período.`) : null,
        pending > 0 ? h("div", { class: "aviso-acao" }, button, h("small", {}, `Custo estimado: ${usd(pending * IMAGE_COST_USD)}. A foto original é mantida.`)) : null,
        status,
        state.failing && state.message ? h("details", {}, h("summary", {}, "Detalhe técnico"), h("div", { class: "apoio tecnico" }, `${state.code}: ${state.message}`)) : null,
      ),
    );
  }

  async function run(total, button, status) {
    if (!confirm(`Refazer ${plural(total, "imagem", "imagens")}? O Google cobra cerca de ${usd(total * IMAGE_COST_USD)}.`)) return;
    button.disabled = true;
    let prepared = 0;
    let failed = 0;
    let stop = false;
    let runId;
    let stopped = null;
    let broken = null;
    const cancel = h("button", { class: "botao-texto", onclick: () => ((stop = true), (cancel.disabled = true), (cancel.textContent = "Parando…")) }, "Parar");
    button.after(cancel);
    // Um lote por vez. Sair desta página interrompe a rodada; o que já foi feito fica.
    while (!stop && box.isConnected) {
      status.textContent = `Refazendo: ${int.format(prepared + failed)} de ${int.format(total)}. Deixe esta página aberta.`;
      try {
        const batch = await callFunction("retry-item-images", runId ? { run: runId } : {});
        runId = batch.run;
        prepared += batch.prepared;
        failed += batch.failed;
        stopped = batch.stopped;
        if (batch.done) break;
      } catch (error) {
        if (error.code === "SIGNED_OUT") return void route();
        broken = error.code === "NOT_DEPLOYED" ? "A função retry-item-images ainda não foi publicada no servidor." : error.message;
        break;
      }
    }
    if (!box.isConnected) return;
    const summary = [
      prepared === 0 ? "Nenhuma imagem refeita." : `${plural(prepared, "imagem refeita", "imagens refeitas")}.`,
      stopped ? `Parou porque o gerador continua falhando: ${imageProblem(stopped.code, stopped.message).text}` : failed > 0 ? `${plural(failed, "peça falhou", "peças falharam")} de novo e ${failed === 1 ? "continua" : "continuam"} na lista.` : null,
      broken ? `Interrompido: ${broken}` : null,
    ];
    const text = summary.filter(Boolean).join(" ");
    try {
      await refresh(text);
    } catch {
      status.textContent = text;
      cancel.remove();
      button.disabled = false;
    }
  }

  draw(health);
  return box;
}

/** Confere se o alerta por e-mail está configurado, sem esperar uma falha de verdade. */
function alertTest() {
  const status = h("span", { role: "status" });
  const button = h(
    "button",
    {
      class: "botao-texto",
      onclick: async () => {
        button.disabled = true;
        status.textContent = "Enviando…";
        try {
          const { recipients } = await callFunction("test-image-alert");
          status.textContent = `Enviado para ${plural(recipients, "endereço", "endereços")}. Confira a caixa de entrada e o spam.`;
        } catch (error) {
          if (error.code === "SIGNED_OUT") return void route();
          status.textContent = error.message;
        }
        button.disabled = false;
      },
    },
    "Enviar e-mail de teste",
  );
  return h("p", { class: "apoio" }, "Alerta por e-mail quando as imagens param de ser geradas. ", button, " ", status);
}

async function overview() {
  let days = 30;
  const [data, daily, images] = await Promise.all([rpc("admin_overview"), rpc("admin_daily", { p_days: 90 }), imageHealth()]);
  const revenue = Object.entries(data.revenue_30d ?? {})
    .map(([currency, total]) => `${currency} ${Number(total).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
    .join(" · ");
  const usage = Object.entries(data.usage_30d ?? {}).sort((a, b) => b[1].cost - a[1].cost);

  const charts = h("div", { class: "graficos" });
  const drawCharts = () => {
    const slice = daily.slice(-days).map((row) => ({ ...row, day: new Date(`${row.day}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) }));
    charts.replaceChildren(
      barChart(slice.map((r) => ({ day: r.day, value: Number(r.signups) })), { label: "Novos cadastros", format: (v) => int.format(v) }),
      barChart(slice.map((r) => ({ day: r.day, value: Number(r.active_users) })), // A mesma pessoa conta em vários dias, então este não tem total do período.
      { label: "Clientes que usaram a IA", format: (v) => int.format(v), sum: false }),
      barChart(slice.map((r) => ({ day: r.day, value: Number(r.cost_usd) })), { label: "Custo de IA", format: (v) => usd(v) }),
    );
  };
  const range = h(
    "div",
    { class: "filtro", role: "group", "aria-label": "Período dos gráficos" },
    [7, 30, 90].map((n) =>
      h(
        "button",
        {
          class: n === days ? "ativo" : "",
          onclick: (event) => {
            days = n;
            for (const button of range.children) button.classList.toggle("ativo", button === event.currentTarget);
            drawCharts();
            dailyTable.replaceChildren(dailyRows());
          },
        },
        `${n} dias`,
      ),
    ),
  );
  const dailyRows = () =>
    table(
      [{ label: "Dia" }, { label: "Cadastros", num: true }, { label: "Clientes ativos", num: true }, { label: "Usos de IA", num: true }, { label: "Custo", num: true }],
      daily
        .slice(-days)
        .reverse()
        .map((row) =>
          h("tr", {}, h("td", {}, day(`${row.day}T12:00:00`)), h("td", { class: "num" }, int.format(row.signups)), h("td", { class: "num" }, int.format(row.active_users)), h("td", { class: "num" }, int.format(row.events)), h("td", { class: "num" }, usd(row.cost_usd))),
        ),
    );
  const dailyTable = h("div", {}, dailyRows());
  drawCharts();

  shell(
    "#/",
    [
      h("h1", {}, "Visão geral"),
      imageAlert(images),
      h(
        "section",
        { class: "numeros" },
        tile("Clientes", int.format(data.users), `${int.format(data.users_30d)} nos últimos 30 dias · ${int.format(data.users_7d)} em 7${data.users_unconfirmed ? ` · fora ${int.format(data.users_unconfirmed)} sem e-mail confirmado` : ""}`),
        tile("Ativados", int.format(data.activated), `${pct(data.activated, data.users)} da base tem 8 peças ou mais`),
        tile("Ativos em 30 dias", int.format(data.active_30d), `${pct(data.active_30d, data.users)} da base usou a IA`),
        tile("Assinantes pagantes", int.format(data.premium_paying), `${int.format(data.trials)} em teste · ${int.format(data.cancelling)} cancelando`),
        tile("Receita em 30 dias", revenue || "–", h("a", { href: "#/faturamento" }, "Bruta. Ver faturamento e líquido")),
        tile("Custo de IA em 30 dias", usd(data.cost_30d), data.active_30d > 0 ? `${usd(data.cost_30d / data.active_30d)} por cliente ativo` : "Estimado por chamada"),
      ),
      h("div", { class: "linha-titulo" }, h("h2", {}, "Evolução diária"), range),
      charts,
      h("details", {}, h("summary", {}, "Ver os números do período em tabela"), dailyTable),
      h("h2", {}, "Uso de IA por recurso, últimos 30 dias"),
      table(
        [{ label: "Recurso" }, { label: "Usos", num: true }, { label: "Clientes", num: true }, { label: "Custo", num: true }, { label: "Custo por uso", num: true }],
        usage.map(([kind, row]) =>
          h("tr", {}, h("td", {}, KINDS[kind] ?? kind), h("td", { class: "num" }, int.format(row.count)), h("td", { class: "num" }, int.format(row.users)), h("td", { class: "num" }, usd(row.cost)), h("td", { class: "num" }, usd(row.count > 0 ? row.cost / row.count : 0, 3))),
        ),
        "Nenhum uso de IA nos últimos 30 dias.",
      ),
      h("p", { class: "apoio" }, "Custos estimados em dólar pelos preços de tabela dos fornecedores no momento de cada chamada. A fatura de cada fornecedor é a referência."),
      alertTest(),
    ],
  );
}

const PAGE = 50;
async function clients(params) {
  const search = params.get("q") ?? "";
  const plan = params.get("plano") ?? "";
  const platform = params.get("aparelho") ?? "";
  const confirmed = params.get("email") ?? "";
  const page = Math.max(0, Number(params.get("p") ?? 0));
  const args = { p_search: search || null, p_plan: plan || null, p_limit: PAGE, p_offset: page * PAGE, p_platform: platform || null };
  // Se o banco ainda não tiver o filtro de e-mail confirmado, a lista abre sem ele.
  const rows = await rpc("admin_users", { ...args, p_confirmed: confirmed || null }).catch((e) => {
    if (e instanceof ApiError && e.code === "SIGNED_OUT") throw e;
    return rpc("admin_users", args);
  });
  const total = rows[0]?.total ?? 0;
  const pending = Number(rows[0]?.unconfirmed_total ?? 0);
  const go = (next) => {
    const query = new URLSearchParams();
    if (next.q) query.set("q", next.q);
    if (next.plano) query.set("plano", next.plano);
    if (next.aparelho) query.set("aparelho", next.aparelho);
    if (next.email) query.set("email", next.email);
    if (next.p) query.set("p", String(next.p));
    location.hash = `#/clientes${query.size ? `?${query}` : ""}`;
  };
  const input = h("input", { type: "search", placeholder: "Buscar por e-mail ou nome", value: search, "aria-label": "Buscar cliente" });
  const select = h(
    "select",
    { "aria-label": "Plano", onchange: () => current() },
    [["", "Todos os planos"], ["PREMIUM", "Premium"], ["FREE", "Grátis"]].map(([value, label]) => h("option", { value, selected: value === plan }, label)),
  );
  const device = h(
    "select",
    { "aria-label": "Aparelho", onchange: () => current() },
    [["", "Todos os aparelhos"], ["IOS", "iPhone"], ["ANDROID", "Android"], ["UNKNOWN", "Não identificado"]].map(([value, label]) => h("option", { value, selected: value === platform }, label)),
  );
  const email = h(
    "select",
    { "aria-label": "E-mail confirmado", onchange: () => current() },
    [["", "Todas as contas"], ["YES", "E-mail confirmado"], ["NO", "E-mail não confirmado"]].map(([value, label]) => h("option", { value, selected: value === confirmed }, label)),
  );
  function current() {
    go({ q: input.value.trim(), plano: select.value, aparelho: device.value, email: email.value });
  }
  shell(
    "#/clientes",
    [
      h("h1", {}, "Clientes"),
      h(
        "form",
        {
          class: "filtros",
          onsubmit: (event) => {
            event.preventDefault();
            current();
          },
        },
        input,
        select,
        device,
        email,
        h("button", { class: "botao", type: "submit" }, "Buscar"),
      ),
      h("p", { class: "apoio" }, `${int.format(total)} ${total === 1 ? "cliente" : "clientes"}${pending > 0 ? ` · ${int.format(pending)} ${pending === 1 ? "conta" : "contas"} sem e-mail confirmado no total` : ""}`),
      table(
        [{ label: "Cliente" }, { label: "Plano" }, { label: "Aparelho" }, { label: "Cadastro" }, { label: "Última atividade" }, { label: "Peças", num: true }, { label: "Looks", num: true }, { label: "Usos em 30 dias", num: true }, { label: "Custo em 30 dias", num: true }, { label: "Custo total", num: true }],
        rows.map((row) =>
          h(
            "tr",
            {},
            h("td", {}, h("a", { href: `#/cliente/${row.user_id}` }, row.email ?? "(sem e-mail)"), row.email_confirmed === false ? [" ", unconfirmedTag()] : null, row.first_name ? h("small", {}, row.first_name) : null),
            h("td", {}, planTag(row.plan), row.plan === "PREMIUM" && row.subscription_status ? h("small", {}, STATUS[row.subscription_status] ?? row.subscription_status) : null),
            h("td", {}, PLATFORMS[row.platform] ?? "–"),
            h("td", {}, day(row.created_at)),
            h("td", {}, day(row.last_activity_at ?? row.last_sign_in_at)),
            h("td", { class: "num" }, int.format(row.items)),
            h("td", { class: "num" }, int.format(row.looks)),
            h("td", { class: "num" }, int.format(row.events_30d)),
            h("td", { class: "num" }, usd(row.cost_30d)),
            h("td", { class: "num" }, usd(row.cost_total)),
          ),
        ),
        "Nenhum cliente encontrado.",
      ),
      h(
        "div",
        { class: "paginas" },
        h("button", { class: "botao-texto", disabled: page === 0, onclick: () => go({ q: search, plano: plan, aparelho: platform, email: confirmed, p: page - 1 }) }, "‹ Anterior"),
        h("span", {}, `Página ${page + 1} de ${Math.max(1, Math.ceil(total / PAGE))}`),
        h("button", { class: "botao-texto", disabled: (page + 1) * PAGE >= total, onclick: () => go({ q: search, plano: plan, aparelho: platform, email: confirmed, p: page + 1 }) }, "Próxima ›"),
      ),
    ],
  );
}

async function client(id) {
  const [data, quota, device, referral] = await Promise.all([
    rpc("admin_user", { p_user: id }),
    // Se a função ainda não existir no banco, a ficha abre sem o quadro de limites.
    rpc("admin_user_quota", { p_user: id }).catch(() => null),
    rpc("admin_user_platform", { p_user: id }).catch(() => null),
    // Se a função ainda não existir no banco, a ficha abre sem a indicação.
    rpc("admin_user_referral", { p_user: id }).catch(() => null),
  ]);
  const sub = data.subscription;
  const months = [...new Set(data.usage_by_month.map((row) => row.month))].sort().reverse();
  const fact = (label, value) => h("div", {}, h("dt", {}, label), h("dd", {}, value));
  const act = async (action, done) => {
    try {
      await action();
      await client(id);
      alert(done);
    } catch (e) {
      if (e instanceof ApiError && e.code === "SIGNED_OUT") return route();
      alert(e.message);
    }
  };
  const courtesyDate = h("input", { type: "date", "aria-label": "Premium de cortesia até", min: new Date().toISOString().slice(0, 10) });
  const creditAmount = h("input", { type: "number", min: "-500", max: "500", step: "1", value: "10", "aria-label": "Quantidade de créditos" });

  shell(
    "#/clientes",
    [
      h("p", {}, h("a", { href: "#/clientes" }, "‹ Clientes")),
      h("div", { class: "linha-titulo" }, h("h1", {}, data.email ?? "(sem e-mail)"), planTag(data.plan)),
      h(
        "section",
        { class: "cartao" },
        h(
          "dl",
          { class: "fatos" },
          fact("Nome", data.profile?.first_name ?? "–"),
          fact("Cadastro", day(data.created_at)),
          // Sem o campo (banco antigo), a linha não aparece. Conta com e-mail e sem a data nunca digitou o código.
          data.email_confirmed_at === undefined || !data.email ? null : fact("E-mail", data.email_confirmed_at ? `Confirmado em ${dayTime(data.email_confirmed_at)}` : unconfirmedTag()),
          fact("Último acesso", dayTime(data.last_sign_in_at)),
          fact("Entrou com", (data.providers ?? []).join(", ") || "–"),
          fact("Aparelho", device ? [PLATFORMS[device.platform] ?? device.platform, device.app_version ? ` · versão ${device.app_version}` : "", h("small", {}, PLATFORM_SOURCES[device.source] ?? "")] : "Não identificado"),
          fact("Onboarding", data.profile?.onboarding_completed_at ? `Concluído em ${day(data.profile.onboarding_completed_at)}` : "Não concluído"),
          fact("Estilo atual → desejado", `${data.profile?.primary_current ?? "–"} → ${data.profile?.primary_desired ?? "–"}`),
          fact(
            "Indicado por",
            referral ? h("a", { href: `#/influenciador/${referral.influencer_id}` }, `${referral.name} (${referral.code})`) : "–",
          ),
          fact("Uso do app (PostHog)", posthogLinks(id)),
          fact("Notificações", h("a", { href: `#/notificacoes?cliente=${encodeURIComponent(id)}` }, "Enviar notificação para este cliente")),
        ),
      ),
      h("h2", {}, "Assinatura"),
      h(
        "section",
        { class: "cartao" },
        h(
          "dl",
          { class: "fatos" },
          fact("Situação", sub?.plan === "PREMIUM" ? (STATUS[sub.status] ?? sub.status) : "Sem assinatura"),
          fact("Produto", sub?.product_id ?? "–"),
          fact("Loja", sub?.store ? `${sub.store}${sub.sandbox ? " (teste)" : ""}` : "–"),
          fact("Fim do período", day(sub?.period_ends_at)),
          fact("Renova", sub?.plan === "PREMIUM" ? (sub.will_renew ? "Sim" : "Não") : "–"),
          fact("Cortesia até", day(sub?.courtesy_until)),
          fact("Créditos do provador", int.format(data.credits)),
        ),
        h(
          "div",
          { class: "acoes" },
          h(
            "div",
            {},
            courtesyDate,
            h(
              "button",
              {
                class: "botao",
                onclick: () => {
                  if (!courtesyDate.value) return alert("Escolha a data.");
                  if (confirm(`Dar Premium de cortesia a ${data.email} até ${day(`${courtesyDate.value}T12:00:00`)}?`)) {
                    void act(() => rpc("admin_set_courtesy", { p_user: id, p_until: new Date(`${courtesyDate.value}T23:59:59`).toISOString() }), "Cortesia gravada.");
                  }
                },
              },
              "Dar Premium de cortesia",
            ),
            sub?.courtesy_until
              ? h(
                  "button",
                  {
                    class: "botao-texto",
                    onclick: () => {
                      if (confirm("Tirar a cortesia deste cliente?")) void act(() => rpc("admin_set_courtesy", { p_user: id, p_until: null }), "Cortesia removida.");
                    },
                  },
                  "Tirar cortesia",
                )
              : null,
          ),
          h(
            "div",
            {},
            creditAmount,
            h(
              "button",
              {
                class: "botao",
                onclick: () => {
                  const amount = Math.trunc(Number(creditAmount.value));
                  if (!amount) return alert("Informe a quantidade (negativa para tirar).");
                  if (confirm(`${amount > 0 ? "Dar" : "Tirar"} ${Math.abs(amount)} créditos do provador ${amount > 0 ? "a" : "de"} ${data.email}?`)) {
                    void act(() => rpc("admin_grant_credits", { p_user: id, p_amount: amount }), "Créditos atualizados.");
                  }
                },
              },
              "Ajustar créditos",
            ),
          ),
        ),
      ),
      ...quotaSection(data, quota),
      h("h2", {}, "Engajamento"),
      h(
        "section",
        { class: "numeros" },
        tile("Peças", int.format(data.counts.items)),
        tile("Looks gerados", int.format(data.counts.looks), `${int.format(data.counts.looks_worn)} usados · ${int.format(data.counts.looks_favorited)} favoritos`),
        tile("Desejos", int.format(data.counts.wishes), `${int.format(data.counts.wishes_purchased)} comprados`),
        tile("Prévias do provador", int.format(data.counts.previews)),
        tile("Denúncias enviadas", int.format(data.counts.reports)),
      ),
      h("h2", {}, "Uso de IA por mês"),
      table(
        [{ label: "Mês" }, ...Object.values(KINDS).map((label) => ({ label, num: true })), { label: "Custo", num: true }],
        months.map((month) => {
          const rows = data.usage_by_month.filter((row) => row.month === month);
          return h(
            "tr",
            {},
            h("td", {}, month.split("-").reverse().join("/")),
            Object.keys(KINDS).map((kind) => h("td", { class: "num" }, int.format(rows.find((row) => row.kind === kind)?.count ?? 0))),
            h("td", { class: "num" }, usd(rows.reduce((sum, row) => sum + Number(row.cost), 0))),
          );
        }),
        "Este cliente ainda não usou recursos de IA.",
      ),
      h("h2", {}, "Histórico de cobrança"),
      table(
        [{ label: "Data" }, { label: "Evento" }, { label: "Produto" }, { label: "Loja" }, { label: "Valor", num: true }],
        data.billing_events.map((event) =>
          h("tr", {}, h("td", {}, dayTime(event.created_at)), h("td", {}, EVENTS[event.type] ?? event.type), h("td", {}, event.product_id ?? "–"), h("td", {}, `${event.store ?? "–"}${event.environment === "SANDBOX" ? " (teste)" : ""}`), h("td", { class: "num" }, event.price === null ? "–" : `${event.currency ?? ""} ${Number(event.price).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`)),
        ),
        "Nenhum evento de cobrança.",
      ),
    ],
  );
}

// ---------- influenciadores

const LINK_BASE = "https://www.appvesto.com.br/i/";
const money = (byCurrency, factor = 1) =>
  Object.entries(byCurrency ?? {})
    .map(([currency, total]) => `${currency} ${(Number(total) * factor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
    .join(" · ") || "–";

/** Código aleatório de 8 caracteres, sem letras e números que se confundem (0/O, 1/I). */
function randomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return [...crypto.getRandomValues(new Uint8Array(8))].map((n) => alphabet[n % alphabet.length]).join("");
}

function copyButton(text, label = "Copiar link") {
  const button = h(
    "button",
    {
      class: "botao-texto",
      type: "button",
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(text);
          button.textContent = "Copiado";
        } catch {
          prompt("Copie o link:", text);
        }
        setTimeout(() => (button.textContent = label), 1600);
      },
    },
    label,
  );
  return button;
}

const PERIODS = [["30", "30 dias"], ["90", "90 dias"], ["", "Desde o início"]];
function periodFilter(current, go) {
  return h(
    "div",
    { class: "filtro", role: "group", "aria-label": "Período" },
    PERIODS.map(([value, label]) => h("button", { class: value === current ? "ativo" : "", onclick: () => go(value) }, label)),
  );
}

async function influencers(params) {
  const period = params.get("d") ?? "30";
  const rows = await rpc("admin_influencers", { p_days: period ? Number(period) : null });
  const sum = (key) => rows.reduce((total, row) => total + Number(row[key]), 0);
  const revenue = {};
  const commission = {};
  for (const row of rows) {
    for (const [currency, total] of Object.entries(row.revenue ?? {})) {
      revenue[currency] = (revenue[currency] ?? 0) + Number(total);
      commission[currency] = (commission[currency] ?? 0) + (Number(total) * Number(row.commission_percent)) / 100;
    }
  }
  shell("#/influenciadores", [
    h("div", { class: "linha-titulo" }, h("h1", {}, "Influenciadores"), h("a", { class: "botao", href: "#/influenciador/novo" }, "Novo influenciador")),
    h("div", { class: "linha-titulo" }, h("p", { class: "apoio" }, `${int.format(rows.length)} ${rows.length === 1 ? "parceiro" : "parceiros"}`), periodFilter(period, (value) => (location.hash = `#/influenciadores${value === "30" ? "" : `?d=${value}`}`))),
    h(
      "section",
      { class: "numeros" },
      tile("Visitas aos links", int.format(sum("visits"))),
      tile("Idas à loja", int.format(sum("store_clicks")), `${pct(sum("store_clicks"), sum("visits"))} das visitas`),
      tile("Cadastros", int.format(sum("signups")), `${pct(sum("signups"), sum("visits"))} das visitas`),
      tile("Assinantes", int.format(sum("subscribers")), `${int.format(sum("trials"))} começaram teste grátis`),
      tile("Receita", money(revenue), "Bruta, antes da taxa das lojas"),
      tile("Comissão estimada", money(commission), "Pelo percentual de cada parceiro"),
    ),
    table(
      [{ label: "Influenciador" }, { label: "Código" }, { label: "Visitas", num: true }, { label: "Idas à loja", num: true }, { label: "Cadastros", num: true }, { label: "Testes", num: true }, { label: "Assinantes", num: true }, { label: "Premium hoje", num: true }, { label: "Receita", num: true }, { label: "Comissão", num: true }, { label: "Link" }],
      rows.map((row) =>
        h(
          "tr",
          {},
          h("td", {}, h("a", { href: `#/influenciador/${row.id}` }, row.name), row.handle ? h("small", {}, row.handle) : null),
          h("td", {}, row.code, row.active ? null : h("small", {}, "Pausado")),
          h("td", { class: "num" }, int.format(row.visits)),
          h("td", { class: "num" }, int.format(row.store_clicks)),
          h("td", { class: "num" }, int.format(row.signups)),
          h("td", { class: "num" }, int.format(row.trials)),
          h("td", { class: "num" }, int.format(row.subscribers)),
          h("td", { class: "num" }, int.format(row.premium_now)),
          h("td", { class: "num" }, money(row.revenue)),
          h("td", { class: "num" }, Number(row.commission_percent) > 0 ? money(row.revenue, Number(row.commission_percent) / 100) : "–"),
          h("td", {}, copyButton(LINK_BASE + row.code)),
        ),
      ),
      "Nenhum influenciador cadastrado. Clique em “Novo influenciador” para começar.",
    ),
    h("p", { class: "apoio" }, "Visitas e idas à loja vêm do link de cada parceiro. Cadastros são contas vinculadas ao código (automático no Android, digitado no iPhone). Assinantes e receita contam só compras reais, não as de teste. “Premium hoje” não depende do período."),
  ]);
}

const SAVE_ERRORS = {
  INVALID_NAME: "Informe o nome, com 2 a 80 caracteres.",
  INVALID_CODE: "O código precisa ter de 4 a 20 letras ou números, sem espaços.",
  INVALID_COMMISSION: "A comissão deve ficar entre 0 e 100%.",
  CODE_TAKEN: "Este código já é de outro influenciador.",
};

/** Formulário de cadastro (current nulo) ou de edição. */
function influencerFields(current) {
  const name = h("input", { type: "text", required: true, maxlength: "80", value: current?.name ?? "", placeholder: "Nome do influenciador" });
  const handle = h("input", { type: "text", maxlength: "80", value: current?.handle ?? "", placeholder: "@perfil ou link (opcional)" });
  const code = h("input", { type: "text", required: true, maxlength: "20", value: current?.code ?? "", placeholder: "Ex.: JOAO10", autocapitalize: "characters", spellcheck: "false" });
  const commission = h("input", { type: "number", min: "0", max: "100", step: "0.5", value: String(Number(current?.commission_percent ?? 0)), "aria-label": "Comissão em %" });
  const notes = h("input", { type: "text", maxlength: "1000", value: current?.notes ?? "", placeholder: "Combinados, contato, prazo (opcional)" });
  const active = h("input", { type: "checkbox", checked: current ? current.active : true });
  const preview = h("small", {}, "");
  const sync = () => {
    code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    preview.textContent = code.value ? `Link: ${LINK_BASE}${code.value}` : "O link do parceiro aparece aqui.";
  };
  code.addEventListener("input", sync);
  sync();
  const error = h("p", { class: "erro", role: "alert" }, "");
  const button = h("button", { class: "botao", type: "submit" }, current ? "Salvar alterações" : "Cadastrar");
  const field = (label, ...controls) => h("label", { class: "campo" }, h("span", {}, label), ...controls);
  return h(
    "form",
    {
      class: "cartao formulario",
      onsubmit: async (event) => {
        event.preventDefault();
        if (current && code.value !== current.code && !confirm(`Trocar o código de ${current.code} para ${code.value}? O link antigo para de funcionar.`)) return;
        button.disabled = true;
        error.textContent = "";
        try {
          const id = await rpc("admin_save_influencer", {
            p_id: current?.id ?? null,
            p_name: name.value,
            p_code: code.value,
            p_handle: handle.value,
            p_commission: Number(commission.value || 0),
            p_notes: notes.value,
            p_active: active.checked,
          });
          if (location.hash === `#/influenciador/${id}`) await route();
          else location.hash = `#/influenciador/${id}`;
        } catch (e) {
          if (e instanceof ApiError && e.code === "SIGNED_OUT") return route();
          error.textContent = SAVE_ERRORS[e.message] ?? e.message;
          button.disabled = false;
        }
      },
    },
    field("Nome", name),
    field("Perfil", handle),
    field(
      "Código (um por influenciador)",
      h("div", { class: "codigo" }, code, h("button", { class: "botao-texto", type: "button", onclick: () => { code.value = randomCode(); sync(); } }, "Gerar código aleatório")),
      preview,
    ),
    field("Comissão sobre a receita (%)", commission),
    field("Observações", notes),
    h("label", { class: "marcar" }, active, h("span", {}, "Parceria ativa (desmarque para pausar o link e o código)")),
    h("div", {}, button),
    error,
  );
}

function influencerForm() {
  shell("#/influenciadores", [h("p", {}, h("a", { href: "#/influenciadores" }, "‹ Influenciadores")), h("h1", {}, "Novo influenciador"), influencerFields(null)]);
}

async function influencer(id, params) {
  const days = Number(params.get("d") ?? 30) === 90 ? 90 : 30;
  const [data, list] = await Promise.all([rpc("admin_influencer", { p_id: id, p_days: days }), rpc("admin_influencers", { p_days: days })]);
  const info = data.influencer;
  const totals = list.find((row) => row.id === id) ?? {};
  const link = LINK_BASE + info.code;
  const fact = (label, value) => h("div", {}, h("dt", {}, label), h("dd", {}, value));
  const short = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const series = (key) => data.daily.map((row) => ({ day: short(row.day), value: Number(row[key]) }));
  const platforms = data.platforms ?? {};
  const visitsAll = Object.values(platforms).reduce((total, n) => total + Number(n), 0);
  shell("#/influenciadores", [
    h("p", {}, h("a", { href: "#/influenciadores" }, "‹ Influenciadores")),
    h("div", { class: "linha-titulo" }, h("h1", {}, info.name), h("span", { class: `tag ${info.active ? "tag-forte" : ""}` }, info.active ? "Ativo" : "Pausado")),
    h(
      "section",
      { class: "cartao" },
      h(
        "dl",
        { class: "fatos" },
        fact("Código", info.code),
        fact("Link", h("span", {}, h("a", { href: link, target: "_blank", rel: "noopener" }, link), " ", copyButton(link))),
        fact("Perfil", info.handle ?? "–"),
        fact("Comissão", Number(info.commission_percent) > 0 ? `${Number(info.commission_percent).toLocaleString("pt-BR")}% da receita` : "Não definida"),
        fact("Parceiro desde", day(info.created_at)),
        fact("Observações", info.notes ?? "–"),
      ),
    ),
    h(
      "div",
      { class: "linha-titulo" },
      h("h2", {}, "Resultado"),
      h(
        "div",
        { class: "filtro", role: "group", "aria-label": "Período" },
        [30, 90].map((n) => h("button", { class: n === days ? "ativo" : "", onclick: () => (location.hash = `#/influenciador/${id}${n === 30 ? "" : "?d=90"}`) }, `${n} dias`)),
      ),
    ),
    h(
      "section",
      { class: "numeros" },
      tile("Visitas ao link", int.format(totals.visits ?? 0)),
      tile("Idas à loja", int.format(totals.store_clicks ?? 0), `${pct(totals.store_clicks, totals.visits)} das visitas`),
      tile("Cadastros", int.format(totals.signups ?? 0), `${pct(totals.signups, totals.visits)} das visitas`),
      tile("Testes grátis", int.format(totals.trials ?? 0), `${pct(totals.trials, totals.signups)} dos cadastros`),
      tile("Assinantes", int.format(totals.subscribers ?? 0), `${pct(totals.subscribers, totals.signups)} dos cadastros · ${int.format(totals.premium_now ?? 0)} Premium hoje`),
      tile("Receita", money(totals.revenue), Number(info.commission_percent) > 0 ? `Comissão estimada: ${money(totals.revenue, Number(info.commission_percent) / 100)}` : "Bruta, antes da taxa das lojas"),
    ),
    h(
      "div",
      { class: "graficos" },
      barChart(series("visits"), { label: "Visitas ao link", format: (v) => int.format(v) }),
      barChart(series("store_clicks"), { label: "Idas à loja", format: (v) => int.format(v) }),
      barChart(series("signups"), { label: "Cadastros com o código", format: (v) => int.format(v) }),
    ),
    h("p", { class: "apoio" }, visitsAll > 0 ? `Visitas desde o início: ${int.format(platforms.IOS ?? 0)} de iPhone, ${int.format(platforms.ANDROID ?? 0)} de Android e ${int.format(platforms.OTHER ?? 0)} de computador ou outros.` : "O link ainda não recebeu visitas."),
    h("h2", {}, "Contas vinculadas"),
    table(
      [{ label: "Cliente" }, { label: "Vínculo" }, { label: "Como" }, { label: "Plano" }, { label: "Receita", num: true }],
      data.users.map((user) =>
        h(
          "tr",
          {},
          h("td", {}, user.user_id ? h("a", { href: `#/cliente/${user.user_id}` }, user.email ?? "(sem e-mail)") : "(conta excluída)"),
          h("td", {}, day(user.linked_at)),
          h("td", {}, user.source === "LINK" ? "Pelo link" : "Digitou o código"),
          h("td", {}, user.plan ? planTag(user.plan) : "–", user.plan === "PREMIUM" && user.subscription_status ? h("small", {}, STATUS[user.subscription_status] ?? user.subscription_status) : null),
          h("td", { class: "num" }, Number(user.revenue) !== 0 ? Number(user.revenue).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "–"),
        ),
      ),
      "Nenhuma conta usou este código ainda.",
    ),
    h("details", {}, h("summary", {}, "Editar cadastro"), h("div", {}, influencerFields(info))),
  ]);
}

// ---------- faturamento

const REVENUE_KINDS = { NEW: "Novas assinaturas", RENEWAL: "Renovações", CREDITS: "Créditos do provador", REFUND: "Reembolsos" };
const PRODUCTS = {
  vestory_premium_mensal: "Premium mensal",
  vestory_premium_anual: "Premium anual",
  "vestory_premium:mensal": "Premium mensal",
  "vestory_premium:anual": "Premium anual",
  vestory_premium_anual_oferta: "Premium anual (oferta de desistência)",
  vestory_premium_mensal_oferta: "Premium mensal (oferta de desistência)",
  "vestory_premium:anual-oferta": "Premium anual (oferta de desistência)",
  "vestory_premium:mensal-oferta": "Premium mensal (oferta de desistência)",
  vestory_provador_10: "Provador, 10 créditos",
  vestory_provador_30: "Provador, 30 créditos",
};
const STORES = { APP_STORE: "App Store", PLAY_STORE: "Google Play", MAC_APP_STORE: "Mac App Store", STRIPE: "Stripe", PROMOTIONAL: "Cortesia" };

const cash = (currency, value) => {
  const number = Number(value ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${currency === "BRL" ? "R$" : currency} ${number}`;
};
const isoDay = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const fromIso = (iso) => new Date(`${iso}T12:00:00`);

/** Períodos prontos: devolvem [de, até] em AAAA-MM-DD; "tudo" não tem início. */
const REVENUE_PERIODS = [
  ["7", "7 dias"],
  ["30", "30 dias"],
  ["90", "90 dias"],
  ["mes", "Este mês"],
  ["mes-passado", "Mês passado"],
  ["ano", "Este ano"],
  ["tudo", "Desde o início"],
];
function periodRange(key) {
  const today = new Date();
  const back = (days) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + 1);
  if (key === "mes") return [isoDay(new Date(today.getFullYear(), today.getMonth(), 1)), isoDay(today)];
  if (key === "mes-passado") return [isoDay(new Date(today.getFullYear(), today.getMonth() - 1, 1)), isoDay(new Date(today.getFullYear(), today.getMonth(), 0))];
  if (key === "ano") return [isoDay(new Date(today.getFullYear(), 0, 1)), isoDay(today)];
  if (key === "tudo") return [null, isoDay(today)];
  return [isoDay(back(Number(key) || 30)), isoDay(today)];
}

async function revenue(params) {
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const custom = ISO.test(params.get("de") ?? "") && ISO.test(params.get("ate") ?? "");
  const preset = custom ? null : REVENUE_PERIODS.some(([key]) => key === params.get("p")) ? params.get("p") : "30";
  const [from, to] = custom ? [params.get("de"), params.get("ate")] : periodRange(preset);
  const data = await rpc("admin_revenue", { p_from: from, p_to: to });

  // A tela trabalha com uma moeda principal (a de maior faturamento); as outras aparecem numa nota.
  const currencies = Object.keys(data.totals).sort((a, b) => Number(data.totals[b].gross) - Number(data.totals[a].gross));
  const main = currencies[0] ?? "BRL";
  const total = data.totals[main] ?? { sales: 0, refunds: 0, gross: 0, net: 0, purchases: 0, refund_count: 0, buyers: 0, estimated: 0 };
  const gross = Number(total.gross);
  const net = Number(total.net);
  const before = data.previous[main];
  const versus = (now, then) => {
    if (!from || !before || Number(then) <= 0) return null;
    const change = Math.round(((now - Number(then)) / Number(then)) * 100);
    return `${change > 0 ? "+" : ""}${change}% sobre o período anterior (${cash(main, then)})`;
  };

  // Série sem buracos: um ponto por dia, ou por mês em períodos longos.
  const monthly = data.granularity === "month";
  const byBucket = new Map(data.series.filter((row) => row.currency === main).map((row) => [row.bucket, row]));
  const points = [];
  const end = fromIso(data.to);
  for (let cursor = fromIso(data.from); cursor <= end; ) {
    const bucket = monthly ? isoDay(cursor).slice(0, 7) : isoDay(cursor);
    const row = byBucket.get(bucket);
    points.push({
      label: monthly ? cursor.toLocaleDateString("pt-BR", { month: "2-digit", year: "2-digit" }) : cursor.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      full: monthly ? cursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }) : day(cursor.toISOString()),
      gross: Number(row?.gross ?? 0),
      net: Number(row?.net ?? 0),
    });
    if (monthly) cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1, 12);
    else cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 12);
  }

  const go = (query) => (location.hash = `#/faturamento${query ? `?${query}` : ""}`);
  const inputFrom = h("input", { type: "date", value: data.from, max: isoDay(new Date()), "aria-label": "De" });
  const inputTo = h("input", { type: "date", value: data.to, max: isoDay(new Date()), "aria-label": "Até" });
  const rangeError = h("p", { class: "erro" });
  const share = (part) => (gross > 0 ? `${Math.round((Number(part) / gross) * 100)}%` : "–");
  const breakdown = (title, rows, name) => [
    h("h2", {}, title),
    table(
      [{ label: title.replace("Por ", "").replace(/^./, (c) => c.toUpperCase()) }, { label: "Compras", num: true }, { label: "Bruto", num: true }, { label: "Líquido", num: true }, { label: "Parte do bruto", num: true }],
      // Junta linhas com o mesmo nome (o mesmo plano tem um id em cada loja).
      [...rows
        .filter((row) => row.currency === main)
        .reduce((groups, row) => {
          const key = name(row);
          const group = groups.get(key) ?? { ...row, count: 0, gross: 0, net: 0 };
          groups.set(key, { ...group, count: Number(group.count) + Number(row.count), gross: Number(group.gross) + Number(row.gross), net: Number(group.net) + Number(row.net) });
          return groups;
        }, new Map())
        .values()]
        .sort((x, y) => y.gross - x.gross)
        .map((row) => h("tr", {}, h("td", {}, name(row)), h("td", { class: "num" }, int.format(row.count)), h("td", { class: "num" }, cash(main, row.gross)), h("td", { class: "num" }, cash(main, row.net)), h("td", { class: "num" }, Number(row.gross) > 0 ? share(row.gross) : "–"))),
      "Nenhuma compra no período.",
    ),
  ];
  const others = currencies.slice(1).map((currency) => `${cash(currency, data.totals[currency].gross)} bruto e ${cash(currency, data.totals[currency].net)} líquido`);

  shell("#/faturamento", [
    h("h1", {}, "Faturamento"),
    h(
      "div",
      { class: "linha-titulo" },
      h(
        "div",
        { class: "filtro", role: "group", "aria-label": "Período" },
        REVENUE_PERIODS.map(([key, label]) => h("button", { class: key === preset ? "ativo" : "", onclick: () => go(key === "30" ? "" : `p=${key}`) }, label)),
      ),
      h(
        "form",
        {
          class: "datas",
          onsubmit: (event) => {
            event.preventDefault();
            if (!inputFrom.value || !inputTo.value) return (rangeError.textContent = "Escolha as duas datas.");
            if (inputFrom.value > inputTo.value) return (rangeError.textContent = "A data inicial precisa vir antes da final.");
            go(`de=${inputFrom.value}&ate=${inputTo.value}`);
          },
        },
        h("label", {}, "De", inputFrom),
        h("label", {}, "Até", inputTo),
        h("button", { class: "botao", type: "submit" }, "Aplicar"),
      ),
    ),
    rangeError,
    h("p", { class: "apoio" }, `${day(fromIso(data.from).toISOString())} a ${day(fromIso(data.to).toISOString())}${custom ? " · período escolhido" : ""}`),
    h(
      "section",
      { class: "numeros" },
      tile("Faturamento bruto", cash(main, gross), versus(gross, before?.gross) ?? "O que os clientes pagaram, já sem os reembolsos"),
      tile("Líquido estimado", cash(main, net), versus(net, before?.net) ?? `${gross > 0 ? `${Math.round((net / gross) * 100)}% do bruto, ` : ""}depois das lojas e impostos`),
      tile("Lojas e impostos", cash(main, gross - net), gross > 0 ? `${Math.round(((gross - net) / gross) * 100)}% do bruto` : "Comissão das lojas e impostos"),
      tile("Reembolsos", cash(main, total.refunds), `${int.format(total.refund_count)} ${Number(total.refund_count) === 1 ? "devolução" : "devoluções"} no período`),
      tile("Compras", int.format(total.purchases), `${int.format(total.buyers)} ${Number(total.buyers) === 1 ? "cliente" : "clientes"} · ${cash(main, Number(total.purchases) > 0 ? Number(total.sales) / Number(total.purchases) : 0)} por compra`),
      tile("Custo de IA", usd(data.ai_cost_usd), "No mesmo período, em dólar"),
    ),
    others.length > 0 ? h("p", { class: "apoio" }, `Também houve vendas em outras moedas, fora dos números acima: ${others.join("; ")}.`) : null,
    h(
      "div",
      { class: "graficos" },
      barChart(points.map((point) => ({ day: point.label, value: point.gross })), { label: monthly ? "Faturamento bruto por mês" : "Faturamento bruto", format: (v) => cash(main, v) }),
      barChart(points.map((point) => ({ day: point.label, value: point.net })), { label: monthly ? "Líquido estimado por mês" : "Líquido estimado", format: (v) => cash(main, v) }),
    ),
    h(
      "details",
      {},
      h("summary", {}, `Ver os números por ${monthly ? "mês" : "dia"} em tabela`),
      h(
        "div",
        {},
        table(
          [{ label: monthly ? "Mês" : "Dia" }, { label: "Bruto", num: true }, { label: "Líquido", num: true }],
          [...points].reverse().map((point) => h("tr", {}, h("td", {}, point.full), h("td", { class: "num" }, cash(main, point.gross)), h("td", { class: "num" }, cash(main, point.net)))),
        ),
      ),
    ),
    ...breakdown("Por tipo de compra", data.by_kind, (row) => REVENUE_KINDS[row.kind] ?? row.kind),
    ...breakdown("Por produto", data.by_product, (row) => PRODUCTS[row.product_id] ?? row.product_id),
    ...breakdown("Por loja", data.by_store, (row) => STORES[row.store] ?? row.store),
    h("h2", {}, "Últimas transações do período"),
    table(
      [{ label: "Data" }, { label: "Cliente" }, { label: "Tipo" }, { label: "Produto" }, { label: "Loja" }, { label: "Bruto", num: true }, { label: "Líquido", num: true }],
      data.transactions.map((row) =>
        h(
          "tr",
          {},
          h("td", {}, dayTime(row.at)),
          h("td", {}, row.user_id ? h("a", { href: `#/cliente/${row.user_id}` }, row.email ?? "(sem e-mail)") : "(conta excluída)"),
          h("td", {}, REVENUE_KINDS[row.kind] ?? row.kind),
          h("td", {}, PRODUCTS[row.product_id] ?? row.product_id),
          h("td", {}, STORES[row.store] ?? row.store),
          h("td", { class: "num" }, cash(row.currency, row.gross)),
          h("td", { class: "num" }, cash(row.currency, row.net), row.estimated ? h("small", {}, "estimado em 70%") : null),
        ),
      ),
      "Nenhuma compra no período.",
    ),
    data.transactions.length === 100 ? h("p", { class: "apoio" }, "A lista mostra as 100 transações mais recentes; os totais acima consideram todas.") : null,
    h(
      "p",
      { class: "apoio" },
      "Bruto é o valor pago pelos clientes, menos reembolsos. Líquido desconta a comissão da loja e os impostos que o RevenueCat informa em cada compra; é uma estimativa, e o extrato da App Store e do Google Play é a referência para o que cai na conta. Só entram compras reais, não as de teste, e o teste grátis não conta até a primeira cobrança.",
      Number(total.estimated) > 0 ? ` ${int.format(total.estimated)} ${Number(total.estimated) === 1 ? "transação veio" : "transações vieram"} sem a taxa informada e ${Number(total.estimated) === 1 ? "foi calculada" : "foram calculadas"} com 30% de comissão.` : "",
    ),
  ]);
}

// ---------- notificações

const AUDIENCES = {
  NO_ACCOUNT: "Baixou o app e ainda não criou conta",
  ALL: "Todos os aparelhos",
  ACCOUNT: "Quem está com a conta aberta no app",
  FREE: "Plano Grátis",
  PREMIUM: "Plano Premium",
  USER: "Um cliente",
};
const PUSH_TITLE_MAX = 65;
const PUSH_BODY_MAX = 240;

async function notifications(params) {
  const clientId = params.get("cliente");
  // Confere os recibos dos envios anteriores sem segurar a tela: aparelhos que saíram deixam de contar.
  void callFunction("send-push", { action: "receipts" }).catch(() => undefined);
  const [audience, campaigns, target] = await Promise.all([
    rpc("admin_push_audience", { p_user: clientId }),
    rpc("admin_push_campaigns", { p_limit: 30 }),
    clientId ? rpc("admin_user", { p_user: clientId }).catch(() => null) : null,
  ]);
  const targetLabel = target?.email ?? target?.profile?.name ?? "cliente escolhido";

  const title = h("input", { type: "text", required: true, maxlength: String(PUSH_TITLE_MAX), placeholder: "Ex.: Seu guarda-roupa está esperando" });
  const body = h("textarea", { required: true, maxlength: String(PUSH_BODY_MAX), rows: "3", placeholder: "Ex.: Crie a sua conta e monte o primeiro look em poucos minutos." });
  const options = Object.entries(AUDIENCES).filter(([key]) => key !== "USER" || clientId);
  const who = h("select", { "aria-label": "Público" }, ...options.map(([key, label]) => h("option", { value: key }, key === "USER" ? `Só ${targetLabel}` : label)));
  who.value = clientId ? "USER" : "NO_ACCOUNT";
  const system = h("select", { "aria-label": "Sistema" }, h("option", { value: "" }, "iPhone e Android"), h("option", { value: "IOS" }, "Só iPhone"), h("option", { value: "ANDROID" }, "Só Android"));
  const reach = h("p", { class: "apoio", role: "status" }, "");
  const titleCount = h("small", {}, "");
  const bodyCount = h("small", {}, "");
  const previewTitle = h("strong", {}, "");
  const previewBody = h("span", {}, "");
  const error = h("p", { class: "erro", role: "alert" }, "");
  const done = h("p", { class: "sucesso", role: "status" }, "");
  const button = h("button", { class: "botao", type: "submit" }, "Enviar notificação");

  const devices = () => {
    const counts = audience?.[who.value] ?? {};
    return system.value ? Number(counts[system.value] ?? 0) : Number(counts.IOS ?? 0) + Number(counts.ANDROID ?? 0);
  };
  const sync = () => {
    const counts = audience?.[who.value] ?? {};
    const total = devices();
    reach.textContent =
      total === 0
        ? "Nenhum aparelho neste público por enquanto."
        : `${int.format(total)} ${total === 1 ? "aparelho recebe" : "aparelhos recebem"}${system.value ? "" : ` (${int.format(counts.IOS ?? 0)} iPhone, ${int.format(counts.ANDROID ?? 0)} Android)`}.`;
    titleCount.textContent = `${title.value.length} de ${PUSH_TITLE_MAX}`;
    bodyCount.textContent = `${body.value.length} de ${PUSH_BODY_MAX}`;
    previewTitle.textContent = title.value.trim() || "Título da notificação";
    previewBody.textContent = body.value.trim() || "A mensagem aparece aqui.";
    button.disabled = total === 0;
  };
  for (const control of [title, body, who, system]) control.addEventListener("input", sync);
  sync();

  const field = (label, ...controls) => h("label", { class: "campo" }, h("span", {}, label), ...controls);
  const form = h(
    "form",
    {
      class: "cartao formulario",
      onsubmit: async (event) => {
        event.preventDefault();
        const total = devices();
        const label = who.value === "USER" ? targetLabel : AUDIENCES[who.value];
        if (!confirm(`Enviar para ${int.format(total)} ${total === 1 ? "aparelho" : "aparelhos"} (${label})? Não dá para desfazer.`)) return;
        button.disabled = true;
        error.textContent = "";
        done.textContent = "";
        try {
          const result = await callFunction("send-push", {
            title: title.value,
            body: body.value,
            audience: who.value,
            platform: system.value || null,
            userId: who.value === "USER" ? clientId : null,
          });
          await notifications(params);
          const message = document.querySelector(".sucesso");
          if (message) message.textContent = `Enviada: ${int.format(result.sent)} de ${int.format(result.devices)} aceitas${result.failed ? `, ${int.format(result.failed)} com falha` : ""}.`;
        } catch (e) {
          if (e instanceof ApiError && e.code === "SIGNED_OUT") return route();
          error.textContent = e.message;
          button.disabled = false;
        }
      },
    },
    field("Público", who),
    field("Sistema", system),
    reach,
    field("Título", title, titleCount),
    field("Mensagem", body, bodyCount),
    h("div", { class: "previa-push", "aria-label": "Prévia da notificação" }, h("small", {}, "Vestory · agora"), previewTitle, previewBody),
    h("div", {}, button),
    error,
    done,
  );

  const audienceName = (row) => (row.audience === "USER" ? (row.target_email ?? "Um cliente") : (AUDIENCES[row.audience] ?? row.audience));
  shell("#/notificacoes", [
    h("h1", {}, "Notificações"),
    h("p", { class: "apoio" }, "A mensagem chega a quem permitiu notificações no app. Quem baixou e ainda não criou conta também recebe, desde que tenha permitido na abertura."),
    clientId ? h("p", {}, h("a", { href: `#/cliente/${clientId}` }, `‹ ${targetLabel}`)) : null,
    form,
    h("h2", {}, "Últimos envios"),
    table(
      [{ label: "Quando" }, { label: "Mensagem" }, { label: "Público" }, { label: "Aparelhos", num: true }, { label: "Aceitas", num: true }, { label: "Falhas", num: true }],
      campaigns.map((row) =>
        h(
          "tr",
          {},
          h("td", {}, dayTime(row.created_at)),
          h("td", {}, h("strong", {}, row.title), h("br"), row.body),
          h("td", {}, audienceName(row), row.platform ? ` · ${PLATFORMS[row.platform] ?? row.platform}` : ""),
          h("td", { class: "num" }, int.format(row.devices)),
          h("td", { class: "num" }, int.format(row.sent)),
          h("td", { class: "num" }, int.format(row.failed)),
        ),
      ),
      "Nenhuma notificação enviada ainda.",
    ),
  ]);
}

// ---------- sugestões enviadas pelo app (Perfil, "Enviar uma sugestão")

// Cópia de FEEDBACK_TOPIC_LABELS em packages/domain/src/contracts.ts.
const FEEDBACK_TOPICS = { LOOKS: "Looks", TRYON: "Provador", WARDROBE: "Guarda-roupa", PLAN: "Assinatura", OTHER: "Outro" };

async function feedback(params) {
  const topic = params.get("assunto") ?? "";
  const page = Math.max(0, Number(params.get("p") ?? 0) || 0);
  const rows = await rpc("admin_feedback", { p_topic: topic || null, p_limit: PAGE, p_offset: page * PAGE });
  const total = Number(rows[0]?.total ?? 0);
  const go = (nextTopic, nextPage = 0) => {
    const query = new URLSearchParams();
    if (nextTopic) query.set("assunto", nextTopic);
    if (nextPage) query.set("p", String(nextPage));
    location.hash = `#/sugestoes${query.size ? `?${query}` : ""}`;
  };
  const select = h(
    "select",
    { "aria-label": "Assunto", onchange: () => go(select.value) },
    [["", "Todos os assuntos"], ...Object.entries(FEEDBACK_TOPICS)].map(([value, label]) => h("option", { value, selected: value === topic }, label)),
  );
  shell("#/sugestoes", [
    h("h1", {}, "Sugestões"),
    h("p", { class: "apoio" }, "Mensagens que os clientes enviam pelo Perfil do app, da mais nova para a mais antiga."),
    h("div", { class: "filtros" }, select),
    table(
      [{ label: "Quando" }, { label: "Cliente" }, { label: "Assunto" }, { label: "Mensagem" }, { label: "Aparelho" }],
      rows.map((row) =>
        h(
          "tr",
          {},
          h("td", {}, dayTime(row.created_at)),
          h("td", {}, h("a", { href: `#/cliente/${row.user_id}` }, row.email ?? "(sem e-mail)"), h("br"), planTag(row.plan)),
          h("td", {}, FEEDBACK_TOPICS[row.topic] ?? row.topic),
          h("td", { class: "mensagem" }, row.message),
          h("td", {}, PLATFORMS[row.platform] ?? "–", row.app_version ? h("small", {}, `versão ${row.app_version}`) : null),
        ),
      ),
      topic ? "Nenhuma sugestão sobre este assunto." : "Nenhuma sugestão ainda.",
    ),
    total > PAGE || page > 0
      ? h(
          "div",
          { class: "paginas" },
          h("button", { class: "botao-texto", disabled: page === 0, onclick: () => go(topic, page - 1) }, "‹ Anterior"),
          h("span", {}, `Página ${page + 1} de ${Math.max(1, Math.ceil(total / PAGE))}`),
          h("button", { class: "botao-texto", disabled: (page + 1) * PAGE >= total, onclick: () => go(topic, page + 1) }, "Próxima ›"),
        )
      : null,
  ]);
}

// ---------- rotas

async function route() {
  tip.hidden = true;
  if (!signedIn()) return loginScreen();
  const [path, query = ""] = location.hash.replace(/^#/, "").split("?");
  try {
    if (path.startsWith("/cliente/")) await client(path.slice("/cliente/".length));
    else if (path === "/influenciadores") await influencers(new URLSearchParams(query));
    else if (path === "/influenciador/novo") influencerForm(null);
    else if (path.startsWith("/influenciador/")) await influencer(path.slice("/influenciador/".length), new URLSearchParams(query));
    else if (path === "/faturamento") await revenue(new URLSearchParams(query));
    else if (path === "/clientes") await clients(new URLSearchParams(query));
    else if (path === "/notificacoes") await notifications(new URLSearchParams(query));
    else if (path === "/sugestoes") await feedback(new URLSearchParams(query));
    else await overview();
  } catch (error) {
    if (error instanceof ApiError && error.code === "SIGNED_OUT") return loginScreen("Sua sessão terminou. Entre de novo.");
    if (error instanceof ApiError && error.code === "NOT_ADMIN") {
      await signOut();
      return loginScreen("Esta conta não tem acesso ao painel.");
    }
    shell(location.hash.startsWith("#/cliente") ? "#/clientes" : location.hash.startsWith("#/influenciador") ? "#/influenciadores" : location.hash.startsWith("#/faturamento") ? "#/faturamento" : location.hash.startsWith("#/notificacoes") ? "#/notificacoes" : location.hash.startsWith("#/sugestoes") ? "#/sugestoes" : "#/", [h("h1", {}, "Algo deu errado"), h("p", { class: "erro" }, error.message), h("button", { class: "botao", onclick: route }, "Tentar de novo")]);
  }
}

window.addEventListener("hashchange", route);
void route();
