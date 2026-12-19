// Painel do Vestory: visão geral, lista de clientes e ficha de cada cliente.
// Página única com rotas por #. Todo texto vindo do banco entra por
// textContent (função h), nunca por innerHTML.
import { ApiError, currentEmail, rpc, signIn, signOut, signedIn } from "./api.js";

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
  TRYON: "Provador virtual",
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
      h("nav", {}, link("#/", "Visão geral"), link("#/clientes", "Clientes")),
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

async function overview() {
  let days = 30;
  const [data, daily] = await Promise.all([rpc("admin_overview"), rpc("admin_daily", { p_days: 90 })]);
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
      h(
        "section",
        { class: "numeros" },
        tile("Clientes", int.format(data.users), `${int.format(data.users_30d)} nos últimos 30 dias · ${int.format(data.users_7d)} em 7`),
        tile("Ativados", int.format(data.activated), `${pct(data.activated, data.users)} da base tem 8 peças ou mais`),
        tile("Ativos em 30 dias", int.format(data.active_30d), `${pct(data.active_30d, data.users)} da base usou a IA`),
        tile("Assinantes pagantes", int.format(data.premium_paying), `${int.format(data.trials)} em teste · ${int.format(data.cancelling)} cancelando`),
        tile("Receita em 30 dias", revenue || "–", "Bruta, antes da taxa das lojas"),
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
    ],
  );
}

const PAGE = 50;
async function clients(params) {
  const search = params.get("q") ?? "";
  const plan = params.get("plano") ?? "";
  const page = Math.max(0, Number(params.get("p") ?? 0));
  const rows = await rpc("admin_users", { p_search: search || null, p_plan: plan || null, p_limit: PAGE, p_offset: page * PAGE });
  const total = rows[0]?.total ?? 0;
  const go = (next) => {
    const query = new URLSearchParams();
    if (next.q) query.set("q", next.q);
    if (next.plano) query.set("plano", next.plano);
    if (next.p) query.set("p", String(next.p));
    location.hash = `#/clientes${query.size ? `?${query}` : ""}`;
  };
  const input = h("input", { type: "search", placeholder: "Buscar por e-mail ou nome", value: search, "aria-label": "Buscar cliente" });
  const select = h(
    "select",
    { "aria-label": "Plano", onchange: () => go({ q: input.value.trim(), plano: select.value }) },
    [["", "Todos os planos"], ["PREMIUM", "Premium"], ["FREE", "Grátis"]].map(([value, label]) => h("option", { value, selected: value === plan }, label)),
  );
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
            go({ q: input.value.trim(), plano: select.value });
          },
        },
        input,
        select,
        h("button", { class: "botao", type: "submit" }, "Buscar"),
      ),
      h("p", { class: "apoio" }, `${int.format(total)} ${total === 1 ? "cliente" : "clientes"}`),
      table(
        [{ label: "Cliente" }, { label: "Plano" }, { label: "Cadastro" }, { label: "Última atividade" }, { label: "Peças", num: true }, { label: "Looks", num: true }, { label: "Usos em 30 dias", num: true }, { label: "Custo em 30 dias", num: true }, { label: "Custo total", num: true }],
        rows.map((row) =>
          h(
            "tr",
            {},
            h("td", {}, h("a", { href: `#/cliente/${row.user_id}` }, row.email ?? "(sem e-mail)"), row.first_name ? h("small", {}, row.first_name) : null),
            h("td", {}, planTag(row.plan), row.plan === "PREMIUM" && row.subscription_status ? h("small", {}, STATUS[row.subscription_status] ?? row.subscription_status) : null),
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
        h("button", { class: "botao-texto", disabled: page === 0, onclick: () => go({ q: search, plano: plan, p: page - 1 }) }, "‹ Anterior"),
        h("span", {}, `Página ${page + 1} de ${Math.max(1, Math.ceil(total / PAGE))}`),
        h("button", { class: "botao-texto", disabled: (page + 1) * PAGE >= total, onclick: () => go({ q: search, plano: plan, p: page + 1 }) }, "Próxima ›"),
      ),
    ],
  );
}

async function client(id) {
  const data = await rpc("admin_user", { p_user: id });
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
          fact("Último acesso", dayTime(data.last_sign_in_at)),
          fact("Entrou com", (data.providers ?? []).join(", ") || "–"),
          fact("Onboarding", data.profile?.onboarding_completed_at ? `Concluído em ${day(data.profile.onboarding_completed_at)}` : "Não concluído"),
          fact("Estilo atual → desejado", `${data.profile?.primary_current ?? "–"} → ${data.profile?.primary_desired ?? "–"}`),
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

// ---------- rotas

async function route() {
  tip.hidden = true;
  if (!signedIn()) return loginScreen();
  const [path, query = ""] = location.hash.replace(/^#/, "").split("?");
  try {
    if (path.startsWith("/cliente/")) await client(path.slice("/cliente/".length));
    else if (path === "/clientes") await clients(new URLSearchParams(query));
    else await overview();
  } catch (error) {
    if (error instanceof ApiError && error.code === "SIGNED_OUT") return loginScreen("Sua sessão terminou. Entre de novo.");
    if (error instanceof ApiError && error.code === "NOT_ADMIN") {
      await signOut();
      return loginScreen("Esta conta não tem acesso ao painel.");
    }
    shell(location.hash.startsWith("#/cliente") ? "#/clientes" : "#/", [h("h1", {}, "Algo deu errado"), h("p", { class: "erro" }, error.message), h("button", { class: "botao", onclick: route }, "Tentar de novo")]);
  }
}

window.addEventListener("hashchange", route);
void route();
