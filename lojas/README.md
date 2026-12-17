# Envio para as lojas

- [textos.md](textos.md): nome, descrições e palavras-chave. `node lojas/conferir.mjs` confere os tamanhos.
- [formularios.md](formularios.md): privacidade, classificação, notas para o revisor.
- `imagens/apple` e `imagens/google`: prontas para subir. O ícone da App Store já vai no build.
- Capturas da Apple: `imagens/apple/iphone-6.3` (1206x2622) para "iPhone with Dynamic Island (medium display)"; as da raiz de `imagens/apple` (1320x2868) para a tela grande, de 6,9".
- `imagens/apple/criativos`: cabeçalho da página (3840x1646) e imagem dos resultados de busca (3840x2560), para "Header and Search Results" no App Store Connect. Aparecem no iOS 27 e iPadOS 27 ou mais novos. Não podem ter preço, endereço de site nem transparência, e o principal fica na área segura anotada em `arte/apple-*.html`.

## Antes do build

1. Banco e funções na nuvem (o banco primeiro):
   ```bash
   supabase db push
   supabase functions deploy tryon-photo delete-account
   ```
2. **E-mail de verdade no Supabase** (Authentication > Emails > SMTP Settings). O servidor de e-mail padrão é só para testes: entrega apenas a endereços da equipe do projeto e poucas mensagens por hora. Sem SMTP próprio, quem se cadastra com e-mail não recebe o código.
3. **Plano do Supabase:** o gratuito pausa o projeto depois de cerca de uma semana sem uso. Se pausar durante a revisão, o app é recusado.
4. **Revogação do login da Apple** ao excluir a conta. Crie uma chave em Apple Developer > Keys, com "Sign in with Apple", e grave os secrets. Sem eles a exclusão funciona, mas não revoga:
   ```bash
   supabase secrets set APPLE_TEAM_ID=... APPLE_KEY_ID=... APPLE_CLIENT_ID=app.vesto.poc \
     APPLE_PRIVATE_KEY="$(cat caminho/AuthKey_XXXX.p8)"
   ```
5. **Conta de demonstração** com conteúdo (só preenche conta vazia):
   ```bash
   DEMO_URL=https://ntwduvbpbklsgakgwokq.supabase.co DEMO_KEY=<chave pública> \
   DEMO_EMAIL=... DEMO_PASSWORD=... \
     node --experimental-transform-types e2e/demo/preencher.mjs
   ```

## App Store

1. `cd apps/mobile && npx eas-cli@latest build --platform ios --profile production`
2. `npx eas-cli@latest submit --platform ios --latest`
3. Em App Information > Primary Language, confira se está "Portuguese (Brazil)". O app declara pt-BR no `app.json`, mas o idioma da ficha é definido só no painel.
4. No App Store Connect, preencha a versão 1.0.0 com os textos, as imagens e os formulários, escolha o build e envie para revisão.

## Google Play

O identificador do app é `br.com.appvesto`. **Depois do primeiro envio ele não pode mais mudar**, e aparece no endereço da loja.

1. Crie o app no Play Console (conta de desenvolvedor em nome da empresa).
2. `cd apps/mobile && npx eas-cli@latest build --platform android --profile production`. Na primeira vez, rode sem `--non-interactive`, para o EAS criar a chave de assinatura.
3. Envie o `.aab` ao teste interno: pelo painel, ou com `npx eas-cli@latest submit --platform android --latest`, que pede uma chave de conta de serviço do Google.
4. Preencha a ficha da loja e os formulários de "Conteúdo do app".
5. Conta pessoal criada depois de 13/11/2023: antes da produção é preciso um teste fechado com 12 pessoas por 14 dias seguidos. A regra é para contas pessoais; confirme no painel se a sua conta está como organização.

## Refazer as imagens

Com o app local no ar e uma conta preenchida pelo script de demonstração:

```bash
maestro test -e EMAIL=... -e SENHA=... e2e/maestro/telas-lojas.yaml   # capturas
node lojas/arte/gerar.mjs                                            # molduras e títulos
```
Entre um comando e outro, copie as capturas de `~/.maestro/tests/<data>/telas-lojas/takeScreenshot` para `lojas/capturas/ios` e `lojas/capturas/android`. No Android, rode antes `adb shell pm clear host.exp.exponent`.

Os cartões sobre as fotos são recortes das capturas, com as posições em `arte/gerar.mjs`: se uma tela do app mudar, confira os recortes. Em `1-vista-melhor` e no banner, os cartões das peças são montados com as mesmas fotos da conta de demonstração.

As fotos são do Unsplash, com licença de uso comercial: [roupas](../e2e/demo/fotos/CREDITOS.md) e [fundos](arte/fotos/CREDITOS.md).

## Depois da aprovação

- Trocar "Em breve" no site pelos selos com os links das lojas e avisar a lista de espera.
- Ler as denúncias em `content_reports`, no painel do Supabase.
