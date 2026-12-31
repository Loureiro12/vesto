# Vestory

Prova de conceito do fluxo que depende de IA no Vestory: **da foto da peça ao look montado**.

1. O app envia a foto para o Supabase Storage.
2. A Edge Function `classify-item` pede ao Claude (visão) a ficha da peça.
3. O usuário revisa e confirma os atributos (tela 16).
4. A Edge Function `generate-looks` filtra as peças candidatas, pede ao Claude até três combinações e valida a resposta antes de gravar.

O design e a especificação estão em [vesto-handoff/](vesto-handoff/).

## Marca

O app se chama **Vestory** (antes, Vesto). A identidade está em [vestory-rebranding-design/](vestory-rebranding-design/): manual, pranchas, telas e os arquivos do logo.

- **Arquivos de marca do app:** ícone, splash, ícone adaptativo do Android e favicon são gerados a partir dos SVGs oficiais por `node apps/mobile/scripts/generate-brand.mjs`. Não edite os PNGs de `apps/mobile/assets` à mão.
- **Splash (tela 00a):** nativa, configurada no plugin `expo-splash-screen` em `app.json`: fundo Forest e o monograma "v." com 56 dp.
- **Abertura animada (tela 00b):** `apps/mobile/src/ui/AberturaAnimada.tsx`. Começa igual à splash, revela "estory" empurrando o ponto e some para o app. Toca só na abertura a frio e respeita a redução de movimento.
- **Posicionamento:** a evolução do estilo vem antes da IA. A IA não aparece em nome, títulos nem botões; onde ela gera algo visível, há o selo "Prévia gerada por IA".

| Loja | Campo | Texto |
| --- | --- | --- |
| App Store e Google Play | Nome | Vestory: Seu Estilo Masculino |
| App Store | Subtítulo | Evolua seu estilo, peça a peça |
| Google Play | Descrição curta | Descubra seu estilo, monte looks com as roupas que você já tem e evolua. |

Nomes internos não mudaram: o escopo dos pacotes (`@vesto/*`), o `slug` do Expo (`vesto`, ligado ao projeto no EAS), o bundle id do iOS (`app.vesto.poc`) e o `project_id` do Supabase local. Nenhum deles aparece para o usuário. No Android o identificador é `br.com.appvesto`, porque aparece no endereço da Play Store.

## Estrutura

```
apps/mobile            App React Native (Expo SDK 58, Expo Router)
apps/site              Site de divulgação (página estática)
packages/domain        Taxonomia, contratos (zod), filtro de candidatas, regras de composição
packages/ai            Prompts, esquemas de saída, provedores (Claude e fake) e validação dos looks
packages/design-tokens Tokens do handoff prontos para o React Native
supabase/migrations    Tabelas, RLS, bucket privado e limite de peças
supabase/functions     Edge Functions classify-item e generate-looks
e2e/api                Teste de ponta a ponta da API (Vitest, contra o Supabase local)
e2e/maestro            Teste de ponta a ponta do app (Maestro, no simulador)
e2e/fixtures           Fotos de exemplo e o script que as gera
e2e/demo               Preenche uma conta vazia para demonstração e capturas
lojas/                 Textos, imagens, formulários e roteiro de envio para as lojas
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

### Primeiro look

Quem cria a conta cai em `/first-look` (`apps/mobile/src/app/(app)/first-look.tsx`): marca, em três telas, as peças básicas que já tem e recebe um look de verdade, sem fotografar nada. As regras ficam em `packages/domain/src/first-look.ts`: a ordem das peças segue o estilo desejado, a ocasião vem da rotina respondida no onboarding e, com uma peça de cada tipo, o pedido nunca volta com peça faltando.

- **Peças marcadas:** entram em `wardrobe_items` prontas, com `catalog_id` e sem foto. O app mostra a foto de exemplo (`apps/mobile/assets/catalog`) até a pessoa enviar a dela, na mesma peça (`/capture?replace=<id>`), então os looks continuam valendo. Descartar a foto nova devolve o exemplo.
- **Limite:** a primeira geração da conta não conta (`isFirstUse`, em `supabase/functions/_shared/plan.ts`).
- **Início:** sem look, o convite (`FirstLookInvite`) toma o lugar de "Criar look"; depois, a lista do que falta (`FirstStepsCard`). Cada aba se explica na primeira visita (`Tip`).
- **Oferta do Premium:** a do primeiro acesso só abre depois do primeiro look (`apps/mobile/src/lib/first-offer.ts`).

Para publicar: `supabase db push` antes das funções (`supabase functions deploy generate-looks generate-tryon suggest-looks`) e do app, porque eles leem `catalog_id`.

### Look com peça faltando

Quando falta peça para o pedido, `generate-looks` grava a tentativa como `MISSING_ITEMS` (sem gastar geração) e o app (`apps/mobile/src/ui/missing-look.tsx`) mostra, conforme o guarda-roupa de agora:

- **Faltam uma ou duas peças:** as da pessoa, completadas com peças do catálogo (`packages/domain/src/catalog.ts`). Cada sugestão pode ser fotografada, salva nos desejos ou trocada.
- **Nenhuma peça:** um look inteiro sugerido, como lista do que cadastrar.
- **A peça existe, mas foi barrada** pelo clima, pela ocasião ou por estar indisponível: "Usar mesmo assim" refaz o pedido com `relaxCategories`.
- **Nada mais falta:** gerar o look de verdade.

As combinações vêm de `suggest-looks`, com limite próprio (`suggestionsPerMonth`, em `packages/domain/src/plans.ts`); sem limite ou sem IA, `basicSuggestion` monta uma por regra. Ficam em `look_generations.suggestions`. Salvar nos desejos não gasta análise. As fotos do catálogo entram em `apps/mobile/src/lib/catalog-images.ts`; sem foto, o app desenha a peça.

Para publicar: `supabase db push` e `supabase functions deploy suggest-looks generate-looks`.

### Provador virtual ("look em você")

O Claude não gera imagens, então a prévia do look no corpo usa o Gemini (família Nano Banana), que recebe a foto do usuário e as fotos das peças na mesma chamada. O `.env.example` vem com `IMAGE_PROVIDER=fake`, que devolve a própria foto enviada, sem vestir nada.

Para testar de verdade, em `supabase/functions/.env` apague `IMAGE_PROVIDER=fake` e preencha:

```
GEMINI_API_KEY=...
# GEMINI_IMAGE_MODEL=gemini-nano-banana-2.1   (padrão)
```

A verificação da foto de corpo inteiro (tela 29) usa o Claude Haiku, com a mesma `ANTHROPIC_API_KEY`.

A integração com o Gemini segue a documentação de novembro de 2026 e ainda não foi exercitada contra a API real. O fornecedor fica atrás da interface `ImageProvider` em `packages/ai/src/image.ts`, para ser trocado sem mexer no resto.

### Preparação da foto da peça

Ao cadastrar uma peça, a função `classify-item` prepara a imagem que o app mostra no lugar da foto original. São duas etapas, e cada uma só roda se estiver configurada:

1. **Imagem de catálogo (Gemini):** o gerador de imagens refaz a foto com só a peça, centralizada, com a luz corrigida e em fundo branco. Liga sozinha quando há `GEMINI_API_KEY`; `ITEM_IMAGE_PREP=off` desliga. É uma imagem gerada: o prompt pede fidelidade à peça, mas cor e detalhes podem mudar, por isso a tela de revisão tem "Usar a original".
2. **Recorte (serviço em `apps/image-processing`, rembg):** tira o fundo e gera a miniatura, em WebP transparente. Liga com `CUTOUT_SERVICE_URL`.

Com as duas, o recorte é feito sobre a imagem de catálogo. Só com a primeira, o app mostra a imagem de fundo branco. Sem nenhuma, ou se alguma falhar, a peça fica com a foto original; o cadastro nunca é interrompido por isso. A foto original é sempre mantida e é ela que vai para a classificação e para o provador.

Cada falha fica em `image_failures` com o motivo, e a Visão geral do painel mostra um aviso quando o gerador para (limite de gastos no Google, chave recusada, serviço fora do ar) ou quando há peças sem imagem. O botão "Refazer imagens" chama `retry-item-images`, em lotes de 3; cada imagem refeita é cobrada pelo Google e não entra no custo de IA do painel.

O mesmo aviso sai por e-mail pelo Resend, um por queda, com lembrete a cada 24 horas enquanto houver falhas (`_shared/image-alert.ts`). Liga com os secrets `RESEND_API_KEY` e `ALERT_EMAIL_TO` (endereços separados por vírgula); `ALERT_EMAIL_FROM` troca o remetente, que precisa ser de um domínio verificado no Resend. Para conferir, use "Enviar e-mail de teste" no fim da Visão geral do painel.

Teste com um Gemini de mentira: veja o cabeçalho de `e2e/api/image-health.test.ts`.

Cada peça cadastrada custa uma geração de imagem. A chamada ao Gemini ainda não foi exercitada contra a API real; nos testes locais ela foi verificada com um servidor que imita a API.

```bash
pnpm images:build     # constrói a imagem Docker (baixa o modelo, cerca de 180 MB)
pnpm images           # sobe o serviço em :8000
```

Em `supabase/functions/.env`, defina `CUTOUT_SERVICE_URL=http://host.docker.internal:8000` e reinicie `pnpm functions`. Sem a variável, a remoção de fundo fica desligada.

Em produção, o serviço precisa ser hospedado à parte (Cloud Run, Fly.io ou similar, com 2 GB de memória ou mais). Defina `SERVICE_TOKEN` no serviço e os secrets `CUTOUT_SERVICE_URL` e `CUTOUT_SERVICE_TOKEN` no Supabase. Cada recorte levou de 3 a 6 segundos em CPU nos testes locais.

### Verificação de e-mail e recuperação de senha

Os dois fluxos usam um código de 6 dígitos enviado por e-mail, digitado no app; não há link para abrir. Por isso os modelos de e-mail precisam mostrar `{{ .Token }}`.

- **Local:** já configurado em `supabase/config.toml`, com os modelos em `supabase/templates`. Os e-mails caem no Mailpit, em http://127.0.0.1:54324.
- **Nuvem:** em Authentication → Sign In / Providers → Email, ligue "Confirm email". Em Authentication → Email Templates, cole o conteúdo de `supabase/templates/confirmation.html` em "Confirm signup" e o de `recovery.html` em "Reset password". Sem isso o e-mail chega com um link, e o app fica esperando um código que não vem.
- **Envio:** o e-mail embutido do Supabase tem limite baixo por hora. Para testers de verdade, configure um SMTP próprio em Authentication → Emails → SMTP Settings.

### Login com Apple e Google

Os botões só aparecem quando `EXPO_PUBLIC_AUTH_PROVIDERS` lista o provedor (`apple`, `google` ou `apple,google`) no build. Ligue só depois de configurar o provedor no Supabase.

- **Apple (nativo, só iOS):** em Authentication → Sign In / Providers → Apple, habilite e informe o bundle id do app em "Client IDs". O `app.json` já pede a capacidade "Sign in with Apple".
- **Google (navegador do sistema):** crie um cliente OAuth do tipo "Web" no Google Cloud, com a URL de callback que o Supabase mostra na tela do provedor. Informe o Client ID e o Secret em Authentication → Sign In / Providers → Google. Em Authentication → URL Configuration, adicione `vestory://**` às Redirect URLs.

Nenhum dos dois foi exercitado contra os provedores reais. A Apple exige "Entrar com a Apple" sempre que o app oferece outro login social, por isso os dois andam juntos no iOS.

### Nome e clima

- **Nome:** pedido na tela de criar conta e guardado em `profiles.first_name`. No login com Apple ou Google, vem do provedor (a Apple só informa o nome na primeira autorização). Pode ser editado no Perfil. A saudação do Início usa só o primeiro nome.
- **Localização (opcional):** o app nunca pede a localização sozinho. O Início mostra "Ativar clima" e a tela de criar look mostra "Usar minha localização"; se o usuário negar, o convite some e o clima continua manual.
- **Temperatura:** com a permissão, o app consulta o Open-Meteo direto do aparelho e mostra a temperatura no Início, em "Look de hoje" e em "Criar look", onde o clima já vem preenchido. A temperatura acompanha o pedido de look enquanto o usuário não trocar o clima à mão.
- **Privacidade:** a posição é arredondada para uma casa decimal (cerca de 11 km) antes de sair do aparelho e não é guardada no app nem no banco. O Open-Meteo é gratuito para uso não comercial; o handoff já pedia para validar a licença comercial antes do lançamento.

### Lista de desejos

Peças que o usuário pensa em comprar, em Guarda-roupa → Lista de desejos (ou pelo cartão do Início). Não está no handoff.

- **Entrada:** foto ou print, descrição em texto, link da loja, ou qualquer combinação. Com link, a função lê título, descrição, preço e imagem das marcações da página (Open Graph e JSON-LD); muitas lojas bloqueiam leitura automática, e nesse caso vale a descrição ou o print.
- **Análise (`analyze-wish`):** o Claude preenche a mesma ficha das peças do guarda-roupa; o código mede o encaixe no estilo desejado, quantas peças combinam, quantos looks novos ela abre, repetição e cor evitada (`computeWishFit`); o Claude dá o parecer (vale a compra, vale pensar, melhor não agora) e monta até três combinações, validadas pelo mesmo código dos looks. Pode ser refeita quando o guarda-roupa muda.
- **Busca em lojas (`find-wish-stores`):** só a pedido, usa a busca na web da API da Anthropic (cobrada à parte, por isso o limite de 15 por mês). Só entram endereços que vieram nos resultados da busca; o que o modelo escrever de memória é descartado.
- **"Comprei":** leva a peça para o guarda-roupa com a ficha preenchida e a imagem do desejo, parando na revisão.
- **Segurança do link:** o endereço vem do usuário e é buscado pelo servidor, então só passam `http(s)` de sites públicos; IP literal, nomes locais e redirecionamentos para rede interna são recusados (`normalizeProductUrl` e `supabase/functions/_shared/product-page.ts`).

Para publicar: `supabase db push` (tabelas `wishlist_items` e `store_searches`) e `supabase functions deploy analyze-wish find-wish-stores`. A busca na web precisa estar habilitada na organização, no Console da Anthropic.

### Site de divulgação

`apps/site` é a página que apresenta o app e leva para as lojas: HTML, CSS e três scripts pequenos, sem framework. Para ver:

```bash
pnpm --filter @vesto/site dev   # http://127.0.0.1:4321
```

**Publicar na Vercel:** importe o repositório e defina **Root Directory** como `apps/site`; o resto vem de `apps/site/vercel.json`. O build (`build.mjs`, sem dependências) copia o site para `public/`, completa o endereço canônico e a imagem de compartilhamento com o domínio do projeto e, em produção, para se ainda houver `{{CAMPO}}` sem preencher. Em prévias, só avisa.

O `vercel.json` também define a política de segurança de conteúdo (CSP): ao usar um serviço externo novo no site, inclua o endereço dele ali, ou o navegador bloqueia.

O layout veio do design e está em estilos inline no `index.html`; `css/estilo.css` guarda os estilos globais e as animações. Em relação ao design, a implementação acrescenta: prints em WebP com PNG de reserva, carregamento adiado das imagens abaixo da primeira tela, o efeito de revelar ao rolar também no Safari e no Firefox (`js/revela.js`), foco visível no teclado e rolagem suave até as âncoras.

A seção "Recursos" tem um índice com as seis funções e um bloco para cada uma; ao lançar ou mudar uma função, atualize o índice, o bloco e a faixa que corre no topo. As telas são ilustrações, não capturas: a maioria sai de `fonte-telas/telas.html` com `bash apps/site/fonte-telas/gerar.sh` (Chrome e `cwebp`), e essa pasta não vai para a Vercel (`.vercelignore`).

**Lista de espera:** o formulário (`js/lista.js`) chama a função `join_waitlist` do Supabase com a chave pública. A tabela `waitlist` não é legível pela API; veja os nomes e e-mails no painel. Precisa das migrations `20261217000000_waitlist.sql` e `20261218000000_waitlist_name.sql` na nuvem (`supabase db push`). Em `localhost`, o formulário usa o Supabase local.

**Páginas de texto:** `privacidade.html`, `termos.html` e `contato.html`. O topo e o rodapé são cópias dos da página inicial, também em `404.html`: ao mudar um, mude nos cinco arquivos. A política descreve o que o código faz; ao coletar um dado novo ou trocar de fornecedor, atualize o texto e a data.

Ainda falta:

- **Revisão jurídica:** a política e os termos estão no ar em https://www.appvesto.com.br e precisam ser revisados por um advogado.
- **Links no app:** `eas.json` já aponta para a política e os termos no site; eles aparecem no app a partir do próximo build de produção.
- **Lojas:** aparecem como "Em breve", sem link. No lançamento, trocar as listas `.em-breve` pelos selos oficiais com os links reais.
- **Perguntas frequentes:** as respostas de "O Vestory é gratuito?" e "O que acontece com a minha foto?" descrevem o que o app faz hoje e precisam de validação (a segunda, jurídica).
- **Compartilhamento:** `og:image` (1200×630), `og:url`, link canônico e o Smart App Banner do iOS, marcados com `TODO` no `<head>`.

## Testes

```bash
pnpm test        # unidade: domínio e pipeline de IA (sem rede)
pnpm e2e:api     # ponta a ponta da API; precisa do Supabase (com o Mailpit) e das funções no ar
pnpm e2e:mobile  # ponta a ponta do app; precisa também de `pnpm mobile` e do simulador aberto
```

`e2e:api` roda com o provedor que estiver configurado nas funções. Com o fake é determinístico; com o Claude ele valida a estrutura (categoria de cada peça, composição dos looks, peças só do usuário) e gasta tokens de verdade.

Os testes de remoção de fundo só rodam com o serviço de imagens no ar; sem ele, são pulados.

`e2e:mobile` percorre a jornada inteira (onboarding, conta, peças, lista de desejos, look, provador, organização, Style Gap, perfil, sair, entrar e excluir a conta). Foi escrito para os provedores fake e apaga os dados do Expo Go no simulador antes de começar.

## O que o app cobre

Das 36 telas do handoff, 35 estão no app. A 27 (Histórico) foi substituída pela 18 e não deve ser implementada; a 30 (gerando prévia) virou um estado dentro da 31.

| Telas | No app |
| --- | --- |
| 01, 02, 09 Boas-vindas, entrar, criar conta | E-mail e senha, Apple e Google; verificação de e-mail e recuperação de senha por código |
| 03 a 07 Onboarding | Objetivo, rotina, estilo atual, teste visual (18 imagens, até 6 extras) e preferências, guardados no aparelho até a conta existir |
| 08 DNA de estilo | Calculado no aparelho; reaberto pelo perfil, com "Refazer o teste" |
| 00a, 00b Abertura | Splash nativa e abertura animada da marca |
| 10 Início | Saudação com o primeiro nome, chip de clima, cartão "Sua história" (evolução, alinhamento e próximo passo), "Look de hoje" e "Seu diário" |
| 11 Sem conexão | Tela ao tentar cadastrar peça ou gerar look sem rede; faixa no guarda-roupa com dados em cache |
| 12, 13 Guarda-roupa | Grade, filtros de todas as categorias, aviso de pendências, progresso até oito peças |
| 14 Captura | Câmera e galeria do sistema, fotos de exemplo, cadastro manual |
| 15 Pendências | Estados `UPLOADING` → `QUEUED` → `PROCESSING` → `REVIEW_REQUIRED` / `FAILED`, por polling |
| 16 Revisão | Foto preparada (só a peça, fundo limpo) com a opção "Usar a original", todos os atributos editáveis, etiqueta "Inferido", confirmação obrigatória; também edita peça já confirmada |
| 17 Detalhe da peça | Disponibilidade, atributos, usos e favoritos, estilos, excluir, "Criar look com esta peça" |
| 18 Meus looks | Filtros Todos / Favoritos / Diário / Descartados combinados com as categorias; restaurar |
| 19 Criar look | Ocasião, modo, clima manual, período, "Gerar prévia em mim", peça obrigatória, observação |
| 20 Look | Alternativas, peças, explicação, dicas, categorias, favoritar, descartar, "Vou usar este" |
| 21, 22 Categorizar e descartar | Painéis inferiores; o motivo do descarte entra no prompt das próximas gerações |
| 23, 24 Look sem peças e limite | Situação por categoria e atalho para liberar a peça; 30 gerações por mês |
| 25 Style Gap | Anel de alinhamento, faixa, participação por estilo e cobertura por categoria |
| 26 Perfil | DNA, uso do beta, edição de objetivo, rotina e preferências, privacidade, excluir conta, sair |
| 28, 29, 31, 32 Provador | Foto com autorização, verificação, prévia, prévia automática, medidas e "Apagar foto e todas as prévias" |
| 33, 34 Referências de estilo | Até 12 imagens; a IA lê só as roupas e o app mostra o que elas têm em comum |
| Lista de desejos (fora do handoff) | Peça por foto, descrição ou link; parecer, combinações com o guarda-roupa, busca em lojas e "Comprei" |

Regras aplicadas no backend: RLS por usuário em todas as tabelas e no Storage; limites de 20 categorias e 12 referências (triggers); limites de peças e de uso de IA por plano, em `packages/domain/src/plans.ts`; composição do look; peça obrigatória em todas as alternativas. Tentativa sem resultado ou com erro não consome limite. "Excluir conta e fotos" apaga o Storage e o usuário, e as tabelas saem em cascata.

O motor de looks usa o perfil do usuário: estilos atual e desejado do DNA, cores evitadas, restrições, dress code (em ocasiões de trabalho), características das referências e motivos de descartes dos últimos 60 dias. No pedido, o usuário também pode escolher o tipo de look (`style`), que substitui o modo naquela geração, e escrever a ocasião com as próprias palavras (`occasion: "OTHER"` com `occasionText`).

## Decisões tomadas onde o handoff deixava em aberto

Todas estão marcadas no código como heurística e precisam de validação.

- **Imagens do teste visual:** as 54 imagens são ilustrações geradas por `apps/mobile/scripts/generate-quiz.mjs`, no lugar das fotos curadas e com direitos de uso que o handoff pede. Para trocar, substitua os arquivos em `apps/mobile/assets/quiz` mantendo os nomes.
- **DNA de estilo:** teste visual 70%, estilo declarado 20% e objetivo 10%, como no handoff. O estilo declarado entra só na afinidade atual e o objetivo só na desejada. O mapeamento objetivo → estilos e o critério de "inconclusivo" são meus (`packages/domain/src/onboarding.ts` e `dna.ts`).
- **Fórmula do Style Gap:** cada peça vale o seu melhor encaixe em um dos estilos desejados, em vez da soma ponderada, que nunca chega perto de 100 para quem deseja mais de um estilo (`packages/domain/src/style-gap.ts`).
- **Cobertura "Boa":** 4 partes de cima, 3 de baixo, 3 calçados e 2 casacos disponíveis.
- **Referências de estilo:** não alteram o DNA gravado nem a tela de Evolução. Na geração de looks entram com peso próprio: separadas em "estilo que quer ter" e "estilo que já usa" (cada modo de look segue um grupo), com as características mais repetidas, os estilos que reforçam e o que o usuário marcou que gosta nelas. Também puxam a direção de estilo do pedido, 10% por referência até 40%.
- **Limites:** 20 prévias por mês, 20 categorias, 12 referências, 30 peças na lista de desejos e 15 buscas em lojas por mês.
- **Lista de desejos:** a regra de "combina" (`pairsWith`: ocasião e clima em comum, no máximo uma peça estampada, no máximo uma cor fora dos neutros) e a nota geral (metade estilo, metade versatilidade, com ajustes por repetição, lacuna e cor evitada) estão em `packages/domain/src/wishlist.ts`.
- **Faixa de formalidade por ocasião:** em `packages/domain/src/taxonomy.ts`. O tipo de look alarga a faixa em um nível (`STYLE_FORMALITY_SLACK`): para baixo nos casuais, para cima nos sociais. Ocasião escrita pelo usuário não filtra por formalidade; quem julga é o Claude.
- **Faixas de temperatura:** abaixo de 16 °C é frio, de 26 °C em diante é quente e o intervalo é ameno (`climateFromTemperature`).
- **Próximo passo do Início:** sugere a peça disponível mais alinhada ao estilo desejado que ainda não entrou em nenhum look usado; nunca sugere compra (`nextStep` em `packages/domain/src/style-gap.ts`).

## O que ficou de fora ou diferente do handoff

- **Stack de backend:** Supabase (Postgres, Auth, Storage, Edge Functions) no lugar de NestJS, Prisma, BullMQ e R2. Classificação, análise de referência e prévia rodam dentro da requisição, sem fila.
- **Exclusão de conta com Apple:** a função revoga o token do "Entrar com a Apple" só se os secrets `APPLE_*` existirem (veja [lojas/README.md](lojas/README.md)). Sem eles a conta é excluída, mas o token não é revogado.
- **Style Gap e DNA no backend:** são calculados no aparelho com o código de `packages/domain`, não recalculados no servidor.
- **Pontuação do motor:** o backend filtra candidatas, mas não calcula a pontuação ponderada (ocasião 25%, cores 20%...).
- **Compartilhar look, analytics (Firebase), notificações, exportação de dados e renomear ou excluir categoria:** não implementados.
- **Tela 14:** usa a câmera do sistema em vez do visor próprio com moldura.
- **Provador:** acessórios não entram na prévia; prévia parada há mais de 3 minutos é tratada como falha no app.

# vesto
