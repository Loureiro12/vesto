import { z } from "zod";
import {
  CLIMATES,
  COLOR_FAMILIES,
  FITS,
  ItemAttributesSchema,
  LAYERS,
  MATERIALS,
  OUTFIT_TYPES,
  PATTERNS,
  REJECTION_REASONS,
  SLOTS,
  STYLES,
  SUBCATEGORIES,
  WISH_VERDICTS,
  categoryOf,
  type ItemAttributes,
  type PhotoCheck,
  type RejectionReason,
  type Style,
} from "@vesto/domain";

// Esquemas enviados ao Claude como structured output. Ficam sem min/max e sem
// regex de propósito: a API só garante o formato, e os limites são aplicados
// depois, em normalizeClassification e validateOutfit.

const AiColorSchema = z.object({
  name: z.string().describe("Nome da cor em português, como o dono da peça diria: 'Off-white', 'Azul-marinho'"),
  family: z.enum(COLOR_FAMILIES),
  hex: z.string().describe("Hexadecimal aproximado no formato #RRGGBB"),
});

const affinityShape = Object.fromEntries(
  STYLES.map((style) => [style, z.number().describe("Afinidade de 0 a 1")]),
) as Record<Style, z.ZodNumber>;

export const AiClassificationSchema = z.object({
  usable: z
    .boolean()
    .describe("false quando a foto não permite cadastrar exatamente uma peça de roupa, calçado ou acessório"),
  rejectionReason: z.enum(REJECTION_REASONS).describe("NONE quando usable é true"),
  rejectionDetail: z.string().describe("Uma frase curta em português explicando o problema; vazio quando usable é true"),
  name: z.string().describe("Nome curto em português, até 4 palavras, sem marca: 'Camisa de linho', 'Chino bege'"),
  subcategory: z.enum(SUBCATEGORIES),
  colorPrimary: AiColorSchema,
  colorsSecondary: z.array(AiColorSchema).describe("Até 3 cores secundárias visíveis; vazio para peça de uma cor só"),
  pattern: z.enum(PATTERNS),
  formalityMin: z.number().int().describe("1 a 5, a ocasião mais casual em que a peça funciona"),
  formalityMax: z.number().int().describe("1 a 5, a ocasião mais formal em que a peça funciona"),
  climates: z.array(z.enum(CLIMATES)).describe("Climas em que a peça é confortável"),
  material: z.enum(MATERIALS).describe("UNKNOWN quando não dá para dizer pela foto"),
  materialInferred: z.boolean().describe("true quando o material é um palpite pela aparência, não uma certeza"),
  fit: z.enum(FITS).describe("UNKNOWN quando a foto não mostra a modelagem"),
  fitInferred: z.boolean().describe("true quando a modelagem é um palpite"),
  layer: z.enum(LAYERS),
  styleAffinities: z.object(affinityShape),
});
export type AiClassification = z.infer<typeof AiClassificationSchema>;

export const AiLooksSchema = z.object({
  outfits: z.array(
    z.object({
      type: z.enum(OUTFIT_TYPES),
      name: z.string().describe("Nome curto do look em português, até 4 palavras: 'Linho e loafer'"),
      items: z.array(
        z.object({
          ref: z.string().describe("Referência da peça exatamente como veio na lista, por exemplo 'p3'"),
          slot: z.enum(SLOTS),
        }),
      ),
      explanation: z
        .string()
        .describe("2 a 3 frases em português, falando com o usuário, sobre por que o look funciona para o pedido"),
      stylingTips: z.array(z.string()).describe("1 ou 2 dicas práticas de como usar as peças"),
    }),
  ),
  limitations: z
    .array(z.string())
    .describe("Ressalvas honestas em português, por exemplo uma peça que faria falta; vazio se não houver"),
});
export type AiLooks = z.infer<typeof AiLooksSchema>;

export const AiPhotoCheckSchema = z.object({
  fullBody: z.boolean().describe("true quando a pessoa aparece inteira, da cabeça aos pés, de frente ou quase de frente"),
  lighting: z.boolean().describe("true quando a pessoa está nítida e bem iluminada, sem contraluz forte nem borrão"),
  singlePerson: z.boolean().describe("true quando há exatamente uma pessoa em destaque na foto"),
});
export type AiPhotoCheck = z.infer<typeof AiPhotoCheckSchema>;

/** Monta o resultado da tela 29, com o motivo da primeira verificação reprovada. */
export function toPhotoCheck(ai: AiPhotoCheck): PhotoCheck {
  const reason = !ai.singlePerson
    ? "A foto precisa mostrar só você."
    : !ai.fullBody
      ? "A foto precisa mostrar o corpo inteiro, da cabeça aos pés."
      : !ai.lighting
        ? "A foto ficou escura ou sem foco. Tente com mais luz."
        : null;
  return { ...ai, approved: reason === null, reason };
}

export const AiReferenceSchema = z.object({
  usable: z.boolean().describe("false quando a imagem não mostra roupas que deem para analisar"),
  traits: z
    .array(z.string())
    .describe("2 a 4 características das roupas, em português, com até 4 palavras cada: 'Tons neutros', 'Camisa sobre camiseta'"),
  styleAffinities: z.object(affinityShape),
});
export type AiReference = z.infer<typeof AiReferenceSchema>;

const REJECTION_MESSAGES: Record<Exclude<RejectionReason, "NONE">, string> = {
  MULTIPLE_ITEMS: "A foto tem mais de uma peça. Fotografe uma peça por vez.",
  NOT_CLOTHING: "Não encontramos uma peça de roupa, calçado ou acessório na foto.",
  TOO_DARK_OR_BLURRY: "A foto ficou escura ou sem foco. Tente de novo com mais luz.",
  OTHER: "Não conseguimos identificar a peça nesta foto.",
};

export type NormalizedClassification =
  | { usable: true; attributes: ItemAttributes }
  | { usable: false; reason: RejectionReason; message: string };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function normalizeHex(hex: string): string {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  // Cinza neutro quando o modelo devolve algo que não é uma cor.
  return match ? `#${match[1]!.toUpperCase()}` : "#808080";
}

/**
 * Converte a saída do modelo nos atributos do domínio. O formato já vem
 * garantido pelo structured output; aqui entram os limites que o esquema não
 * expressa (faixas, tamanhos, coerência) e a categoria derivada da subcategoria.
 */
export function normalizeClassification(ai: AiClassification): NormalizedClassification {
  if (!ai.usable) {
    const reason = ai.rejectionReason === "NONE" ? "OTHER" : ai.rejectionReason;
    return { usable: false, reason, message: REJECTION_MESSAGES[reason] };
  }

  const a = clamp(Math.round(ai.formalityMin), 1, 5);
  const b = clamp(Math.round(ai.formalityMax), 1, 5);
  const color = (c: AiClassification["colorPrimary"]) => ({
    name: c.name.trim().slice(0, 40) || "Sem nome",
    family: c.family,
    hex: normalizeHex(c.hex),
  });
  const climates = [...new Set(ai.climates)];

  const attributes = ItemAttributesSchema.parse({
    name: ai.name.trim().slice(0, 60),
    category: categoryOf(ai.subcategory),
    subcategory: ai.subcategory,
    colorPrimary: color(ai.colorPrimary),
    colorsSecondary: ai.colorsSecondary.slice(0, 3).map(color),
    pattern: ai.pattern,
    formalityMin: Math.min(a, b),
    formalityMax: Math.max(a, b),
    // Sem clima informado, a peça não é filtrada por clima.
    climates: climates.length > 0 ? climates : ["HOT", "MILD", "COLD"],
    material: ai.material,
    // UNKNOWN é sempre incerto, por definição.
    materialInferred: ai.materialInferred || ai.material === "UNKNOWN",
    fit: ai.fit,
    fitInferred: ai.fitInferred || ai.fit === "UNKNOWN",
    layer: ai.layer,
    styleAffinities: Object.fromEntries(
      STYLES.map((s) => [s, Math.round(clamp(ai.styleAffinities[s], 0, 1) * 100) / 100]),
    ),
  });
  return { usable: true, attributes };
}

/**
 * Leitura de uma peça desejada (foto de loja, print ou descrição). Mesma ficha
 * do cadastro, mais o texto de busca para achar a peça em lojas.
 */
export const AiWishItemSchema = AiClassificationSchema.extend({
  usable: z.boolean().describe("false quando não dá para identificar exatamente uma peça de roupa, calçado ou acessório"),
  searchQuery: z
    .string()
    .describe("Texto curto para buscar a peça em lojas brasileiras, como o usuário digitaria: 'camisa de linho off-white masculina'"),
});
export type AiWishItem = z.infer<typeof AiWishItemSchema>;

export const AiWishVerdictSchema = z.object({
  verdict: z.enum(WISH_VERDICTS),
  headline: z.string().describe("Uma frase curta com o parecer, falando com o usuário: 'Combina com quase tudo que você tem'"),
  summary: z.string().describe("2 a 3 frases explicando o parecer, citando o estilo dele e peças do guarda-roupa pelo nome"),
  reasons: z.array(z.string()).describe("2 a 4 pontos a favor, cada um com uma frase curta"),
  cautions: z.array(z.string()).describe("0 a 3 pontos de atenção, cada um com uma frase curta; vazio se não houver"),
  outfits: z.array(
    z.object({
      name: z.string().describe("Nome curto da combinação, até 4 palavras"),
      items: z.array(
        z.object({
          ref: z.string().describe("Referência exatamente como veio na lista: 'nova' para a peça desejada, 'p3' para uma peça dele"),
          slot: z.enum(SLOTS),
        }),
      ),
      explanation: z.string().describe("1 a 2 frases sobre por que a combinação funciona"),
    }),
  ),
});
export type AiWishVerdict = z.infer<typeof AiWishVerdictSchema>;

/**
 * Diagnóstico do guarda-roupa. Cada sugestão vem com a mesma ficha do cadastro
 * de peças, para o código medir o encaixe dela como mede o de um desejo.
 */
export const AiWardrobeAnalysisSchema = z.object({
  headline: z.string().describe("Uma frase curta com o diagnóstico, falando com o usuário: 'Boa base casual, faltam peças que elevem o visual'"),
  strengths: z.array(z.string()).describe("1 a 3 pontos fortes do guarda-roupa, uma frase curta cada, citando peças pelo nome"),
  gaps: z.array(z.string()).describe("1 a 3 lacunas que afastam do estilo desejado, uma frase curta cada"),
  suggestions: z.array(
    AiClassificationSchema.omit({ usable: true, rejectionReason: true, rejectionDetail: true }).extend({
      description: z
        .string()
        .describe("Descrição da peça como o usuário buscaria em uma loja, com tipo, cor e material: 'tênis de couro branco liso, cano baixo, masculino'"),
      reason: z.string().describe("1 a 2 frases sobre por que esta peça é a próxima compra, citando peças dele com que ela combina"),
    }),
  ),
});
export type AiWardrobeAnalysis = z.infer<typeof AiWardrobeAnalysisSchema>;

/** Saída da busca em lojas. Vem como JSON em texto, porque a busca na web não combina com structured output. */
export const AiStoreSearchSchema = z.object({
  offers: z.array(
    z.object({
      store: z.string(),
      title: z.string(),
      url: z.string(),
      price: z.string().nullable().optional(),
    }),
  ),
  note: z.string().nullable().optional(),
});
export type AiStoreSearch = z.infer<typeof AiStoreSearchSchema>;
