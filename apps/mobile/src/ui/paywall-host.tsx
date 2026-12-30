import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { PLAN_LIMITS, type PlanUsage } from "@vesto/domain";
import { track } from "@/lib/analytics";
import { usePlanUsage, usePurchase } from "@/lib/api";
import { closePaywall, offerExit, openPaywall, quotaPeriod, usePaywall, type LimitKind, type PaywallView, type PlanChoice } from "@/lib/paywall";
import { buyPackage, buyProduct, money, purchasesAvailable, restorePurchases, useStore, type Store } from "@/lib/purchases";
import { Button, InfoBox, Skeleton } from "./kit";
import { PwIcon, pw, pwText } from "./paywall";
import { Badge, LegalLinks, PlanOptions, openWelcome, planName, usePlanChoice, type ChosenPlan } from "./plan-options";
import { color } from "./theme";

// Painel único de assinatura e créditos, aberto por lib/paywall.ts. As compras
// moram no conteúdo do painel, e não em cada passo dele: o plano muda no meio
// da compra, e o que vem depois não pode se perder com a troca de passo.

const P = PLAN_LIMITS.PREMIUM;
const F = PLAN_LIMITS.FREE;

/** Espera o painel descer antes de abrir outro modal ou começar uma ação. */
const CLOSE_MS = 400;
const afterClose = (action: () => void) => {
  closePaywall();
  setTimeout(action, CLOSE_MS);
};

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

export function PaywallHost() {
  const { id, view, visible } = usePaywall();
  return view ? <Panel key={id} view={view} visible={visible} /> : null;
}

type Pack = Store["credits"][number];
/** Passos da compra de créditos. "late": pago, mas o saldo ainda não mudou. */
type Stage = "pick" | "buying" | "done" | "late" | "error";

function Panel({ view, visible }: { view: PaywallView; visible: boolean }) {
  const live = usePlanUsage();
  // O painel segue o plano de quando abriu, mesmo que a compra o mude.
  const [opened, setOpened] = useState<PlanUsage | undefined>(live.data);
  if (!opened && live.data) setOpened(live.data);

  const store = useStore();
  const purchase = usePurchase();
  const choice = usePlanChoice(store.data, view.name === "tryon" ? "provador" : "limite");
  const [picking, setPicking] = useState(view.name === "credits");
  const [stage, setStage] = useState<Stage>("pick");
  const [packSize, setPackSize] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const busy = purchase.isPending;
  const free = opened?.plan === "FREE";
  const packs = [...(store.data?.credits ?? [])].sort((a, b) => b.credits - a.credits);
  const pack = packs.find((item) => item.credits === packSize) ?? packs[0] ?? null;
  const tryon = opened?.tryon;
  const exhausted = tryon ? !tryon.allowed : false;
  const selling = free && !picking && (view.name === "limit" || (view.name === "tryon" && exhausted));

  const dismiss = () => {
    if (busy) return;
    if (view.name === "exit") track("exit_offer_dismiss", { plano: planName(view.plan) });
    else track("paywall_dismiss", { origem: view.name });
    // Quem desiste de assinar pode receber a oferta menor, no mesmo painel.
    if (selling && choice) void offerExit(choice.plan).then((opened) => !opened && closePaywall());
    else closePaywall();
  };

  const subscribe = (chosen: ChosenPlan) => {
    track("paywall_cta_tap", { origem: view.name });
    chosen.subscribe(purchase, (bought) => {
      if (bought) afterClose(() => openWelcome("sheet"));
      else void offerExit(chosen.plan);
    });
  };

  const subscribeExit = (plan: PlanChoice) => {
    const offer = store.data?.exit?.[plan];
    if (!offer) return;
    purchase.mutate(() => buyPackage(offer.option), {
      onSuccess: (bought) => {
        if (!bought) return;
        track(offer.trial ? "start_trial" : "subscribe", { plano: planName(plan), origem: "desistencia" });
        afterClose(() => openWelcome("sheet"));
      },
    });
  };

  const restore = () => {
    if (busy) return;
    setNotice(null);
    purchase.mutate(restorePurchases, {
      onSuccess: async () => {
        const { data } = await live.refetch();
        if (data?.plan === "PREMIUM") closePaywall();
        else setNotice("Não encontramos uma assinatura ativa nesta conta da loja.");
      },
    });
  };

  const balance = live.data?.tryon.credits ?? 0;
  const before = tryon?.credits ?? 0;

  const buy = (item: Pack) => {
    setNotice(null);
    setStage("buying");
    track("credits_buy_tap", { creditos: item.credits });
    // Separa a falha da loja da falha ao conferir: depois de pago, nunca se diz que a compra falhou.
    let paid = false;
    purchase.mutate(
      async () => {
        paid = await buyProduct(item.product);
        return paid;
      },
      {
        onSuccess: async (bought) => {
          if (!bought) return setStage("pick");
          const { data } = await live.refetch();
          setStage((data?.tryon.credits ?? 0) > before ? "done" : "late");
        },
        onError: () => setStage(paid ? "late" : "error"),
      },
    );
  };

  const verify = () => {
    if (busy) return;
    setNotice(null);
    const missing = "Ainda não encontramos esta compra. Se a loja mostrar a cobrança, espere alguns minutos e verifique de novo.";
    purchase.mutate(restorePurchases, {
      onSuccess: async () => {
        const { data } = await live.refetch();
        if ((data?.tryon.credits ?? 0) > before) setStage("done");
        else setNotice(missing);
      },
      onError: () => setNotice("Não foi possível verificar agora. Confira a conexão e tente de novo."),
    });
  };

  const generate = view.name === "tryon" ? () => afterClose(view.onGenerate) : null;

  const plans = (
    <Selling store={store.data} loading={store.isLoading} choice={choice} busy={busy} />
  );
  const packList = (
    <Packs packs={packs} pack={pack} loading={store.isLoading} disabled={busy} onPick={setPackSize} />
  );
  const buyButton = pack && (
    <Action testID="paywall-buy" label={`Comprar ${pack.credits} créditos`} note="Compra única. Os créditos não vencem." loading={busy} onPress={() => buy(pack)} />
  );
  const errors = (
    <>
      {purchase.error && stage === "pick" && <InfoBox tone="error">{purchase.error.message}</InfoBox>}
      {notice && <InfoBox tone="warning">{notice}</InfoBox>}
    </>
  );
  const subscribeButton = choice && (
    <Action testID="paywall-subscribe" label={choice.cta} note={choice.terms} loading={busy} onPress={() => subscribe(choice)} />
  );
  const { month, renewal } = quotaPeriod();

  const content = (): ReactNode => {
    if (view.name === "exit") {
      const offer = store.data?.exit?.[view.plan];
      const regular = store.data?.[view.plan];
      if (!offer || !regular) return null;
      return (
        <ExitOffer plan={view.plan} offer={offer} regular={regular.product} busy={busy} onSubscribe={() => subscribeExit(view.plan)} onRestore={restore} onDismiss={dismiss}>
          {errors}
        </ExitOffer>
      );
    }
    if (!opened || !tryon) return <Skeleton style={{ height: 220, borderRadius: pw.radiusCard }} />;

    if (stage === "buying" && pack) {
      return (
        <>
          <Heading title="Confirmando sua compra">Os créditos entram no seu saldo assim que a loja confirmar.</Heading>
          <View style={[styles.box, styles.waiting]}>
            <ActivityIndicator color={pw.forest} />
            <Text style={[pwText.itemStrong, { flex: 1 }]}>{pack.credits} créditos</Text>
            <Text style={pwText.price}>{pack.product.priceString}</Text>
          </View>
        </>
      );
    }
    if (stage === "done") {
      const now = live.data ?? opened;
      const fromCredit = now.tryon.source === "CREDIT";
      return (
        <>
          <Heading title={`${many(balance, "crédito", "créditos")} no seu saldo`}>Eles não vencem. Use quando as prévias do plano acabarem.</Heading>
          <Balance usage={now} renewal={renewal} showCredits />
          {generate ? (
            <Action testID="paywall-generate" label={fromCredit ? "Gerar prévia com 1 crédito" : "Gerar prévia"} note={SIMULATION} onPress={generate} />
          ) : (
            <Action testID="paywall-finish" label="Concluir" onPress={closePaywall} />
          )}
          {generate && <TextLink testID="paywall-later" label="Usar depois" onPress={closePaywall} />}
        </>
      );
    }
    if (stage === "error" || stage === "late") {
      const late = stage === "late";
      return (
        <>
          <Heading title={late ? "Sua compra está a caminho" : "A compra não foi concluída"}>
            {late
              ? "A loja recebeu o pagamento, mas os créditos ainda não entraram no saldo. Isso pode levar alguns minutos."
              : "Seu saldo não mudou. Se a loja mostrar uma cobrança, toque em Verificar compra."}
          </Heading>
          <View style={styles.box}>
            <BalanceRow icon="coins" title="Créditos" detail="Saldo atual" value={balance} />
          </View>
          {errors}
          {late ? (
            <Action testID="paywall-verify" label="Verificar compra" loading={busy} onPress={verify} />
          ) : (
            <Action testID="paywall-retry" label="Tentar de novo" loading={busy} onPress={() => (pack ? buy(pack) : setStage("pick"))} />
          )}
          <View>
            {!late && <TextLink testID="paywall-verify" label="Verificar compra" disabled={busy} onPress={verify} />}
            <TextLink testID="paywall-dismiss" label="Agora não" disabled={busy} onPress={closePaywall} />
          </View>
        </>
      );
    }
    if (picking) {
      return (
        <>
          <Heading title="Mais prévias, sem assinatura">1 crédito gera 1 prévia do look em você.</Heading>
          {packList}
          {errors}
          {buyButton}
          {free ? (
            <TextLink
              testID="paywall-see-premium"
              label="Ver o Premium"
              disabled={busy}
              onPress={() => (view.name === "tryon" ? setPicking(false) : afterClose(() => router.push("/plans")))}
            />
          ) : (
            <TextLink testID="paywall-dismiss" label="Agora não" disabled={busy} onPress={dismiss} />
          )}
          <LegalLinks testID="paywall" />
        </>
      );
    }

    if (view.name === "tryon") {
      const { used, limit } = tryon.included;
      if (tryon.allowed) {
        const credit = tryon.source === "CREDIT";
        return (
          <>
            <Heading title="Ver este look em você">
              {credit
                ? "As prévias do plano acabaram. Esta usa 1 crédito, descontado só quando ela ficar pronta."
                : `Esta prévia sai do seu plano.${tryon.credits > 0 ? " Seus créditos ficam guardados." : ""}`}
            </Heading>
            <Balance usage={opened} renewal={renewal} showCredits={tryon.credits > 0} />
            <Action testID="paywall-generate" label={credit ? "Usar 1 crédito" : "Gerar prévia"} note={SIMULATION} onPress={generate!} />
            <TextLink testID="paywall-dismiss" label="Agora não" onPress={dismiss} />
          </>
        );
      }
      if (!free) {
        return (
          <>
            <Segments used={used} limit={limit} />
            <Heading title={`Suas ${limit} prévias de ${month} acabaram`}>
              {`Elas voltam a ${limit} em ${renewal}. Para continuar agora, use créditos: 1 crédito gera 1 prévia.`}
            </Heading>
            {packList}
            {errors}
            {buyButton}
            <TextLink testID="paywall-dismiss" label={`Esperar até ${renewal}`} disabled={busy} onPress={dismiss} />
            <LegalLinks testID="paywall" />
          </>
        );
      }
      const smallest = packs[packs.length - 1];
      return (
        <>
          <Segments used={used} limit={limit} />
          <Heading title={`Suas ${limit} prévias para experimentar acabaram`}>{`Com o Premium, são ${P.previewsPerMonth} prévias por mês, que voltam todo dia 1º.`}</Heading>
          {plans}
          {smallest && (
            <Pressable testID="paywall-credits" accessibilityRole="button" disabled={busy} onPress={() => setPicking(true)} style={({ pressed }) => [styles.box, styles.shortcut, pressed && { opacity: 0.85 }]}>
              <RoundIcon name="coins" />
              <View style={{ flex: 1 }}>
                <Text style={pwText.itemStrong}>Só quero mais prévias</Text>
                <Text style={pwText.support}>{`${smallest.credits} créditos por ${smallest.product.priceString}`}</Text>
              </View>
              <PwIcon name="chevron" stroke={pw.forest} />
            </Pressable>
          )}
          {errors}
          {subscribeButton}
          <TextLink testID="paywall-dismiss" label="Agora não" disabled={busy} onPress={dismiss} />
          <LegalLinks testID="paywall" onRestore={purchasesAvailable() ? restore : undefined} />
        </>
      );
    }

    if (view.name !== "limit") return null;
    const text = LIMIT_TEXT[view.kind];
    const limit = text.limit(opened);
    if (!free) {
      return (
        <>
          <Segments used={limit} limit={limit} />
          <Heading title={text.premiumTitle(limit, month)}>{text.premiumBody(renewal)}</Heading>
          <Action testID="paywall-open-list" label={text.premiumAction} onPress={() => afterClose(() => router.dismissTo(text.route))} />
          <TextLink testID="paywall-dismiss" label="Agora não" onPress={dismiss} />
        </>
      );
    }
    return (
      <>
        <Segments used={limit} limit={limit} />
        <Heading title={text.title(limit, month)}>{text.body}</Heading>
        {plans}
        {errors}
        {subscribeButton}
        <TextLink testID="paywall-dismiss" label={`Esperar até ${renewal}`} disabled={busy} onPress={dismiss} />
        <LegalLinks testID="paywall" onRestore={purchasesAvailable() ? restore : undefined} />
      </>
    );
  };

  const label = (): string => {
    if (view.name === "exit") return "Antes de você ir";
    if (stage === "done") return "Compra concluída";
    if (picking || stage !== "pick") return "Créditos do provador";
    if (view.name === "limit") {
      const limit = opened ? LIMIT_TEXT[view.kind].limit(opened) : null;
      return limit === null ? "" : `${limit} de ${limit} ${LIMIT_TEXT[view.kind].used}`;
    }
    return exhausted && tryon ? `${tryon.included.used} de ${tryon.included.limit} prévias usadas` : "Provador";
  };

  return (
    <Frame visible={visible} label={label()} locked={busy} onClose={stage === "pick" ? dismiss : () => !busy && closePaywall()}>
      {content()}
    </Frame>
  );
}

const SIMULATION = "Simulação feita por IA. O caimento real pode variar.";

const LIMIT_TEXT: Record<
  LimitKind,
  {
    limit: (usage: PlanUsage) => number;
    used: string;
    title: (limit: number, month: string) => string;
    body: string;
    premiumTitle: (limit: number, month: string) => string;
    premiumBody: (renewal: string) => string;
    premiumAction: string;
    route: "/looks" | "/wishlist";
  }
> = {
  GENERATION: {
    limit: (usage) => usage.limits.generationsPerMonth,
    used: "looks usados",
    title: (limit, month) => `Seus ${limit} looks grátis de ${month} acabaram`,
    body: `Com o Premium, são ${P.generationsPerMonth} looks por mês, e você continua agora, de onde parou.`,
    premiumTitle: (limit, month) => `Você usou os ${limit} looks de ${month}`,
    premiumBody: (renewal) => `Novos looks chegam em ${renewal}. Até lá, use os que você já criou, quantas vezes quiser.`,
    premiumAction: "Ver meus looks",
    route: "/looks",
  },
  WISH_ANALYSIS: {
    limit: (usage) => usage.limits.wishAnalysesPerMonth,
    used: "análises usadas",
    title: (limit, month) => `Suas ${limit} análises grátis de ${month} acabaram`,
    body: `Com o Premium, são ${P.wishAnalysesPerMonth} análises por mês. Descubra se a próxima peça vale a compra.`,
    premiumTitle: (limit, month) => `Você usou as ${limit} análises de ${month}`,
    premiumBody: (renewal) => `Novas análises chegam em ${renewal}. Até lá, a sua lista de desejos continua aqui.`,
    premiumAction: "Ver minha lista",
    route: "/wishlist",
  },
};

/** Moldura do painel: alça, rótulo, fechar e rolagem quando não cabe. */
function Frame({ visible, label, locked, onClose, children }: { visible: boolean; label: string; locked: boolean; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Fechar" />
      <View testID="paywall-sheet" style={[styles.sheet, { maxHeight: height - insets.top - 8 }]}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text testID="paywall-label" style={[pwText.supportStrong, { fontSize: 14, flex: 1 }]}>{label}</Text>
          {!locked && (
            <Pressable testID="paywall-close" accessibilityRole="button" accessibilityLabel="Fechar" onPress={onClose} style={styles.close}>
              <PwIcon name="close" stroke={pw.charcoal} size={22} />
            </Pressable>
          )}
        </View>
        <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Heading({ title, children }: { title: string; children: string }) {
  // Em telas estreitas a letra diminui, para o título manter as linhas do design.
  const size = Math.min(26, Math.floor((useWindowDimensions().width - 48) / 13));
  return (
    <View style={{ gap: 6 }}>
      <Text testID="paywall-title" accessibilityRole="header" style={[pwText.titleMd, { fontSize: size, lineHeight: 29 }]}>{title}</Text>
      <Text style={[pwText.body, { lineHeight: 22 }]}>{children}</Text>
    </View>
  );
}

/** Uma marca por uso. Limites grandes viram uma barra só. */
function Segments({ used, limit }: { used: number; limit: number }) {
  const count = limit <= 10 ? limit : 1;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", gap: 5, marginTop: -4 }}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: count === 1 || index < used ? pw.forest : pw.cardBorder }} />
      ))}
    </View>
  );
}

function Action({ label, note, onPress, loading, testID }: { label: string; note?: string; onPress: () => void; loading?: boolean; testID: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Button testID={testID} label={label} loading={loading} onPress={onPress} style={{ minHeight: 56, borderRadius: pw.radiusButton }} />
      {note && <Text testID={`${testID}-note`} style={[pwText.support, { textAlign: "center" }]}>{note}</Text>}
    </View>
  );
}

function TextLink({ label, onPress, disabled, testID }: { label: string; onPress: () => void; disabled?: boolean; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" disabled={disabled} onPress={onPress} style={styles.textLink}>
      <Text style={[pwText.itemStrong, { color: pw.forest, textDecorationLine: "underline" }]}>{label}</Text>
    </Pressable>
  );
}

function RoundIcon({ name, dim }: { name: "calendar" | "coins"; dim?: boolean }) {
  return (
    <View style={[styles.roundIcon, { backgroundColor: dim ? "#EFE9DD" : pw.selectedBg }]}>
      <PwIcon name={name} stroke={dim ? pw.muted : pw.forest} size={18} />
    </View>
  );
}

function BalanceRow({ icon, title, detail, value, active, dim }: { icon: "calendar" | "coins"; title: string; detail: string; value: number; active?: boolean; dim?: boolean }) {
  return (
    <View accessible accessibilityLabel={`${title}: ${value}. ${detail}${active ? ". Usa agora" : ""}`} style={styles.balanceRow}>
      <RoundIcon name={icon} dim={dim} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 8 }}>
          <Text style={pwText.itemStrong}>{title}</Text>
          {active && <Badge label="Usa agora" />}
        </View>
        <Text style={pwText.support}>{detail}</Text>
      </View>
      <Text style={[pwText.price, { fontSize: 26, lineHeight: 30 }, dim && { color: pw.muted }]}>{value}</Text>
    </View>
  );
}

/** Prévias do plano e créditos, com a marca de onde sai a próxima. */
function Balance({ usage, renewal, showCredits }: { usage: PlanUsage; renewal: string; showCredits: boolean }) {
  const { included, credits, source } = usage.tryon;
  const left = Math.max(0, included.limit - included.used);
  return (
    <View style={styles.box}>
      <BalanceRow
        icon="calendar"
        title="Prévias do plano"
        detail={usage.plan === "PREMIUM" ? `Voltam a ${included.limit} em ${renewal}` : `De ${F.previewsTrial} para experimentar. Não renovam`}
        value={left}
        active={left > 0}
        dim={left === 0}
      />
      {showCredits && (
        <>
          <View style={styles.rule} />
          <BalanceRow icon="coins" title="Créditos" detail="Comprados, não vencem" value={credits} active={source === "CREDIT"} />
        </>
      )}
    </View>
  );
}

function StoreProblem() {
  return (
    <InfoBox tone="warning">
      {purchasesAvailable()
        ? "Não conseguimos carregar os preços agora. Verifique a conexão e tente de novo."
        : "As compras não estão disponíveis nesta versão do app. Atualize o Vestory pela loja."}
    </InfoBox>
  );
}

function Selling({ store, loading, choice, busy }: { store: Store | undefined; loading: boolean; choice: ChosenPlan | null; busy: boolean }) {
  if (loading) return <Skeleton style={{ height: 96, borderRadius: pw.radiusCard }} />;
  if (!store || !choice) return <StoreProblem />;
  return <PlanOptions testID="paywall" store={store} choice={choice} disabled={busy} />;
}

function Packs({ packs, pack, loading, disabled, onPick }: { packs: Pack[]; pack: Pack | null; loading: boolean; disabled: boolean; onPick: (credits: number) => void }) {
  if (loading) return <Skeleton style={{ height: 160, borderRadius: pw.radiusCard }} />;
  if (!pack) return <StoreProblem />;
  const cheapest = Math.min(...packs.map((item) => item.product.price / item.credits));
  return (
    <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
      {packs.map((item) => {
        const unit = item.product.price / item.credits;
        const each = money(unit, item.product.currencyCode);
        const active = item === pack;
        return (
          <Pressable
            key={item.credits}
            testID={`paywall-pack-${item.credits}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => onPick(item.credits)}
            style={[styles.pack, active && styles.packActive]}
          >
            <View style={[styles.radio, active && styles.radioActive]} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={pwText.itemStrong}>{item.credits} créditos</Text>
              {packs.length > 1 && unit === cheapest && <Badge label="Melhor preço" />}
              {each && <Text style={pwText.support}>{each} por prévia</Text>}
            </View>
            <Text style={pwText.price}>{item.product.priceString}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type ExitOption = NonNullable<NonNullable<Store["exit"]>[PlanChoice]>;

/** Oferta para quem desiste: a etiqueta com o preço menor. Todos os valores saem da loja. */
function ExitOffer({ plan, offer, regular, busy, onSubscribe, onRestore, onDismiss, children }: { plan: PlanChoice; offer: ExitOption; regular: { price: number; priceString: string }; busy: boolean; onSubscribe: () => void; onRestore: () => void; onDismiss: () => void; children: ReactNode }) {
  const annual = plan === "annual";
  const { product } = offer.option;
  const now = offer.intro ?? { price: product.price, priceString: product.priceString };
  const less = regular.price - now.price;
  // Sem centavos quando o desconto é redondo: "R$ 50 a menos".
  const lessText = money(less, product.currencyCode, Math.abs(less - Math.round(less)) < 0.005 ? 0 : 2);
  const ratio = now.price / regular.price;
  const title = annual
    ? lessText
      ? `Leve o plano anual por ${`${lessText} a menos`.replace(/ /g, "\u00a0")}`
      : `Leve o plano anual por ${now.priceString}`
    : ratio <= 0.5 && ratio > 0.45
      ? "Um mês de Premium pela metade do preço"
      : `Um mês de Premium por ${now.priceString}`;
  const perMonth = product.pricePerMonthString;
  return (
    <>
      <PriceTag
        name={annual ? "Plano anual" : "Plano mensal"}
        from={regular.priceString}
        price={now.priceString}
        detail={annual ? `por ano${perMonth ? `, ou ${perMonth} por mês` : ""}` : "no primeiro mês"}
      />
      <Heading title={title}>
        {annual
          ? `Tudo do Premium, com ${P.generationsPerMonth} looks por mês.${offer.trial ? ` E os ${offer.trial} continuam valendo.` : ""}`
          : `São ${P.generationsPerMonth} looks para testar com as suas roupas, sem plano anual.`}
      </Heading>
      {children}
      <Action
        testID="paywall-exit-subscribe"
        label={offer.trial ? `Começar ${offer.trial}` : `Assinar por ${now.priceString}`}
        note={
          annual
            ? `${offer.trial ? `Depois, ${product.priceString} por ano` : "Cobrança hoje e a cada ano"}. Cancele quando quiser.`
            : `Depois, ${product.priceString} por mês. Cancele quando quiser.`
        }
        loading={busy}
        onPress={onSubscribe}
      />
      <TextLink testID="paywall-dismiss" label="Não, obrigado" disabled={busy} onPress={onDismiss} />
      <LegalLinks testID="paywall" onRestore={onRestore} />
    </>
  );
}

/** Etiqueta de roupa com o preço, desenhada sobre 342 x 184 e ajustada à largura. */
function PriceTag({ name, from, price, detail }: { name: string; from: string; price: string; detail: string }) {
  const [width, setWidth] = useState(342);
  const s = width / 342;
  return (
    <View
      accessible
      accessibilityLabel={`${name}: de ${from} por ${price} ${detail}`}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.tag, { height: 184 * s }]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 342 184" style={StyleSheet.absoluteFill}>
        <Circle cx={174} cy={98} r={98} fill="#43594A" />
        <Path d="M72 40.5L288 26.7Q298.5 26 299.3 37L306.7 140Q307.4 151 296.5 152L80.5 168.5L40 133L37 81Z" fill={pw.ivory} />
        <Circle cx={66} cy={105} r={9} fill={pw.forest} />
        <Path d="M7 3C24 30 28 48 36 70C43 91 54 101 66 105" stroke={pw.sand} strokeWidth={3} strokeLinecap="round" fill="none" />
      </Svg>
      <View style={{ position: "absolute", left: 96 * s, top: 44 * s, width: 200 * s, transform: [{ rotate: "-3.6deg" }] }}>
        <Text numberOfLines={1} style={[pwText.itemStrong, { fontSize: 14 * s }]}>
          {name}
          <Text style={[pwText.support, { fontSize: 14 * s }]}>  <Text style={{ textDecorationLine: "line-through" }}>{from}</Text></Text>
        </Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[pwText.number, { fontSize: 42 * s, lineHeight: 48 * s, letterSpacing: -2 * s, color: pw.forest }]}>{price}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[pwText.support, { fontSize: 14 * s, lineHeight: 19 * s }]}>{detail}</Text>
      </View>
    </View>
  );
}

/** Abre os pacotes de créditos ou, sem loja nesta versão do app, a tela de planos, que explica. */
export const openCredits = () => (purchasesAvailable() ? openPaywall({ name: "credits" }) : router.push("/plans"));

const styles = StyleSheet.create({
  scrim: { flex: 1, marginBottom: -30, backgroundColor: color.overlay.scrim },
  sheet: { backgroundColor: pw.ivory, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingTop: 10 },
  handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: pw.sand },
  header: { flexDirection: "row", alignItems: "center", minHeight: 44, marginTop: 4, paddingLeft: 24, paddingRight: 14 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: 24, paddingTop: 4, gap: 16 },
  textLink: { minHeight: 44, alignItems: "center", justifyContent: "center", marginVertical: -4 },
  box: { backgroundColor: pw.white, borderWidth: 1, borderColor: pw.cardBorder, borderRadius: pw.radiusCard, paddingHorizontal: 14 },
  waiting: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 66, marginBottom: 12 },
  shortcut: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, marginTop: -6 },
  balanceRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 62, paddingVertical: 10 },
  rule: { height: 1, backgroundColor: pw.divider },
  roundIcon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  pack: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, paddingHorizontal: 14, borderRadius: pw.radiusCard, borderWidth: 2, borderColor: pw.cardBorder, backgroundColor: pw.white },
  packActive: { borderColor: pw.forest, backgroundColor: pw.selectedBg },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: pw.radioOff, backgroundColor: pw.white },
  radioActive: { borderColor: pw.forest, borderWidth: 7 },
  tag: { backgroundColor: pw.forest, borderRadius: 22, overflow: "hidden" },
});
