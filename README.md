# Vesto — POC da integração com IA

Prova de conceito do fluxo que depende de IA no Vesto: **da foto da peça ao look montado**.

1. O app envia a foto para o Supabase Storage.
2. A Edge Function `classify-item` pede ao Claude (visão) a ficha da peça.
3. O usuário revisa e confirma os atributos (tela 16).
4. A Edge Function `generate-looks` filtra as peças candidatas, pede ao Claude até três combinações e valida a resposta antes de gravar.

O design e a especificação estão em [vesto-handoff/](vesto-handoff/).

## Estrutura

```
apps/mobile            App React Native (Expo SDK 58, Expo Router)
packages/domain        Taxonomia, contratos (zod), filtro de candidatas, regras de composição
packages/ai            Prompts, esquemas de saída, provedores (Claude e fake) e validação dos looks
packages/design-tokens Tokens do handoff prontos para o React Native
supabase/migrations    Tabelas, RLS, bucket privado e limite de peças
supabase/functions     Edge Functions classify-item e generate-looks
e2e/api                Teste de ponta a ponta da API (Vitest, contra o Supabase local)
e2e/maestro            Teste de ponta a ponta do app (Maestro, no simulador)
e2e/fixtures           Fotos de exemplo e o script que as gera
```

`packages/domain` e `packages/ai` são importados tanto pelo app e pelos testes (Node) quanto pelas Edge Functions (Deno). Por isso os imports internos desses pacotes usam a extensão `.ts`.

## Como rodar

Pré-requisitos: Node 22.13+ (com o Node 20.19 tudo roda, mas o Expo 58 e o supabase-js avisam que ele não é mais suportado), pnpm 10, Docker, Supabase CLI. Para o app: Xcode com um simulador. Para o teste do app: Maestro.

```bash
pnpm install
pnpm supabase:start                                   # Postgres, Auth, Storage (Docker)
cp supabase/functions/.env.example supabase/functions/.env
pnpm functions                                        # Edge Functions em :54321/functions/v1
```

Em outro terminal:

```bash
cp apps/mobile/.env.example apps/mobile/.env          # preencha a ANON_KEY de `supabase status`
pnpm mobile                                           # tecle "i" para abrir no simulador iOS
```

### Usando o Claude de verdade

O `.env.example` das funções vem com `AI_PROVIDER=fake`, um provedor determinístico que **não olha a foto**: ele decide pelo nome do arquivo. Serve para testes e para navegar o fluxo sem custo.

Para testar a IA, edite `supabase/functions/.env`:

```
ANTHROPIC_API_KEY=sk-ant-...
```

apague a linha `AI_PROVIDER=fake` e reinicie `pnpm functions`. Sem chave e sem `AI_PROVIDER=fake` as funções respondem `AI_NOT_CONFIGURED`; elas nunca caem no fake em silêncio.

| Uso | Modelo padrão | Variável |
| --- | --- | --- |
| Classificação da foto | `claude-haiku-5-5` | `ANTHROPIC_CLASSIFY_MODEL` |
| Geração de looks | `claude-sonnet-5-5` | `ANTHROPIC_LOOKS_MODEL`, `ANTHROPIC_LOOKS_EFFORT` (padrão `low`) |

### Provador virtual ("look em você")

O Claude não gera imagens, então a prévia do look no corpo usa o Gemini (família Nano Banana), que recebe a foto do usuário e as fotos das peças na mesma chamada. O `.env.example` vem com `IMAGE_PROVIDER=fake`, que devolve a própria foto enviada, sem vestir nada.

Para testar de verdade, em `supabase/functions/.env` apague `IMAGE_PROVIDER=fake` e preencha:

```
GEMINI_API_KEY=...
# GEMINI_IMAGE_MODEL=gemini-nano-banana-2.1   (padrão)
```

A verificação da foto de corpo inteiro (tela 29) usa o Claude Haiku, com a mesma `ANTHROPIC_API_KEY`.

A integração com o Gemini segue a documentação de novembro de 2026 e ainda não foi exercitada contra a API real. O fornecedor fica atrás da interface `ImageProvider` em `packages/ai/src/image.ts`, para ser trocado sem mexer no resto.

## Testes

```bash
pnpm test        # unidade: domínio e pipeline de IA (sem rede)
pnpm e2e:api     # ponta a ponta da API; precisa do Supabase e das funções no ar
pnpm e2e:mobile  # ponta a ponta do app; precisa também de `pnpm mobile` e do simulador aberto
```

`e2e:api` roda com o provedor que estiver configurado nas funções. Com o fake é determinístico; com o Claude ele valida a estrutura (categoria de cada peça, composição dos looks, peças só do usuário) e gasta tokens de verdade.

`e2e:mobile` foi escrito para o provedor fake e apaga os dados do Expo Go no simulador antes de começar.

## O que a POC cobre

| Tela do handoff | Na POC |
| --- | --- |
| 12, 13 Guarda-roupa | Grade, filtros, aviso de pendências, progresso até oito peças, marcar como suja, excluir |
| 14 Captura | Câmera e galeria do sistema, fotos de exemplo, cadastro manual |
| 15 Pendências | Estados `UPLOADING` → `QUEUED` → `PROCESSING` → `REVIEW_REQUIRED` / `FAILED`, por polling |
| 16 Revisão | Todos os atributos editáveis, etiqueta "Inferido", confirmação obrigatória |
| 19 Criar look | Ocasião, modo, clima manual, período, peça obrigatória, observação, contador de gerações |
| 20 Look | Alternativas Seguro / Elegante / Criativo, peças, explicação, dicas, favoritar, "Vou usar este" |
| 18 Meus looks | Biblioteca com filtros Todos / Favoritos / Usados, favoritar na lista, atalho para a prévia |
| 26 Perfil | Uso do beta (peças, gerações, prévias), foto do provador, atalho para os looks |
| 28, 29 Provador: foto | Orientações, autorização obrigatória, verificação da foto no backend |
| 31 Look em você | Prévia com selo "Prévia gerada por IA", "Gerar de novo", limite mensal |
| 32 Foto do provador | Trocar foto e "Apagar foto e todas as prévias" |
| 23 Look sem peças | Situação por categoria, motivo e atalho para liberar a peça |
| 24 Limite | 30 gerações por mês, aplicado no backend |

Regras aplicadas no backend: RLS por usuário em todas as tabelas e no Storage, limite de 50 peças (trigger), 60 classificações e 30 gerações por mês, composição do look, peça obrigatória em todas as alternativas. Tentativa sem resultado ou com erro não consome geração.

## O que ficou de fora ou diferente do handoff

- **Stack de backend:** Supabase (Postgres, Auth, Storage, Edge Functions) no lugar de NestJS, Prisma, BullMQ e R2. A classificação roda dentro da requisição da função, sem fila.
- **Remoção de fundo:** não existe. O app mostra a foto original; o recorte (`cutout.webp`) e a miniatura dependem do serviço de imagens.
- **Login e onboarding:** cada instalação entra como usuário anônimo do Supabase. O perfil de estilo é fixo (atual: casual básico; desejado: casual elegante), então o modo Atual / Transição / Ideal só muda a instrução enviada ao Claude.
- **Pontuação do motor:** o backend filtra candidatas por disponibilidade, formalidade da ocasião e clima, mas não calcula a pontuação ponderada (ocasião 25%, cores 20%...). A faixa de formalidade por ocasião em `packages/domain/src/taxonomy.ts` é uma heurística a validar.
- **Afinidade de estilo por peça:** vem do Claude na classificação (uma das pendências da seção 16).
- **Clima:** escolha manual, sem Open-Meteo. **Categorias de look, descartar look, Style Gap, DNA de estilo, medidas e prévia automática:** fora do escopo.
- **Provador:** o limite de 20 prévias por mês é uma escolha da POC (o handoff deixa a definir). Acessórios não entram na prévia. A geração roda dentro da requisição, sem fila; prévia parada há mais de 3 minutos é tratada como falha no app.
- **Tela 14:** usa a câmera do sistema em vez do visor próprio com moldura.
# vesto
