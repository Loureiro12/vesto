// Planos e limites de uso. A regra vale no servidor: as Edge Functions leem o
// plano do usuário (tabela subscriptions, escrita só pelo aviso do RevenueCat)
// e contam o uso do mês em usage_events. O app só mostra.
//
// O que se cobra é o uso de IA, que é o custo real: cada peça cadastrada gera
// uma imagem tratada, cada geração de looks e cada análise é uma chamada ao
// modelo. O Premium tem tetos altos em quase tudo; a exceção é o cadastro de
// peças por foto, que não tem teto mensal nele.

export const PLAN_IDS = ["FREE", "PREMIUM"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

/** Tipos de uso contados (coluna kind de usage_events). */
export const USAGE_KINDS = [
  "CLASSIFICATION",
  "GENERATION",
  "WISH_ANALYSIS",
  "STORE_SEARCH",
  "WARDROBE_ANALYSIS",
  "SUGGESTION",
  "TRYON",
] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

export type PlanLimits = {
  /**
   * Total de peças no guarda-roupa. null = sem teto. O gatilho
   * wardrobe_items_limit do banco aplica o mesmo número: mude nos dois lugares.
   */
  items: number | null;
  /** Fotos classificadas no mês (tentar de novo também conta). null = sem teto. */
  classificationsPerMonth: number | null;
  /** O primeiro look da conta não entra nesta conta (isFirstUse, no servidor). */
  generationsPerMonth: number;
  wishAnalysesPerMonth: number;
  storeSearchesPerMonth: number;
  wardrobeAnalysesPerMonth: number;
  /** Looks com peça faltando completados pela IA. Passou disso, a combinação sai por regra. */
  suggestionsPerMonth: number;
  /** Prévias do provador por mês. null = o plano não tem cota mensal. */
  previewsPerMonth: number | null;
  /** Prévias de degustação, uma vez só na vida da conta (plano sem cota mensal). */
  previewsTrial: number;
};

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  FREE: {
    items: 40,
    classificationsPerMonth: 30,
    generationsPerMonth: 5,
    wishAnalysesPerMonth: 3,
    storeSearchesPerMonth: 2,
    wardrobeAnalysesPerMonth: 1,
    suggestionsPerMonth: 10,
    previewsPerMonth: null,
    previewsTrial: 2,
  },
  PREMIUM: {
    items: null,
    classificationsPerMonth: null,
    generationsPerMonth: 30,
    wishAnalysesPerMonth: 30,
    storeSearchesPerMonth: 15,
    wardrobeAnalysesPerMonth: 5,
    suggestionsPerMonth: 10,
    previewsPerMonth: 10,
    previewsTrial: 0,
  },
};

/** Limite mensal de cada tipo de uso; Infinity quando o plano não tem teto. O provador tem regra própria (tryonAllowance). */
export function monthlyLimit(plan: PlanId, kind: Exclude<UsageKind, "TRYON">): number {
  const limits = PLAN_LIMITS[plan];
  switch (kind) {
    case "CLASSIFICATION":
      return limits.classificationsPerMonth ?? Infinity;
    case "GENERATION":
      return limits.generationsPerMonth;
    case "WISH_ANALYSIS":
      return limits.wishAnalysesPerMonth;
    case "STORE_SEARCH":
      return limits.storeSearchesPerMonth;
    case "WARDROBE_ANALYSIS":
      return limits.wardrobeAnalysesPerMonth;
    case "SUGGESTION":
      return limits.suggestionsPerMonth;
  }
}

/** Identificadores combinados com o RevenueCat e com as lojas. */
export const BILLING = {
  /** Entitlement do RevenueCat que libera o Premium. */
  entitlement: "premium",
  /** Oferta (offering) do RevenueCat com os preços para quem desiste de assinar. */
  exitOffering: "desistencia",
  /** Pacotes de créditos do provador: produto da loja -> créditos entregues. */
  creditPacks: {
    vestory_provador_10: 10,
    vestory_provador_30: 30,
  } as Record<string, number>,
} as const;

export const SUBSCRIPTION_STATUSES = ["ACTIVE", "TRIAL", "GRACE", "CANCELLED", "EXPIRED"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Linha de subscriptions como o app e as funções a leem. */
export type SubscriptionRow = {
  plan: PlanId;
  status: SubscriptionStatus;
  product_id: string | null;
  store: string | null;
  period_ends_at: string | null;
  will_renew: boolean;
  /** Premium de cortesia dado pelo painel, independente da loja. */
  courtesy_until: string | null;
};

export const SUBSCRIPTION_COLUMNS = "plan,status,product_id,store,period_ends_at,will_renew,courtesy_until";

/**
 * Plano em vigor. O Premium vale enquanto o período pago não terminou, mesmo
 * cancelado (o usuário pagou até o fim). Sem linha, ou vencido, é Grátis.
 */
export function effectivePlan(
  row: Pick<SubscriptionRow, "plan" | "period_ends_at" | "courtesy_until"> | null | undefined,
  now = new Date(),
): PlanId {
  if (!row) return "FREE";
  const after = (date: string | null) => date !== null && new Date(date).getTime() > now.getTime();
  if (after(row.courtesy_until)) return "PREMIUM";
  if (row.plan !== "PREMIUM") return "FREE";
  return row.period_ends_at === null || after(row.period_ends_at) ? "PREMIUM" : "FREE";
}

export type TryonUsage = {
  /** Prévias da cota do plano no mês corrente (sem degustação nem crédito). */
  usedThisMonth: number;
  /** Prévias incluídas no plano desde a criação da conta (sem crédito). */
  usedEver: number;
  /** Saldo de créditos comprados. */
  credits: number;
};

export type TryonAllowance = {
  allowed: boolean;
  /** De onde sai a próxima prévia. */
  source: "QUOTA" | "TRIAL" | "CREDIT" | null;
  /** Prévias incluídas no plano que ainda restam (cota do mês ou degustação). */
  included: { used: number; limit: number };
  credits: number;
};

/**
 * De onde sai a próxima prévia do provador: primeiro o que o plano inclui
 * (cota mensal no Premium, degustação no Grátis), depois os créditos comprados.
 */
export function tryonAllowance(plan: PlanId, usage: TryonUsage): TryonAllowance {
  const limits = PLAN_LIMITS[plan];
  const monthly = limits.previewsPerMonth;
  const included =
    monthly !== null
      ? { used: Math.min(usage.usedThisMonth, monthly), limit: monthly }
      : { used: Math.min(usage.usedEver, limits.previewsTrial), limit: limits.previewsTrial };
  const base = { included, credits: usage.credits };
  if (included.used < included.limit) return { ...base, allowed: true, source: monthly !== null ? "QUOTA" : "TRIAL" };
  if (usage.credits > 0) return { ...base, allowed: true, source: "CREDIT" };
  return { ...base, allowed: false, source: null };
}

/** Retrato do plano e do uso do mês, como a tela de planos mostra. */
export type PlanUsage = {
  plan: PlanId;
  subscription: SubscriptionRow | null;
  limits: PlanLimits;
  used: Record<UsageKind, number>;
  items: number;
  tryon: TryonAllowance;
};
