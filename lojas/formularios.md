# Respostas dos formulários

Baseadas no que o código faz em dezembro de 2026. Ao coletar um dado novo ou trocar de fornecedor, revise aqui, na política de privacidade e nos painéis. Os nomes dos campos podem mudar um pouco nos painéis.

## App Store Connect

| Campo | Resposta |
| --- | --- |
| Categoria principal | Estilo de vida |
| Preço | Grátis, sem compras no app |
| Disponibilidade | Só Brasil (o app e os textos estão só em português) |
| Idioma principal | Português (Brasil) |
| URL de suporte | https://www.appvesto.com.br/contato |
| URL de marketing | https://www.appvesto.com.br |
| URL da política | https://www.appvesto.com.br/privacidade |
| Direitos autorais | 2026 Decoder File Desenvolvimento de Software LTDA |
| Criptografia | Já declarada no build (`ITSAppUsesNonExemptEncryption: false`) |
| Conteúdo de terceiros | Sim: resultados de lojas na internet, mostrados com link para a página de origem |
| Classificação etária | Responder "não/nenhum" para violência, sexo, drogas, apostas, terror e conteúdo médico, e depois elevar para **18+**, como dizem os termos |
| Liberação | Manual, para o lançamento sair junto com o site e a lista de espera |

### Privacidade do app

Rastreamento: **não**. Em todos os itens: vinculado à identidade, finalidade "Funcionalidade do app".

| Tipo de dado | O que é |
| --- | --- |
| Nome | Primeiro nome |
| Endereço de e-mail | Conta |
| ID do usuário | Identificador da conta |
| Fotos ou vídeos | Peças, referências, desejos e foto do provador |
| Outro conteúdo do usuário | Textos de ocasião, descrições, categorias, diário, denúncias |
| Interação com o produto | Contagem de gerações, prévias e buscas, para os limites mensais |
| Outros tipos de dados | Altura, peso e tamanhos (opcionais) e respostas de estilo |

**Localização:** não declarar. Ela sai do aparelho arredondada, só para responder à consulta de temperatura, e não é guardada nem ligada à conta.

### Notas para o revisor

Preencha usuário e senha da conta de demonstração no campo próprio, nunca neste arquivo.

```
O Vestory organiza o guarda-roupa do usuário e sugere looks com as roupas que ele já tem.

Como testar com a conta de demonstração:
1. Em "Já tenho conta", entre com o e-mail e a senha informados.
2. Aba Looks > Criar look: escolha uma ocasião e toque em "Gerar looks" (leva alguns segundos).
3. No look, toque em "Em você" para ver a prévia.
4. Guarda-roupa > Lista de desejos: avaliação de uma peça antes da compra.

Permissão de IA (5.1.2(i)): antes do primeiro envio, o app informa que os dados vão para Anthropic e Google e pede autorização. A permissão pode ser retirada em Perfil > Privacidade e meus dados. A foto de corpo inteiro tem uma autorização separada.

Exclusão de conta (5.1.1(v)): Perfil > Excluir conta e fotos. É imediata.

Denúncia de conteúdo gerado: link "Denunciar" em looks, prévias e pareceres.

Localização: opcional, só para a temperatura do dia.
```

## Google Play Console

| Campo | Resposta |
| --- | --- |
| Tipo e categoria | App, Estilo de vida |
| Preço | Grátis (depois de publicado como grátis, não pode virar pago) |
| País | Brasil |
| Anúncios | Não |
| Acesso ao app | Restrito por login: informar a conta de demonstração |
| Público-alvo | 18 anos ou mais |
| App de notícias, governo, finanças ou saúde | Não |
| ID de publicidade | Não usa |
| Conteúdo gerado por IA | Sim. Denúncia dentro do app em looks, prévias e pareceres |
| Contato | E-mail de suporte e https://www.appvesto.com.br |
| Classificação (IARC) | Outros apps; sem violência, sexo, drogas ou apostas; usuários não interagem entre si; não compartilha localização com outros usuários |

### Segurança dos dados

- Coleta dados: **sim**. Criptografados em trânsito: **sim**. Permite pedir a exclusão: **sim**.
- URL de exclusão da conta: https://www.appvesto.com.br/contato#excluir-conta
- Compartilhamento: **não**. Anthropic, Google e Supabase processam os dados em nome do Vestory, o que o formulário não considera compartilhamento. A Open-Meteo recebe só a posição aproximada, com a permissão do usuário.

| Dado | Obrigatório | Finalidade |
| --- | --- | --- |
| Nome, e-mail e ID do usuário | Sim | Gerenciamento da conta |
| Fotos | Opcional | Funcionalidade do app |
| Localização aproximada | Opcional, processada de forma temporária | Funcionalidade do app |
| Outros conteúdos gerados pelo usuário | Opcional | Funcionalidade do app |
| Interações com o app | Sim | Funcionalidade do app (limites mensais) |
| Outras informações pessoais (altura, peso, tamanhos, estilo) | Opcional | Funcionalidade do app, personalização |

Pontos que são interpretação e valem confirmação com quem fizer a revisão jurídica: altura e peso como "outras informações", localização fora da declaração da Apple e fornecedores como processadores.
