import { useQuery } from "@tanstack/react-query";
import { NativeModules, Platform } from "react-native";
import type { PurchasesPackage, PurchasesStoreProduct } from "react-native-purchases";
import { BILLING } from "@vesto/domain";
import { metaAnonymousId } from "./meta";

// Compras dentro do app pelo RevenueCat (assinatura Premium e créditos do
// provador), que fala com a App Store e o Google Play.
//
// Aqui só se compra: quem decide o plano é o servidor, que confere a compra no
// RevenueCat (função sync-subscription e aviso por webhook). O id do cliente
// no RevenueCat é o id do usuário no Supabase, e o SDK só é ligado depois do
// login, para não existir cliente anônimo.
//
// Sem a chave pública da plataforma (EXPO_PUBLIC_REVENUECAT_*_KEY) e no Expo
// Go, que não traz o código nativo, as compras ficam indisponíveis e a tela de
// planos avisa.
const API_KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
});

type Sdk = typeof import("react-native-purchases").default;

function loadSdk(): Sdk | null {
  if (!API_KEY || !NativeModules.RNPurchases) return null;
  try {
    // Carregado sob demanda: importar o pacote sem o módulo nativo quebraria o Expo Go.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require("react-native-purchases") as { default: Sdk }).default;
  } catch {
    return null;
  }
}

export const purchasesAvailable = (): boolean => loadSdk() !== null;

let identified: string | null = null;
let pending: Promise<void> = Promise.resolve();

/**
 * Liga o SDK para o usuário logado (ou troca de usuário). As chamadas entram
 * em fila, para duas trocas seguidas não se atropelarem.
 */
export function identifyBuyer(userId: string | null): Promise<void> {
  pending = pending
    .then(async () => {
      const sdk = loadSdk();
      if (!sdk || !userId || identified === userId) return;
      if (identified === null) sdk.configure({ apiKey: API_KEY!, appUserID: userId });
      else await sdk.logIn(userId);
      identified = userId;
      await shareAdIdentifiers();
    })
    .catch(() => undefined);
  return pending;
}

/**
 * Passa ao RevenueCat os identificadores de anúncio deste aparelho, para a
 * integração dele com a Meta avisar teste grátis, assinatura e renovação. O
 * identificador de publicidade só vai se a pessoa permitiu o rastreamento.
 * É chamada ao identificar o comprador e quando o SDK da Meta liga: o que
 * acontecer por último completa o envio.
 */
export async function shareAdIdentifiers(): Promise<void> {
  try {
    const sdk = loadSdk();
    if (!sdk || identified === null) return;
    const anonymousId = await metaAnonymousId();
    if (!anonymousId) return;
    await sdk.collectDeviceIdentifiers();
    await sdk.setFBAnonymousID(anonymousId);
  } catch {
    // Medição de anúncios nunca atrapalha a compra.
  }
}

type ExitOption = {
  option: PurchasesPackage;
  trial: string | null;
  /** Preço do primeiro mês, quando é menor que o normal. */
  intro: { price: number; priceString: string } | null;
};

export type Store = {
  monthly: PurchasesPackage | null;
  annual: PurchasesPackage | null;
  /** Teste grátis de cada plano ("7 dias grátis"), só quando esta pessoa ainda pode usá-lo. */
  trial: { annual: string | null; monthly: string | null };
  /**
   * Oferta para quem desiste de assinar, da oferta "desistencia" do RevenueCat:
   * o anual por um preço menor e o mensal com o primeiro mês mais barato.
   */
  exit: { annual: ExitOption | null; monthly: ExitOption | null };
  /** Pacotes de créditos do provador, do menor para o maior. */
  credits: { product: PurchasesStoreProduct; credits: number }[];
};

export class PurchaseUnavailableError extends Error {
  constructor() {
    super("As compras não estão disponíveis nesta versão do app.");
  }
}

async function ready(): Promise<Sdk> {
  await pending;
  const sdk = loadSdk();
  if (!sdk || identified === null) throw new PurchaseUnavailableError();
  return sdk;
}

/** Planos e pacotes à venda, com o preço da loja na moeda do usuário. */
export async function loadStore(): Promise<Store> {
  const sdk = await ready();
  const [offerings, products] = await Promise.all([
    sdk.getOfferings(),
    // Sem a categoria, o Android só devolve assinaturas.
    sdk.getProducts(Object.keys(BILLING.creditPacks), sdk.PRODUCT_CATEGORY.NON_SUBSCRIPTION).catch(() => [] as PurchasesStoreProduct[]),
  ]);
  const annual = offerings.current?.annual ?? null;
  const monthly = offerings.current?.monthly ?? null;
  const exit = offerings.all[BILLING.exitOffering];
  const used = await usedTrials(sdk, [annual, monthly, exit?.annual ?? null, exit?.monthly ?? null]);
  const trial = (option: PurchasesPackage | null) => (option && !used.has(option.product.identifier) ? freeTrial(option) : null);
  return {
    monthly,
    annual,
    trial: { annual: trial(annual), monthly: trial(monthly) },
    exit: {
      // Só é oferta se for mesmo mais barato que o plano normal.
      annual: exit?.annual && annual && exit.annual.product.price < annual.product.price ? { option: exit.annual, trial: trial(exit.annual), intro: null } : null,
      monthly: exit?.monthly && monthly && !used.has(exit.monthly.product.identifier) ? firstMonth(exit.monthly, monthly) : null,
    },
    credits: products
      .flatMap((product) => {
        const credits = BILLING.creditPacks[product.identifier.split(":")[0]!];
        return credits ? [{ product, credits }] : [];
      })
      .sort((a, b) => a.credits - b.credits),
  };
}

/** Planos e preços da loja, guardados por alguns minutos para todas as telas. */
export function useStore(enabled = true) {
  return useQuery({ queryKey: ["store"], queryFn: loadStore, enabled: enabled && purchasesAvailable(), staleTime: 5 * 60 * 1000 });
}

/**
 * Produtos cujo teste grátis esta pessoa já usou. Só o iOS responde: no Android
 * a loja já entrega o produto sem o teste para quem não pode usá-lo. Quando a
 * loja não sabe dizer, o teste segue sendo mostrado, como ela vai oferecer.
 */
async function usedTrials(sdk: Sdk, options: (PurchasesPackage | null)[]): Promise<Set<string>> {
  const ids = options.flatMap((option) => (option ? [option.product.identifier] : []));
  if (Platform.OS !== "ios" || ids.length === 0) return new Set();
  try {
    const eligibility = await sdk.checkTrialOrIntroductoryPriceEligibility(ids);
    const no = sdk.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_INELIGIBLE;
    return new Set(ids.filter((id) => eligibility[id]?.status === no));
  } catch {
    return new Set();
  }
}

/** true quando a compra foi feita; false quando a pessoa desistiu na tela da loja. */
async function finish(purchase: Promise<unknown>): Promise<boolean> {
  try {
    await purchase;
    return true;
  } catch (error) {
    if ((error as { userCancelled?: boolean | null }).userCancelled) return false;
    throw new Error(purchaseMessage(error));
  }
}

function purchaseMessage(error: unknown): string {
  const code = (error as { code?: string }).code;
  // PAYMENT_PENDING_ERROR: a loja ainda espera a aprovação do pagamento.
  if (code === "20") return "O pagamento está pendente de aprovação. Assim que for aprovado, a compra aparece aqui.";
  // PRODUCT_ALREADY_PURCHASED_ERROR
  if (code === "6") return "Você já tem esta assinatura. Toque em Restaurar compras.";
  return "Não foi possível concluir a compra. Nada foi cobrado. Tente de novo.";
}

export async function buyPackage(aPackage: PurchasesPackage): Promise<boolean> {
  const sdk = await ready();
  return finish(sdk.purchasePackage(aPackage));
}

export async function buyProduct(product: PurchasesStoreProduct): Promise<boolean> {
  const sdk = await ready();
  return finish(sdk.purchaseStoreProduct(product));
}

export async function restorePurchases(): Promise<void> {
  const sdk = await ready();
  await sdk.restorePurchases();
}

/** Endereço da loja para gerenciar ou cancelar a assinatura. */
export async function managementUrl(): Promise<string | null> {
  try {
    const sdk = await ready();
    return (await sdk.getCustomerInfo()).managementURL;
  } catch {
    return null;
  }
}

/** Quanto o anual economiza em relação a doze meses do mensal, em % inteiro. */
export function annualSaving(annual: PurchasesPackage | null, monthly: PurchasesPackage | null): number | null {
  if (!annual || !monthly || monthly.product.price <= 0) return null;
  const saving = Math.round((1 - annual.product.price / (monthly.product.price * 12)) * 100);
  return saving >= 5 ? saving : null;
}

/** O mensal com o primeiro mês mais barato, se a loja oferecer. */
function firstMonth(option: PurchasesPackage, regular: PurchasesPackage): ExitOption | null {
  const intro = option.product.introPrice;
  if (!intro || intro.price <= 0 || intro.price >= regular.product.price) return null;
  if (intro.periodUnit !== "MONTH" || intro.periodNumberOfUnits !== 1 || intro.cycles > 1) return null;
  return { option, trial: null, intro: { price: intro.price, priceString: intro.priceString } };
}

/** Valor na moeda da loja, no formato brasileiro. */
export function money(value: number, currency: string, digits = 2): string | null {
  try {
    return value.toLocaleString("pt-BR", { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
  } catch {
    return null;
  }
}

/** Teste grátis da loja para o pacote, em dias ("7 dias grátis"), se houver. */
function freeTrial(option: PurchasesPackage): string | null {
  const intro = option.product.introPrice;
  if (!intro || intro.price !== 0) return null;
  const perUnit: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };
  const days = (perUnit[intro.periodUnit] ?? 0) * intro.periodNumberOfUnits * Math.max(1, intro.cycles);
  return days > 0 ? `${days} dias grátis` : null;
}
