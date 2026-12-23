import { router } from "expo-router";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { CATEGORY_LABELS, CLIMATE_LABELS, LIMITS, greetingName, type Category } from "@vesto/domain";
import { useItems, useLooks, useReferences, useTryonProfile } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useTour, type TourStepId, type TourTab } from "@/lib/tour";
import { useReadyItems } from "@/lib/wardrobe";
import { useWeather } from "@/lib/weather";
import { Button } from "./kit";
import { color, radius, typography } from "./theme";
import { Private } from "./private";

// Cartão dos primeiros passos. Fica no topo de cada aba: na aba do passo atual
// mostra a explicação e a tarefa; nas outras, um atalho para voltar ao roteiro.
// O conteúdo de cada passo olha o estado real da conta (peças, looks, foto do
// provador), então a tarefa aparece como feita assim que o usuário a conclui.

const TITLES: Record<TourStepId, string> = {
  welcome: "Bem-vindo ao Vestory",
  wardrobe: "Seu guarda-roupa digital",
  looks: "Looks prontos com o que você tem",
  tryon: "Provador: veja o look em você",
  evolution: "Sua evolução de estilo",
  profile: "Seu perfil e o seu gosto",
};

export function TourCard({ tab }: { tab: TourTab }) {
  const tour = useTour();
  if (!tour.active) return null;

  if (tour.step.tab !== tab) {
    return (
      <Pressable
        testID="tour-resume"
        accessibilityRole="button"
        accessibilityLabel={`Continuar os primeiros passos, passo ${tour.index + 1} de ${tour.total}: ${TITLES[tour.step.id]}`}
        onPress={() => router.navigate(tour.step.route)}
        style={({ pressed }) => [styles.resume, pressed && { opacity: 0.8 }]}
      >
        <Text style={[typography.bodyMd, styles.resumeText]} numberOfLines={1}>
          Primeiros passos · {tour.index + 1} de {tour.total}
        </Text>
        <Text style={[typography.bodyMd, styles.resumeAction]}>Continuar ›</Text>
      </Pressable>
    );
  }

  const last = tour.index === tour.total - 1;
  const skip = () =>
    Alert.alert("Pular os primeiros passos?", "Você pode rever quando quiser em Perfil.", [
      { text: "Continuar vendo", style: "cancel" },
      { text: "Pular", onPress: tour.finish },
    ]);

  return (
    <View testID="tour-card" style={styles.card}>
      {/* O botão de avançar fica no topo: assim ele nunca some atrás do rodapé da tela, por mais longo que o passo seja. */}
      <View style={styles.top}>
        <Text testID="tour-progress" style={[typography.overline, { color: color.text.tertiary, flex: 1 }]}>
          Primeiros passos · {tour.index + 1} de {tour.total}
        </Text>
        <Pressable
          testID="tour-next"
          accessibilityRole="button"
          accessibilityLabel={last ? "Concluir os primeiros passos" : "Próximo passo"}
          hitSlop={8}
          onPress={tour.next}
          style={({ pressed }) => [styles.next, pressed && { opacity: 0.85 }]}
        >
          <Text style={[typography.button, { color: color.text.onPrimary, fontSize: 14 }]}>{last ? "Concluir" : "Próximo ›"}</Text>
        </Pressable>
      </View>
      <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {Array.from({ length: tour.total }, (_, i) => (
          <View key={i} style={[styles.dot, i <= tour.index && styles.dotOn]} />
        ))}
      </View>
      <Text testID="tour-title" accessibilityRole="header" style={[typography.headingSm, { color: color.text.primary }]}>
        {TITLES[tour.step.id]}
      </Text>
      <StepContent id={tour.step.id} />
      {(tour.index > 0 || !last) && (
        <View style={styles.footer}>
          {tour.index > 0 ? (
            <Pressable testID="tour-back" accessibilityRole="button" hitSlop={12} onPress={tour.back} style={styles.link}>
              <Text style={[typography.bodyMd, styles.linkText]}>‹ Voltar</Text>
            </Pressable>
          ) : (
            <View />
          )}
          {!last && (
            <Pressable testID="tour-skip" accessibilityRole="button" hitSlop={12} onPress={skip} style={styles.link}>
              <Text style={[typography.bodyMd, { color: color.text.secondary }]}>Pular os primeiros passos</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

/** Dica curta nas telas de dentro (pendências, revisão, criar look), só durante os primeiros passos. */
export function TourHint({ children }: { children: string }) {
  const tour = useTour();
  if (!tour.active) return null;
  return (
    <View testID="tour-hint" style={styles.hint}>
      <Text style={[typography.overline, { color: color.text.tertiary, fontSize: 11 }]}>Primeiros passos</Text>
      <Text style={[typography.bodyMd, { color: color.text.primary }]}>{children}</Text>
    </View>
  );
}

function StepContent({ id }: { id: TourStepId }) {
  switch (id) {
    case "welcome":
      return <Welcome />;
    case "wardrobe":
      return <WardrobeStep />;
    case "looks":
      return <LooksStep />;
    case "tryon":
      return <TryonStep />;
    case "evolution":
      return <EvolutionStep />;
    case "profile":
      return <ProfileStep />;
  }
}

const P = ({ children }: { children: React.ReactNode }) => (
  <Text style={[typography.bodyMd, { color: color.text.secondary }]}>{children}</Text>
);

const B = ({ children }: { children: React.ReactNode }) => (
  <Text style={{ color: color.text.primary, fontFamily: typography.button.fontFamily }}>{children}</Text>
);

/** Lista numerada: "como funciona" em poucos passos. */
function HowTo({ items }: { items: React.ReactNode[] }) {
  return (
    <View style={{ gap: 8 }}>
      {items.map((item, index) => (
        <View key={index} style={styles.how}>
          <View style={styles.number}>
            <Text style={[typography.tag, { color: color.text.onPrimary }]}>{index + 1}</Text>
          </View>
          <Text style={[typography.bodyMd, { color: color.text.secondary, flex: 1 }]}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

/** Estado de uma tarefa do passo: feita (com o que foi feito) ou por fazer (com o botão). */
function Task({ done, doneText, children }: { done: boolean; doneText: string; children?: React.ReactNode }) {
  if (done) {
    return (
      <View testID="tour-task-done" style={styles.done} accessible accessibilityLabel={`Feito. ${doneText}`}>
        <Text style={[typography.bodyMd, { color: color.brand.primary, fontFamily: typography.button.fontFamily }]}>✓</Text>
        <Text style={[typography.bodyMd, { color: color.text.primary, flex: 1 }]}>{doneText}</Text>
      </View>
    );
  }
  return <View style={{ gap: 8 }}>{children}</View>;
}

function Welcome() {
  const { profile } = useSession();
  const weather = useWeather();
  const name = greetingName(profile?.first_name);
  return (
    <>
      <Private>
        <P>
          {name ? `${name}, o ` : "O "}Vestory monta looks com as roupas que você já tem e mostra, mês a mês, o quanto o seu guarda-roupa
          se aproxima do estilo que você quer ter. Vamos passar pelas cinco partes do app:
        </P>
      </Private>
      <View style={{ gap: 4 }}>
        <P>
          <B>Roupas</B>: você fotografa suas peças.
        </P>
        <P>
          <B>Looks</B>: o app monta combinações prontas.
        </P>
        <P>
          <B>Provador</B>: você vê o look no seu corpo.
        </P>
        <P>
          <B>Evolução</B>: você acompanha o caminho até o seu estilo.
        </P>
        <P>
          <B>Perfil</B>: você ajusta o seu gosto.
        </P>
      </View>
      {weather.status === "ready" ? (
        <Task done doneText={`Clima ativado: agora ${weather.weather.temperatureC}°, ${CLIMATE_LABELS[weather.weather.climate].toLowerCase()}. Os looks já saem para o tempo do dia.`} />
      ) : weather.status === "prompt" ? (
        <Task done={false} doneText="">
          <P>
            Para começar: com a sua localização, o app vê a temperatura de agora e monta o look para o clima do dia. É opcional, e a
            posição não fica guardada.
          </P>
          <Button variant="secondary" testID="tour-weather" label="Ativar clima" onPress={() => void weather.enable()} style={styles.taskButton} />
        </Task>
      ) : weather.status === "denied" ? (
        <P>O clima está desligado. Se quiser ativar depois, libere a localização do Vestory nos ajustes do aparelho; até lá você escolhe o clima à mão ao criar um look.</P>
      ) : null}
    </>
  );
}

function WardrobeStep() {
  const items = useItems();
  const ready = useReadyItems();
  const pending = (items.data ?? []).filter((i) => i.status !== "READY").length;
  const missing = Math.max(0, LIMITS.activationItems - ready.length);
  return (
    <>
      <P>Tudo começa aqui: o app só sugere o que está no seu armário, então quanto mais peças, melhores os looks.</P>
      <HowTo
        items={[
          <>
            <B>Fotografe uma peça por vez</B>, ou escolha várias fotos da galeria. A tela da câmera mostra como tirar uma boa foto.
          </>,
          <>
            <B>O app prepara a imagem</B>, deixando só a peça, e identifica tipo, cor, formalidade e clima.
          </>,
          <>
            <B>Você confere e confirma.</B> Dá para corrigir qualquer campo antes de a peça entrar no guarda-roupa.
          </>,
        ]}
      />
      {ready.length > 0 ? (
        <Task
          done
          doneText={
            missing > 0
              ? `${ready.length} ${ready.length === 1 ? "peça cadastrada" : "peças cadastradas"}. Com mais ${missing}, o diagnóstico do seu estilo fica completo.`
              : `${ready.length} peças cadastradas. Seu diagnóstico de estilo já está completo.`
          }
        />
      ) : pending > 0 ? (
        <Task done={false} doneText="">
          <P>Sua foto já foi enviada. Falta conferir o que o app identificou.</P>
          <Button variant="secondary" testID="tour-pending" label="Ver pendências" onPress={() => router.push("/pending")} style={styles.taskButton} />
        </Task>
      ) : (
        <Task done={false} doneText="">
          <Button variant="secondary" testID="tour-add-item" label="Cadastrar minha primeira peça" onPress={() => router.push("/capture")} style={styles.taskButton} />
        </Task>
      )}
    </>
  );
}

const LOOK_SLOTS: Category[] = ["TOP", "BOTTOM", "FOOTWEAR"];

function LooksStep() {
  const ready = useReadyItems();
  const looks = useLooks();
  const count = (looks.data ?? []).length;
  const missing = LOOK_SLOTS.filter((slot) => !ready.some((item) => item.category === slot && item.availability === "AVAILABLE"));
  return (
    <>
      <P>Aqui ficam os looks que o app monta para você, sempre com peças do seu guarda-roupa.</P>
      <HowTo
        items={[
          <>
            <B>Toque em Criar look</B> e diga a ocasião, o clima e o período do dia.
          </>,
          <>
            <B>Receba até três alternativas</B>: Seguro, Elegante e Criativo, cada uma com a explicação de por que funciona.
          </>,
          <>
            <B>Favorite, descarte ou marque “Vou usar este”.</B> O look usado entra no seu diário, e o motivo de um descarte ensina o
            app.
          </>,
        ]}
      />
      {count > 0 ? (
        <Task done doneText={`Você já tem ${count} ${count === 1 ? "look salvo" : "looks salvos"}.`} />
      ) : missing.length > 0 ? (
        <Task done={false} doneText="">
          <P>
            Um look precisa de parte de cima, parte de baixo e calçado. Falta cadastrar: {missing.map((slot) => CATEGORY_LABELS[slot].toLowerCase()).join(", ")}.
          </P>
          <Button variant="secondary" testID="tour-add-item" label="Cadastrar peças" onPress={() => router.push("/capture")} style={styles.taskButton} />
        </Task>
      ) : (
        <Task done={false} doneText="">
          <Button variant="secondary" testID="tour-create-look" label="Criar meu primeiro look" onPress={() => router.push("/create-look")} style={styles.taskButton} />
        </Task>
      )}
    </>
  );
}

function TryonStep() {
  const tryon = useTryonProfile();
  const hasPhoto = Boolean(tryon.data?.photo_path);
  return (
    <>
      <P>
        Em qualquer look, a aba <B>Em você</B> mostra uma prévia de como a combinação fica no seu corpo, sem tirar nada do cabide.
      </P>
      <HowTo
        items={[
          <>
            <B>Envie uma foto sua de corpo inteiro</B>, uma única vez. O app confere se ela serve.
          </>,
          <>
            <B>Abra um look e toque em “Em você”.</B> A prévia é gerada por IA e vem sempre identificada assim.
          </>,
        ]}
      />
      <P>A foto fica privada na sua conta, é usada só para as prévias e pode ser trocada ou apagada quando você quiser, em Perfil.</P>
      <Task done={hasPhoto} doneText="Sua foto do provador já está enviada.">
        <Button variant="secondary" testID="tour-tryon-photo" label="Enviar minha foto" onPress={() => router.push("/tryon/photo")} style={styles.taskButton} />
        <P>É opcional: dá para fazer depois, direto num look.</P>
      </Task>
    </>
  );
}

function EvolutionStep() {
  const { profile } = useSession();
  return (
    <>
      <P>
        Esta é a parte que diferencia o Vestory: em vez de só dizer o que vestir hoje, ele mostra o caminho entre o estilo que você tem
        e o que quer ter.
      </P>
      <HowTo
        items={[
          <>
            <B>Alinhamento</B>: o quanto as suas peças já combinam com o estilo desejado. Sobe conforme você cadastra peças.
          </>,
          <>
            <B>Seu guarda-roupa hoje</B>: quais estilos aparecem mais nas suas roupas.
          </>,
          <>
            <B>Cobertura por categoria</B>: onde há peças suficientes para variar os looks e onde está limitado.
          </>,
        ]}
      />
      <P>No Início, o “Próximo passo” sempre diz o que fazer agora para avançar, sem empurrar compras.</P>
      {!profile?.primary_desired && (
        <Task done={false} doneText="">
          <P>Para calcular o alinhamento, o app precisa saber aonde você quer chegar.</P>
          <Button variant="secondary" testID="tour-quiz" label="Fazer o teste de estilo" onPress={() => router.push("/profile/quiz")} style={styles.taskButton} />
        </Task>
      )}
    </>
  );
}

function ProfileStep() {
  const { profile } = useSession();
  const references = useReferences();
  const referenceCount = (references.data ?? []).length;
  return (
    <>
      <P>Aqui você ajusta o que o app sabe sobre o seu gosto. Tudo o que muda aqui muda as próximas sugestões.</P>
      <HowTo
        items={[
          <>
            <B>DNA de estilo</B>: saiu das suas respostas iniciais. Refaça o teste quando o seu gosto mudar.
          </>,
          <>
            <B>Referências</B>: salve fotos de looks de que você gosta. O app lê só as roupas e puxa as sugestões nessa direção.
          </>,
          <>
            <B>Preferências e restrições</B>: cores que você evita, conforto e o dress code do trabalho.
          </>,
          <>
            <B>Privacidade e meus dados</B>: apague a foto do provador ou a conta inteira, na hora.
          </>,
        ]}
      />
      {!profile?.first_name && (
        <Button variant="secondary" testID="tour-name" label="Dizer como quero ser chamado" onPress={() => router.push("/profile/name")} style={styles.taskButton} />
      )}
      <Task
        done={referenceCount > 0}
        doneText={`Você já salvou ${referenceCount} ${referenceCount === 1 ? "referência" : "referências"} de estilo.`}
      >
        <Button variant="secondary" testID="tour-reference" label="Adicionar uma referência" onPress={() => router.push("/references")} style={styles.taskButton} />
      </Task>
      <P>Pronto: é só isso. Para rever estes passos, use “Rever os primeiros passos” aqui no Perfil.</P>
    </>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.surface.selected, borderRadius: radius.cardLg, padding: 18, gap: 12 },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  dots: { flexDirection: "row", gap: 6 },
  dot: { flex: 1, height: 4, borderRadius: 2, backgroundColor: color.border.default },
  dotOn: { backgroundColor: color.brand.primary },
  how: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  number: { width: 22, height: 22, borderRadius: 11, backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center", marginTop: 1 },
  done: { flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: color.background.surface, borderRadius: radius.control, padding: 12 },
  taskButton: { minHeight: 48 },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  next: { minHeight: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: color.brand.primary, alignItems: "center", justifyContent: "center" },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { color: color.brand.primary, fontFamily: typography.button.fontFamily },
  resume: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, borderRadius: radius.control, backgroundColor: color.surface.selected },
  resumeText: { flex: 1, color: color.text.primary, fontFamily: typography.button.fontFamily },
  resumeAction: { color: color.brand.primary, fontFamily: typography.button.fontFamily },
  hint: { gap: 4, padding: 14, borderRadius: radius.control, backgroundColor: color.surface.selected },
});
