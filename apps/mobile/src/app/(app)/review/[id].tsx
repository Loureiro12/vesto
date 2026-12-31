import { router, useLocalSearchParams } from "expo-router";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CLIMATES,
  CLIMATE_LABELS,
  FITS,
  FIT_LABELS,
  FORMALITY_LABELS,
  FORMALITY_LEVELS,
  ItemAttributesSchema,
  MATERIALS,
  MATERIAL_LABELS,
  PATTERNS,
  PATTERN_LABELS,
  categoryOf,
  cutoutOf,
  formalityRangeLabel,
  rowToAttributes,
  subcategoriesOf,
  subcategoryLabel,
  type Climate,
  type Color,
  type Fit,
  type ItemAttributes,
  type Layer,
  type Material,
  type Pattern,
  type Subcategory,
  type WardrobeItemRow,
} from "@vesto/domain";
import { useConfirmItem, useDeleteItem, useItems, useRevertItemImage, useSignedUrls } from "@/lib/api";
import { captureHref, leaveItems, replaceHref } from "@/lib/resume-look";
import { Tag } from "@/ui/forms";
import { Button, Card, Centered, InfoBox, OptionSheet, Photo, Preload, Row, Screen } from "@/ui/kit";
import { Tip } from "@/ui/first-steps";
import { color, radius, typography } from "@/ui/theme";
import { Private } from "@/ui/private";

// Tela 16 (Revisão da peça). A confirmação é sempre obrigatória: só aqui a
// peça passa para READY e começa a entrar nos looks.

const PALETTE: Color[] = [
  { name: "Preto", family: "BLACK", hex: "#1C1C1C" },
  { name: "Branco", family: "WHITE", hex: "#FFFFFF" },
  { name: "Off-white", family: "WHITE", hex: "#F2EEE3" },
  { name: "Cinza", family: "GRAY", hex: "#8A8D91" },
  { name: "Bege", family: "BEIGE", hex: "#C8B897" },
  { name: "Marrom", family: "BROWN", hex: "#6B4226" },
  { name: "Azul-marinho", family: "NAVY", hex: "#1F2A44" },
  { name: "Azul", family: "BLUE", hex: "#3B6FB5" },
  { name: "Verde", family: "GREEN", hex: "#4E7A4B" },
  { name: "Verde-oliva", family: "GREEN", hex: "#5B6341" },
  { name: "Vermelho", family: "RED", hex: "#B03A2E" },
  { name: "Rosa", family: "PINK", hex: "#E3A1B4" },
  { name: "Roxo", family: "PURPLE", hex: "#6C4A8C" },
  { name: "Amarelo", family: "YELLOW", hex: "#E2C044" },
  { name: "Laranja", family: "ORANGE", hex: "#D9792B" },
  { name: "Colorido", family: "MULTICOLOR", hex: "#9A9A9A" },
];

const MID_LAYER: Subcategory[] = ["SWEATER", "KNIT", "CARDIGAN", "HOODIE"];
function defaultLayer(subcategory: Subcategory): Layer {
  if (MID_LAYER.includes(subcategory)) return "MID";
  return categoryOf(subcategory) === "OUTERWEAR" ? "OUTER" : "BASE";
}

// Listas dos seletores, montadas uma vez só.
const SUBCATEGORY_OPTIONS = CATEGORIES.flatMap((category) =>
  subcategoriesOf(category).map((value) => ({ value, label: subcategoryLabel(value), section: CATEGORY_LABELS[category] })),
);
const PATTERN_OPTIONS = PATTERNS.map((value) => ({ value, label: PATTERN_LABELS[value] }));
const FORMALITY_OPTIONS = FORMALITY_LEVELS.map((value) => ({ value, label: FORMALITY_LABELS[value] }));
const CLIMATE_OPTIONS = CLIMATES.map((value) => ({ value, label: CLIMATE_LABELS[value] }));
const MATERIAL_OPTIONS = MATERIALS.map((value) => ({ value, label: MATERIAL_LABELS[value] }));
const FIT_OPTIONS = FITS.map((value) => ({ value, label: FIT_LABELS[value] }));

/** Peça que falhou ou foi criada à mão chega sem atributos: campos vazios. */
const initialDraft = (item: WardrobeItemRow): Draft =>
  rowToAttributes(item) ?? { colorsSecondary: [], materialInferred: false, fitInferred: false, styleAffinities: {} };

/**
 * Campo do nome com estado próprio: digitar não redesenha o resto da tela. O
 * valor atual fica numa referência que o "Confirmar e salvar" lê.
 */
const NameField = memo(function NameField({ initial, onChange }: { initial: string; onChange: (name: string) => void }) {
  const [name, setName] = useState(initial);
  return (
    <Private style={{ flex: 1 }}>
      <TextInput
        testID="item-name"
        accessibilityLabel="Nome da peça"
        value={name}
        onChangeText={(text) => {
          setName(text);
          onChange(text);
        }}
        placeholder="Ex.: Camisa de linho"
        placeholderTextColor={color.text.secondary}
        maxLength={60}
        style={[typography.bodyLg, styles.nameInput]}
      />
    </Private>
  );
});

type Draft = Partial<ItemAttributes>;
type Field = "subcategory" | "color" | "pattern" | "formality" | "climates" | "material" | "fit";

const FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  category: "Tipo",
  subcategory: "Tipo",
  colorPrimary: "Cor",
  pattern: "Estampa",
  formalityMin: "Formalidade",
  formalityMax: "Formalidade",
  climates: "Clima",
  material: "Material",
  fit: "Modelagem",
};

export default function ReviewRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // A rota é reaproveitada ao passar para a próxima peça da fila; a key
  // garante que o rascunho da peça anterior não vaze para a seguinte.
  return <Review key={id} id={id} />;
}

function Review({ id }: { id: string }) {
  const items = useItems();
  const confirm = useConfirmItem();
  const deleteItem = useDeleteItem();
  const revertImage = useRevertItemImage();
  const item = items.data?.find((i) => i.id === id);
  // Próxima peça da fila: o endereço e a imagem dela já ficam prontos, para a
  // troca de tela depois de salvar não mostrar a foto em branco.
  const upcoming = (items.data ?? []).find((i) => i.status === "REVIEW_REQUIRED" && i.id !== id);
  const urls = useSignedUrls([cutoutOf(item), cutoutOf(upcoming)]);
  const upcomingUrl = urls[cutoutOf(upcoming) ?? ""];

  // Com as peças já em memória o rascunho nasce pronto, sem passar pela tela de espera.
  const [draft, setDraft] = useState<Draft | null>(() => (item ? initialDraft(item) : null));
  const [open, setOpen] = useState<Field | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef(draft?.name ?? "");
  const onNameChange = useCallback((name: string) => {
    nameRef.current = name;
    setError(null);
  }, []);

  useEffect(() => {
    if (!item || draft) return;
    const initial = initialDraft(item);
    nameRef.current = initial.name ?? "";
    setDraft(initial);
  }, [item, draft]);

  if (items.isPending || !draft) {
    return (
      <Screen centeredTitle title="Revisar peça" leading="close" onLeading={() => router.back()}>
        <Centered>
          <ActivityIndicator color={color.brand.primary} />
        </Centered>
      </Screen>
    );
  }
  if (!item) {
    return (
      <Screen centeredTitle title="Revisar peça" leading="close" onLeading={() => router.replace("/wardrobe")} scroll={false}>
        <Centered>
          <Text style={[typography.bodyLg, { color: color.text.secondary }]}>Esta peça não existe mais.</Text>
        </Centered>
      </Screen>
    );
  }

  const queue = (items.data ?? []).filter((i) => i.status === "REVIEW_REQUIRED");
  const position = Math.max(1, queue.findIndex((i) => i.id === id) + 1);
  const hasPhoto = Boolean(item.original_path);
  const classified = item.classified_at !== null && item.status === "REVIEW_REQUIRED";
  const patch = (changes: Draft) => {
    setError(null);
    setDraft((d) => ({ ...d, ...changes }));
  };

  const formalitySelected =
    draft.formalityMin && draft.formalityMax
      ? FORMALITY_LEVELS.filter((l) => l >= draft.formalityMin! && l <= draft.formalityMax!)
      : [];
  const toggleFormality = (level: number) => {
    const { formalityMin: min, formalityMax: max } = draft;
    if (!min || !max) return patch({ formalityMin: level, formalityMax: level });
    if (level < min) return patch({ formalityMin: level });
    if (level > max) return patch({ formalityMax: level });
    if (min === max) return;
    if (level === min) return patch({ formalityMin: min + 1 });
    if (level === max) return patch({ formalityMax: max - 1 });
    patch({ formalityMin: level, formalityMax: level });
  };
  const toggleClimate = (climate: Climate) => {
    const current = draft.climates ?? [];
    const next = current.includes(climate) ? current.filter((c) => c !== climate) : [...current, climate];
    if (next.length > 0) patch({ climates: CLIMATES.filter((c) => next.includes(c)) });
  };

  const save = () => {
    const candidate = {
      ...draft,
      name: nameRef.current.trim(),
      category: draft.subcategory ? categoryOf(draft.subcategory) : undefined,
      layer: draft.layer ?? (draft.subcategory ? defaultLayer(draft.subcategory) : undefined),
    };
    const parsed = ItemAttributesSchema.safeParse(candidate);
    if (!parsed.success) {
      const missing = [...new Set(parsed.error.issues.map((i) => FIELD_LABELS[String(i.path[0])]).filter(Boolean))];
      setError(`Preencha: ${missing.join(", ")}.`);
      return;
    }
    confirm.mutate(
      { id: item.id, attributes: parsed.data },
      {
        onSuccess: () => {
          // Edição de uma peça já confirmada: volta para o detalhe.
          if (item.status === "READY" && router.canGoBack()) return router.back();
          const next = queue.find((i) => i.id !== item.id);
          if (next) router.replace(`/review/${next.id}`);
          else leaveItems();
        },
        onError: (e) => setError(e.message),
      },
    );
  };

  const colors = draft.colorPrimary && !PALETTE.some((c) => c.name === draft.colorPrimary!.name) ? [draft.colorPrimary, ...PALETTE] : PALETTE;
  const empty = "Escolher";

  return (
    <Screen
      centeredTitle
      title={item.status === "READY" ? "Editar peça" : "Revisar peça"}
      leading="close"
      onLeading={() => (router.canGoBack() ? router.back() : router.replace("/wardrobe"))}
      trailing={
        queue.length > 0 ? (
          <Text style={[typography.bodySm, { color: color.text.secondary }]}>
            {position} de {queue.length}
          </Text>
        ) : undefined
      }
      footer={
        <>
          {error && <InfoBox tone="error">{error}</InfoBox>}
          <Button testID="confirm-item" label="Confirmar e salvar" onPress={save} loading={confirm.isPending} disabled={deleteItem.isPending} />
          {hasPhoto && item.status !== "READY" && (
            <Button
              variant="text"
              label="Refazer a foto"
              loading={deleteItem.isPending}
              disabled={confirm.isPending}
              onPress={() => (item.catalog_id ? router.replace(replaceHref(item.id)) : deleteItem.mutate(item, { onSuccess: () => router.replace(captureHref()) }))}
            />
          )}
        </>
      }
    >
      <Preload uris={[upcomingUrl]} />
      {item.status !== "READY" && (
        <Tip id="review">
          Isto é o que o app identificou na foto. Confira nome, categoria, cores e clima, corrija o que estiver errado e toque em “Confirmar e salvar”.
        </Tip>
      )}
      {hasPhoto && (
        <View>
          <Photo loader fit="contain" uri={urls[cutoutOf(item) ?? ""]} label={item.name ?? undefined} style={styles.photo} />
          {item.cutout_path && (
            <View style={styles.cutoutTag}>
              <Tag label="Foto preparada" />
            </View>
          )}
        </View>
      )}
      {hasPhoto && item.cutout_path && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: -6 }}>
          <Text style={[typography.bodySm, { color: color.text.secondary, flex: 1 }]}>
            Deixamos só a peça, em fundo limpo. Se ela não ficou igual à sua, volte para a foto original.
          </Text>
          <Button
            variant="text"
            testID="use-original-photo"
            label="Usar a original"
            loading={revertImage.isPending}
            onPress={() => revertImage.mutate(item)}
            style={{ paddingHorizontal: 0 }}
          />
        </View>
      )}
      <Text style={[typography.bodyLg, { color: color.text.secondary }]}>
        {classified
          ? "Identificamos os atributos abaixo. Toque para corrigir o que estiver errado."
          : "Preencha os atributos da peça."}
      </Text>
      <Card>
        <View style={[styles.nameRow]}>
          <Text style={[typography.bodyLg, { color: color.text.secondary }]}>Nome</Text>
          <NameField initial={draft.name ?? ""} onChange={onNameChange} />
        </View>
        <Row testID="field-subcategory" label="Tipo" value={draft.subcategory ? subcategoryLabel(draft.subcategory) : empty} onPress={() => setOpen("subcategory")} />
        <Row label="Cor" value={draft.colorPrimary?.name ?? empty} swatch={draft.colorPrimary?.hex} onPress={() => setOpen("color")} />
        <Row label="Estampa" value={draft.pattern ? PATTERN_LABELS[draft.pattern] : empty} onPress={() => setOpen("pattern")} />
        <Row
          label="Formalidade"
          value={draft.formalityMin && draft.formalityMax ? formalityRangeLabel(draft.formalityMin, draft.formalityMax) : empty}
          onPress={() => setOpen("formality")}
        />
        <Row label="Clima" value={draft.climates?.length ? draft.climates.map((c, i) => (i === 0 ? CLIMATE_LABELS[c] : CLIMATE_LABELS[c].toLowerCase())).join(", ") : empty} onPress={() => setOpen("climates")} />
        <Row label="Material" tag={draft.material && draft.materialInferred ? "Inferido" : undefined} value={draft.material ? MATERIAL_LABELS[draft.material] : empty} onPress={() => setOpen("material")} />
        <Row last label="Modelagem" tag={draft.fit && draft.fitInferred ? "Inferido" : undefined} value={draft.fit ? FIT_LABELS[draft.fit] : empty} onPress={() => setOpen("fit")} />
      </Card>

      <OptionSheet
        visible={open === "subcategory"}
        title="Tipo"
        selected={draft.subcategory ? [draft.subcategory] : []}
        options={SUBCATEGORY_OPTIONS}
        onSelect={(subcategory: Subcategory) => {
          // Trocar o tipo muda a camada padrão; o resto da ficha continua valendo.
          patch({ subcategory, category: categoryOf(subcategory), layer: defaultLayer(subcategory) });
          setOpen(null);
        }}
        onClose={() => setOpen(null)}
      />
      <OptionSheet
        visible={open === "color"}
        title="Cor"
        selected={draft.colorPrimary ? [draft.colorPrimary.name] : []}
        options={colors.map((c) => ({ value: c.name, label: c.name, swatch: c.hex }))}
        onSelect={(name: string) => {
          patch({ colorPrimary: colors.find((c) => c.name === name) });
          setOpen(null);
        }}
        onClose={() => setOpen(null)}
      />
      <OptionSheet
        visible={open === "pattern"}
        title="Estampa"
        selected={draft.pattern ? [draft.pattern] : []}
        options={PATTERN_OPTIONS}
        onSelect={(pattern: Pattern) => {
          patch({ pattern });
          setOpen(null);
        }}
        onClose={() => setOpen(null)}
      />
      <OptionSheet
        multiple
        visible={open === "formality"}
        title="Formalidade (do mais casual ao mais formal)"
        selected={formalitySelected}
        options={FORMALITY_OPTIONS}
        onSelect={toggleFormality}
        onClose={() => setOpen(null)}
      />
      <OptionSheet
        multiple
        visible={open === "climates"}
        title="Clima"
        selected={draft.climates ?? []}
        options={CLIMATE_OPTIONS}
        onSelect={toggleClimate}
        onClose={() => setOpen(null)}
      />
      <OptionSheet
        visible={open === "material"}
        title="Material"
        selected={draft.material ? [draft.material] : []}
        options={MATERIAL_OPTIONS}
        onSelect={(material: Material) => {
          // Escolha do usuário deixa de ser palpite da IA.
          patch({ material, materialInferred: material === "UNKNOWN" });
          setOpen(null);
        }}
        onClose={() => setOpen(null)}
      />
      <OptionSheet
        visible={open === "fit"}
        title="Modelagem"
        selected={draft.fit ? [draft.fit] : []}
        options={FIT_OPTIONS}
        onSelect={(fit: Fit) => {
          patch({ fit, fitInferred: fit === "UNKNOWN" });
          setOpen(null);
        }}
        onClose={() => setOpen(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { height: 220, borderRadius: radius.cardLg, borderWidth: 1, borderColor: color.border.default, backgroundColor: color.background.surface },
  cutoutTag: { position: "absolute", left: 12, bottom: 12 },
  nameRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border.default },
  nameInput: { textAlign: "right", color: color.text.primary, fontFamily: typography.titleSection.fontFamily, paddingVertical: 8 },
});
