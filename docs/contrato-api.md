# Merchly v2: contrato da API

Contrato entre o frontend (`frontend/`, React) e o backend (`backend/`, NestJS + Prisma + PostgreSQL). Escrito a partir do que as telas precisam; as regras citadas (RN-xx) estão em [`requisitos-v2.md`](requisitos-v2.md).

O frontend já consome exatamente este contrato com mocks (MSW) em `frontend/src/mocks/`. Quando um endpoint real existir, o mock dele é apagado. O backend pode contestar qualquer ponto: a mudança combinada é registrada na seção "Mudanças combinadas" no fim deste arquivo.

## 1. Convenções

- **Base:** `/api`. JSON em UTF-8. Nomes de campos em inglês, `camelCase`.
- **Dinheiro:** sempre centavos inteiros, em campos terminados em `Cents` (RN-18).
- **Datas de negócio** (vencimento, data do pagamento, promessa, período do lote): `YYYY-MM-DD`, no fuso `America/Sao_Paulo`. **Instantes** (criado em, entregue em): ISO 8601 com fuso (`2027-03-02T19:41:00-03:00`).
- **IDs:** UUID em texto.
- **Totais calculados:** o backend sempre devolve os totais do pedido já calculados (RN-17). O frontend nunca recalcula para gravar.
- **Listas:** sem paginação. A campanha tem poucas centenas de pedidos; se passar de 1000, combinamos paginação. A exceção é a fila do link (seção 11), que recebe envios de fora.
- **Texto:** nenhum campo aceita o caractere NUL (`\u0000`): `400 VALIDATION_ERROR` com o campo e "Tem um caractere inválido. Apague e digite de novo.".
- **Telefone:** o backend guarda DDD e número, só dígitos. Aceita `+55` (ou `55` seguido de 10 ou 11 dígitos) e tira o código do país. Campo em branco é "sem telefone"; texto sem nenhum dígito é `400`.
- **Nome acima do limite:** mensagem própria, "Use no máximo N caracteres.".

### Envio repetido e `Idempotency-Key`

Rotas que gravam algo novo aceitam o cabeçalho opcional `Idempotency-Key`: um UUID que o frontend gera **a cada intenção de envio** (abrir o formulário, ou tentar de novo depois de mudar os dados, gera outro).

- **Com chave:** a mesma chave, do mesmo usuário, na mesma operação e com o mesmo conteúdo (corpo e alvo da rota, como o pedido do pagamento), devolve o resultado da primeira por 24 horas, sem gravar de novo. Chave diferente é sempre um envio novo, mesmo com o corpo igual (dois pagamentos iguais e legítimos).
- **Mesma chave com outro conteúdo** (outro valor, outro pedido, outra pessoa na confirmação): `422 IDEMPOTENCY_KEY_REUSED`, "Este envio já foi feito com outros dados. Recarregue a página e tente de novo.", e nada é gravado. O frontend deve gerar chave nova quando os dados mudam.
- **Sem chave:** vale a regra antiga: mesmo corpo da mesma operação em até 10 segundos devolve o resultado da primeira.
- Chave que não é UUID: `400 VALIDATION_ERROR` com `fields["Idempotency-Key"]`.
- Rotas: `POST /api/people`, `POST /api/orders`, `POST /api/orders/:id/items`, `POST /api/orders/:id/payments`, `POST /api/orders/:id/deliveries`, `POST /api/batches/:id/remittances`, `POST /api/order-requests/:id/confirm` e `POST /api/public/campaigns/:slug/orders`.
- Na confirmação da fila, sem chave, a segunda confirmação responde `409 ALREADY_DECIDED` (não há fingerprint). No envio público, a chave vale por campanha, e o envio repetido conta nos limites como qualquer envio.
- O CORS libera o cabeçalho para a origem do frontend.
- **Busca de texto:** sem acento, sem diferença de maiúsculas (`unaccent` + `lower`, e `pg_trgm` para nome parecido).

### Erros

Todo erro devolve o mesmo envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Confira os campos destacados.",
    "fields": { "phone": "Telefone precisa ter DDD e 10 ou 11 dígitos." }
  }
}
```

- `code`: estável, em inglês, maiúsculas. O frontend decide o comportamento por ele.
- `message`: em português, pronta para mostrar ao usuário.
- `fields`: só em `VALIDATION_ERROR`, um texto por campo.
- `details`: dados extras de alguns erros (ex.: duplicados encontrados).

| Status | Quando | `code` |
|---|---|---|
| 400 | Payload inválido | `VALIDATION_ERROR` |
| 401 | Sem token, token expirado ou credencial errada | `UNAUTHENTICATED`, `INVALID_CREDENTIALS`, `SESSION_EXPIRED` |
| 403 | Papel sem permissão (matriz da seção 3 dos requisitos) | `FORBIDDEN` |
| 404 | Recurso não existe | `NOT_FOUND`, `NO_ACTIVE_CAMPAIGN` |
| 409 | Conflito com o estado atual | ver cada endpoint |
| 422 | Regra de negócio recusou | ver cada endpoint |
| 422 | `Idempotency-Key` repetida com outro conteúdo (seção 1) | `IDEMPOTENCY_KEY_REUSED` |
| 429 | Muitas tentativas | `TOO_MANY_ATTEMPTS`, `TOO_MANY_PENDING` |

## 2. Autenticação

Access token curto em memória e refresh token em cookie `HttpOnly` (RN-30):

1. `POST /api/auth/login` devolve o **access token** no corpo (JWT, 15 min) e grava o **refresh token** em cookie.
2. O frontend guarda o access token **só em memória** e envia `Authorization: Bearer <token>` em toda chamada.
3. Recebeu 401 com `UNAUTHENTICATED` ou `SESSION_EXPIRED`? O frontend chama `POST /api/auth/refresh` uma vez (as chamadas simultâneas esperam a mesma renovação) e repete a original. Se o refresh falhar, volta para o login.
4. Ao abrir o app, o frontend tenta `POST /api/auth/refresh` para restaurar a sessão (só se o navegador já entrou antes; marcador sem dados em `localStorage`).

Cookie do refresh: `HttpOnly; Secure; SameSite=Strict; Path=/api/auth; Max-Age=2592000` (30 dias). O refresh token é opaco, guardado com hash no banco, **trocado a cada uso** (rotação) e revogado no logout. Reuso de um refresh já trocado revoga a família inteira.

O frontend envia `credentials: 'include'` e o cabeçalho `X-Requested-With: merchly` em toda chamada. O backend recusa `refresh` e `logout` sem esse cabeçalho (defesa extra contra CSRF além do SameSite). CORS só para a origem do frontend, com credenciais.

Limite de tentativas no login, contado no PostgreSQL (sobrevive a reinício): 5 por minuto por IP + e-mail e 20 por minuto por IP. Só tentativas que falham contam: um login certo devolve a tentativa. Acima de um deles, `429 TOO_MANY_ATTEMPTS`.

Senhas erradas para um e-mail, de qualquer IP, também são contadas (janela de 15 minutos), mas esse contador **nunca recusa**: recusar deixaria qualquer pessoa trancar o dono da conta. Passadas 10 falhas, toda tentativa naquele e-mail espera antes de a senha ser conferida, certa ou errada (0,5 s por falha a mais, até 5 s), e a resposta continua a mesma. IPv6 conta por bloco /64. O IP é o do cliente real, repassado pelo proxy (ver [`deploy.md`](deploy.md)).

Refresh recusado: o cookie só é apagado (`Set-Cookie` vazio) quando o token está morto: revogado, reusado depois da tolerância, desconhecido ou vencido. Quando duas abas renovam juntas, a que perde recebe `401 SESSION_EXPIRED` **sem** `Set-Cookie`, porque o cookie do navegador já tem o token novo da outra aba; o frontend pode tentar de novo. Refresh tokens vencidos, trocados ou revogados há mais de 30 dias são apagados a cada login.

### Tipo `User`

```json
{ "id": "6f1c…", "name": "Marta Ribeiro", "email": "secretaria@exemplo.org", "role": "secretary" }
```

`role`: `admin` · `secretary` · `treasurer` · `coordinator` · `viewer`.

### `POST /api/auth/login`

Público.

Request:

```json
{ "email": "secretaria@exemplo.org", "password": "••••••••" }
```

Response `200` (+ `Set-Cookie` do refresh):

```json
{ "accessToken": "eyJ…", "expiresIn": 900, "user": { "id": "6f1c…", "name": "Marta Ribeiro", "email": "secretaria@exemplo.org", "role": "secretary" } }
```

Erros: `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS` ("E-mail ou senha não conferem."; a mesma mensagem para e-mail inexistente e senha errada), `429 TOO_MANY_ATTEMPTS`.

### `POST /api/auth/refresh`

Cookie de refresh + `X-Requested-With`. Response `200`: igual ao login (novo cookie). Erros: `401 SESSION_EXPIRED`.

### `POST /api/auth/logout`

Cookie de refresh + `X-Requested-With`. Revoga o refresh e limpa o cookie. Response `204`. Sempre `204`, mesmo sem sessão.

### `GET /api/me`

Autenticado. Response `200`: `User`.

## 3. Campanha

### Tipo `Campaign`

```json
{
  "id": "c0a1…",
  "name": "Camisetas 2027",
  "year": 2027,
  "branding": {
    "organizationName": "Juventude Exemplo",
    "congregation": "Congregação Central",
    "logoUrl": "/api/files/logos/0b6e2f4c-1d7a-4c11-9a51-6f0f3c2b8e10.webp",
    "pdfTitle": "Pedido e pagamento de camisetas"
  },
  "pix": { "keyType": "email", "key": "pix@exemplo.org", "holder": "Tesouraria Exemplo", "bank": null },
  "chargeMessageTemplate": "Olá, {nome}! Tudo bem?\n\nPassando para lembrar do seu pedido ({evento}): falta {valor}.\n\nPix: {chave} ({titular}).\n\nQualquer dúvida, é só me chamar. Obrigado!",
  "selfOrder": { "enabled": true, "slug": "juventude-exemplo", "whatsAppPhone": "00990001234" },
  "confirmationMessageTemplate": "Olá, {nome}! Seu pedido {codigo} ({evento}) está confirmado.\n\nTotal: {valor}.\n\nPix: {chave} ({titular}).\n\nDepois de pagar, mande o comprovante aqui. Obrigado!",
  "garmentTypes": [
    { "id": "t-normal", "name": "Normal", "allowsKids": true, "active": true },
    { "id": "t-oversize", "name": "Oversize", "allowsKids": true, "active": true },
    { "id": "t-vestido", "name": "Vestido", "allowsKids": false, "active": true }
  ],
  "colors": [
    { "id": "c-areia", "name": "Areia", "hex": "#C8B48E", "active": true },
    { "id": "c-oceano", "name": "Oceano", "hex": "#3F7FB5", "active": true }
  ],
  "adultSizes": ["PP", "P", "M", "G", "GG", "EG", "EXG", "G2", "G3"],
  "kidsSizes": ["1", "2", "4", "6", "8", "10", "12", "14", "16"],
  "batches": [
    {
      "id": "b-1",
      "number": 1,
      "startsOn": "2027-04-01",
      "endsOn": "2027-04-30",
      "prices": [
        { "garmentTypeId": "t-normal", "amountCents": 4500 },
        { "garmentTypeId": "t-oversize", "amountCents": 5000 },
        { "garmentTypeId": "t-vestido", "amountCents": 7500 }
      ],
      "installments": [
        { "number": 1, "dueOn": "2027-05-10", "amountCents": 200000 },
        { "number": 2, "dueOn": "2027-06-10", "amountCents": null }
      ]
    }
  ],
  "currentBatchId": "b-1"
}
```

- `name`: nome do evento. Aparece no menu, no Resumo, no PDF, na planilha e na mensagem de cobrança (`{evento}`).
- `branding`: a marca do grupo (RN-34). Nada de marca fica no código do app; sem campanha carregada (tela de login), o app mostra só a identidade genérica Merchly.
  - `organizationName`: nome do grupo, 1 a 60 caracteres. Vai no menu, no Resumo e no PDF.
  - `congregation`: pode ser `""`. Quando preenchida, vai no PDF.
  - `logoUrl`: `null` sem logo. Só muda pelos endpoints de logo abaixo; o `PUT` da campanha ignora o campo.
  - `pdfTitle`: 1 a 80 caracteres, título do PDF do pedido ao fornecedor.
- `pix`: `null` quando a campanha não tem chave (RN-20). Formatos na tabela abaixo; `key` sempre volta normalizada. `holder`: 1 a 80 caracteres. `bank`: até 60 caracteres ou `null`.
- `chargeMessageTemplate`: texto da mensagem de cobrança do WhatsApp, 1 a 1000 caracteres, com variáveis (RN-20).
- `selfOrder`: página pública de pedido (RN-36).
  - `enabled`: liga e desliga a página. Ligar exige `whatsAppPhone`.
  - `slug`: endereço da página, `/p/<slug>`. De 3 a 40 caracteres: letras minúsculas sem acento, números e hífen, sem hífen no começo nem no fim. Único entre todas as campanhas. Trocar o slug derruba o link antigo na hora.
  - `whatsAppPhone`: só dígitos, com DDD (10 ou 11), ou `null`. Recebe a mensagem "Enviar meu pedido no WhatsApp".
- `confirmationMessageTemplate`: mensagem enviada a quem pediu pelo link, depois de confirmar (RN-43). 1 a 1000 caracteres, precisa ter `{valor}`. Variáveis da cobrança mais `{codigo}`; `{valor}` aqui é o total do pedido.
- `currentBatchId`: lote cujo período contém hoje, ou `null` (RN-03).
- `installments[].amountCents`: valor fixo da parcela ao fornecedor, em centavos (> 0), ou `null`/ausente. Sem valor, a parcela divide igualmente o que sobra do total vendido no lote depois das fixas (RN-29). `number` é renumerado pela ordem do array (1, 2, 3…).
- A ordem dos arrays é a ordem de exibição.

#### Chave Pix

O backend valida e normaliza; o frontend repete as mesmas regras só para avisar enquanto a pessoa digita (`frontend/src/lib/pix.ts`).

| `keyType` | Aceita na entrada | `key` gravada | Validação |
|---|---|---|---|
| `cpf` | com ou sem pontuação | 11 dígitos | dígitos verificadores; recusa todos iguais |
| `cnpj` | com ou sem pontuação | 14 dígitos | dígitos verificadores; recusa todos iguais |
| `email` | qualquer caixa | minúsculas | formato de e-mail, até 77 caracteres |
| `phone` | `(00) 90000-0000`, com ou sem `+55` | `+55` + DDD + número | 10 ou 11 dígitos depois do `+55` |
| `random` | qualquer caixa | UUID em minúsculas | formato `8-4-4-4-12` hexadecimal |

#### Mensagem de cobrança

Variáveis aceitas em `chargeMessageTemplate`: `{nome}` (primeiro nome da pessoa), `{valor}` (quanto falta, `R$ 45,00`), `{evento}` (`name`), `{chave}` (`pix.key`), `{titular}` (`pix.holder`). A mensagem é montada no navegador (`frontend/src/lib/chargeMessage.ts`) e o app só abre o WhatsApp com o texto pronto.

- Parágrafos são separados por linha em branco. Com `pix: null`, todo parágrafo que tem `{chave}` ou `{titular}` sai da mensagem.
- O template precisa ter `{valor}`. Outra palavra entre chaves fica como está.

### `GET /api/campaigns/current`

Todos os papéis. Response `200`: `Campaign`. Erros: `404 NO_ACTIVE_CAMPAIGN`.

### `PUT /api/campaigns/current`

Só admin. Substitui a configuração inteira (a tela edita tudo e salva de uma vez). Itens que somem do array são removidos.

Itens novos (tipo, cor, lote) vêm com um `id` temporário que começa com `new-` (ex.: `new-t-3f9a1c`), porque os preços do lote já apontam para o tipo novo pelo `garmentTypeId`. O backend gera o id definitivo e troca toda referência ao temporário na mesma transação.

Request: `Campaign` sem `currentBatchId` e sem `branding.logoUrl` (o `id` da raiz é ignorado).

Response `200`: `Campaign` atualizada.

Erros:
- `409 SLUG_IN_USE`: outra campanha já usa esse `selfOrder.slug`.
- `400 VALIDATION_ERROR`: `selfOrder.slug` fora do formato, `selfOrder.enabled` sem `whatsAppPhone`, `confirmationMessageTemplate` sem `{valor}`; nome vazio, ano fora de 2020–2100, preço ≤ 0, lote sem preço para algum tipo ativo, 0 ou mais de 6 parcelas, `endsOn` antes de `startsOn`, cor sem `hex` válido, `branding.organizationName` ou `branding.pdfTitle` vazio, chave Pix fora do formato do tipo, Pix sem titular, mensagem sem `{valor}` ou com mais de 1000 caracteres. Em `fields`, campos aninhados usam ponto: `"pix.key": "CPF inválido. Confira os 11 números."`.
- `409 IN_USE`: tentou remover tipo, cor, tamanho ou lote que já tem peça. `details.items` lista o que está em uso. A tela sugere desativar (`active: false`).
- `422 BATCH_OVERLAP`: períodos de lotes se sobrepõem.

### `PUT /api/campaigns/current/logo`

Só admin. Troca o logo da campanha. `multipart/form-data` com um único campo `file`.

- Aceita PNG, JPEG e WebP de até 1 MB. **SVG não é aceito** (pode carregar script).
- O backend confere o tipo pelos bytes do arquivo (assinatura), não pela extensão nem pelo `Content-Type` enviado.
- O backend decodifica e **regrava a imagem** (WebP, lado maior até 512 px), o que descarta metadados (EXIF, localização) e qualquer conteúdo escondido no arquivo original.
- O arquivo novo ganha um nome aleatório (UUID); o anterior é apagado. Nome original do arquivo não é guardado.

Response `200`: `Campaign` com `branding.logoUrl` novo.

Erros: `400 VALIDATION_ERROR` (`fields.file`: sem arquivo, tipo não aceito, imagem que não abre), `413 FILE_TOO_LARGE`.

```json
{ "error": { "code": "FILE_TOO_LARGE", "message": "A imagem pode ter até 1 MB." } }
```

### `DELETE /api/campaigns/current/logo`

Só admin. Remove o logo. Response `200`: `Campaign` com `branding.logoUrl: null`. Sempre `200`, mesmo sem logo.

### `GET /api/files/logos/:fileName`

Público, porque `<img>` e o PDF não mandam o token. O nome é um UUID que só aparece para quem já está logado, e o logo não é dado sensível.

- `Content-Type: image/webp`, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=31536000, immutable` (o nome muda a cada troca).
- Só serve nomes no formato `<uuid>.webp`; qualquer outro caminho é `404`.

## 4. Pessoas

### Tipo `Person`

```json
{ "id": "p-7", "name": "Ana Beatriz Lima", "phone": "11999001234", "orders": [ { "id": "o-12", "batchId": "b-1" } ] }
```

- `phone`: só dígitos, ou `null` (RN-04).
- `orders`: pedidos da pessoa na campanha ativa. A tela usa para avisar "já tem pedido neste lote" (RN-08).

### `GET /api/people?search=ana`

Todos os papéis. Busca por nome (sem acento, parcial e tolerante a erro de digitação) e por telefone (dígitos). Devolve no máximo 20, os mais parecidos primeiro. `search` com menos de 2 caracteres devolve `[]`.

Response `200`: `Person[]`.

### `POST /api/people`

Admin, secretária.

Request:

```json
{ "name": "Ana Beatriz Lima", "phone": "(11) 99900-1234", "confirmDuplicate": false }
```

- O backend remove espaços repetidos do nome e normaliza o telefone para dígitos.
- Com `confirmDuplicate: false` (padrão), verifica duplicados (RN-05).

Response `201`: `Person`.

Erros:
- `400 VALIDATION_ERROR`: nome com menos de 3 letras, telefone que não tem 10 ou 11 dígitos.
- `409 POSSIBLE_DUPLICATE`: há pessoa parecida. Reenviar com `confirmDuplicate: true` cria assim mesmo.

```json
{
  "error": {
    "code": "POSSIBLE_DUPLICATE",
    "message": "Já existe alguém parecido. Confira antes de cadastrar.",
    "details": {
      "matches": [
        { "id": "p-7", "name": "Ana Beatriz Lima", "phone": "11999001234", "reason": "same_phone", "orders": [] }
      ]
    }
  }
}
```

`reason`: `same_phone` ou `similar_name`. Os `matches` têm o formato de `Person` + `reason`.

### `PATCH /api/people/:id`

Admin, secretária. Request: `{ "name"?: string, "phone"?: string | null }`. Response `200`: `Person`. Erros: `400`, `404`, `409 PHONE_IN_USE` (outro cadastro já tem esse telefone; `details.match`).

## 5. Pedidos

### Tipos

`Item`:

```json
{
  "id": "i-31",
  "garmentTypeId": "t-normal",
  "colorId": "c-areia",
  "size": "M",
  "kids": false,
  "amountCents": 4500,
  "forWhom": "Lucas",
  "status": "active",
  "delivery": {
    "pickedUpBy": "Ana Beatriz Lima",
    "deliveredAt": "2027-06-20T19:41:00-03:00",
    "deliveredBy": { "id": "u-4", "name": "Paulo Mendes" }
  },
  "cancellation": null,
  "transfer": null
}
```

- `status`: `active` · `cancelled` · `transferred` (RN-11).
- `delivery`: `null` enquanto não entregue.
- `cancellation`: `{ "at": instante, "by": { "id", "name" }, "reason": string | null }` ou `null`.
- `transfer`: `{ "at", "by": { "id", "name" }, "toPerson": { "id", "name" }, "toOrderId" }` ou `null` (só na peça de origem).

`Totals` (RN-17):

```json
{ "totalCents": 14500, "paidCents": 5000, "dueCents": 9500, "creditCents": 0, "status": "partial" }
```

`status`: `unpaid` · `partial` · `paid`.

`PaymentPromise`: `{ "dueOn": "2027-05-20", "note": "Paga quando receber", "overdue": false, "createdBy": { "id", "name" } }`. `overdue` é calculado (data passou e o pedido não está pago).

`Payment`:

```json
{
  "id": "pg-9",
  "amountCents": 5000,
  "paidOn": "2027-04-12",
  "method": "pix",
  "note": null,
  "receivedBy": { "id": "u-3", "name": "Jonas Freitas" },
  "createdAt": "2027-04-12T20:15:00-03:00",
  "voided": null
}
```

- `method`: `pix` · `cash` · `card` · `other`.
- `amountCents` negativo = devolução (RN-16).
- `voided`: `{ "at", "by": { "id", "name" }, "reason": string | null }` quando desfeito. Lançamentos desfeitos não entram nos totais.

`OrderSummary` (listas):

```json
{
  "id": "o-12",
  "person": { "id": "p-7", "name": "Ana Beatriz Lima", "phone": "11999001234" },
  "batch": { "id": "b-1", "number": 1 },
  "items": [ "Item…" ],
  "totals": "Totals…",
  "promise": "PaymentPromise ou null",
  "lastPaymentOn": "2027-04-12",
  "cancelled": false,
  "createdAt": "2027-04-03T10:02:00-03:00"
}
```

`cancelled` é `true` quando não sobrou nenhuma peça `active` (RN-14).

`OrderDetail` = `OrderSummary` + `{ "note": string | null, "payments": Payment[], "createdBy": { "id", "name" } }`.

### `GET /api/orders`

Todos os papéis. Filtros opcionais, combináveis:

| Query | Valores | Efeito |
|---|---|---|
| `batchId` | id do lote | Só pedidos do lote |
| `search` | texto | Nome da pessoa e `forWhom` das peças (RN-26) |
| `status` | `unpaid`, `partial`, `paid`, `owing` | `owing` = `unpaid` + `partial` |
| `hasPromise` | `true` | Só com promessa |
| `pendingDelivery` | `true` | Só com peça `active` ainda não entregue |
| `includeCancelled` | `true` | Inclui pedidos cancelados (padrão: não) |
| `sort` | `name` (padrão), `collection` | `collection` = RN-22: promessas vencidas primeiro, depois maior `dueCents`, depois nome |

Response `200`: `OrderSummary[]`.

### `GET /api/orders/:id`

Todos os papéis. Response `200`: `OrderDetail`. Erros: `404`.

### `POST /api/orders`

Admin, secretária. Cria o pedido ou, se a pessoa já tem pedido no lote, acrescenta as peças nele (RN-08).

Request:

```json
{
  "personId": "p-7",
  "batchId": "b-1",
  "note": null,
  "items": [
    { "garmentTypeId": "t-normal", "colorId": "c-areia", "size": "M", "kids": false, "forWhom": null },
    { "garmentTypeId": "t-normal", "colorId": "c-oceano", "size": "8", "kids": true, "forWhom": "Lucas" }
  ]
}
```

- `batchId` opcional: sem ele, usa o lote vigente. Só admin pode mandar um lote diferente do vigente (RN-03).
- O valor de cada peça vem do preço do tipo no lote (RN-09); o cliente não manda valor.
- De 1 a 30 peças por chamada.

Response `201` (pedido criado) ou `200` (peças acrescentadas a pedido existente): `OrderDetail`.

Erros:
- `400 VALIDATION_ERROR`: sem peças, tipo/cor inativo ou inexistente, tamanho fora da lista, `kids: true` em tipo que não aceita infantil, `forWhom` com mais de 60 caracteres.
- `404`: pessoa não existe.
- `422 NO_CURRENT_BATCH`: sem `batchId` e nenhum lote vigente.
- `403 FORBIDDEN`: não admin mandando lote diferente do vigente.

### `POST /api/orders/:id/items`

Admin, secretária. Request: `{ "items": [ … ] }` (mesmo formato acima). Response `200`: `OrderDetail`. Erros: os mesmos do `POST /api/orders`.

### `POST /api/items/:id/cancel`

Admin, secretária. Request: `{ "reason": "Desistiu" }` (`reason` opcional). Response `200`: `OrderDetail` do pedido da peça.

Erros: `404`, `409 ITEM_DELIVERED` (desfaça a entrega antes), `409 ITEM_NOT_ACTIVE`.

### `POST /api/items/:id/transfer`

Admin, secretária. Repassa a peça para outra pessoa no mesmo lote (RN-13).

Request: `{ "personId": "p-21" }`

Response `200`:

```json
{ "from": "OrderDetail da origem", "to": "OrderDetail do destino" }
```

Erros: `404`, `409 ITEM_DELIVERED`, `409 ITEM_NOT_ACTIVE`, `422 SAME_PERSON`.

### `PUT /api/orders/:id/promise`

Admin, secretária, tesoureiro. Cria ou troca a promessa (RN-21).

Request: `{ "dueOn": "2027-05-20", "note": "Paga quando receber" }`

Response `200`: `OrderDetail`. Erros: `400` (data antes de hoje, `note` com mais de 140 caracteres), `422 ORDER_ALREADY_PAID`.

### `DELETE /api/orders/:id/promise`

Admin, secretária, tesoureiro. Response `200`: `OrderDetail`.

## 6. Pagamentos

### `POST /api/orders/:id/payments`

Admin, secretária, tesoureiro. Lança um pagamento (RN-15).

Request:

```json
{ "amountCents": 9500, "paidOn": "2027-04-20", "method": "pix", "note": null }
```

- `amountCents` diferente de zero. Negativo = devolução, no máximo o que foi pago (RN-16).
- `paidOn` não pode ser no futuro.
- `receivedBy` é o usuário do token.

Response `201`: `OrderDetail` com os totais novos.

Erros: `400 VALIDATION_ERROR`, `404`, `422 REFUND_EXCEEDS_PAID`.

### `POST /api/payments/:id/void`

Admin, tesoureiro. Desfaz um lançamento errado (RN-15). Request: `{ "reason": "Lançado em dobro" }` (opcional). Response `200`: `OrderDetail`. Erros: `404`, `409 ALREADY_VOIDED`.

## 7. Entregas

### `POST /api/orders/:id/deliveries`

Admin, coordenador. Entrega várias peças de uma vez (RN-23, RN-24).

Request:

```json
{ "itemIds": ["i-31", "i-32"], "pickedUpBy": "Ana Beatriz Lima" }
```

Response `200`: `OrderDetail`.

Erros: `400` (lista vazia, `pickedUpBy` vazio ou com mais de 60 caracteres), `404`, `409 ITEM_NOT_ACTIVE`, `409 ALREADY_DELIVERED` (`details.itemIds`), `422 ITEM_FROM_OTHER_ORDER`.

### `DELETE /api/items/:id/delivery`

Admin, coordenador. Desfaz a entrega (RN-25). Response `200`: `OrderDetail`. Erros: `404`, `409 NOT_DELIVERED`.

## 8. Resumo

### `GET /api/summary?batchId=b-1`

Todos os papéis. Sem `batchId`, soma a campanha inteira.

Response `200`:

```json
{
  "batchId": "b-1",
  "people": { "paid": 31, "partial": 9, "unpaid": 6 },
  "money": { "soldCents": 489000, "paidCents": 342000, "dueCents": 147000, "creditCents": 0, "remittedCents": 244500 },
  "items": { "sold": 94, "delivered": 40 },
  "installments": [
    { "number": 1, "dueOn": "2027-05-10", "amountCents": 244500, "status": "remitted", "missingCents": 0 },
    { "number": 2, "dueOn": "2027-06-10", "amountCents": 244500, "status": "short", "missingCents": 244500 }
  ],
  "pendingRequests": { "orders": 3, "items": 5, "totalCents": 31000 },
  "remittances": [
    {
      "id": "r-1",
      "batchId": "b-1",
      "amountCents": 244500,
      "paidOn": "2027-05-08",
      "note": "Transferência para o fornecedor",
      "registeredBy": { "id": "u-3", "name": "Jonas Freitas" },
      "createdAt": "2027-05-08T10:00:00-03:00",
      "voided": null
    }
  ],
  "grid": {
    "rows": [
      { "garmentTypeId": "t-normal", "colorId": "c-areia", "kids": false, "counts": { "P": 3, "M": 8, "G": 5 }, "total": 16 }
    ],
    "total": 94
  }
}
```

- `people`: conta pessoas por situação do pedido; pedidos cancelados não entram (RN-28).
- `pendingRequests`: pedidos feitos pelo link ainda aguardando confirmação no recorte (RN-40): quantos pedidos, quantas peças e o total em centavos. **Não entram** em `people`, `money`, `items`, `installments` nem `grid`.
- `money.remittedCents`: soma dos repasses ao fornecedor não desfeitos, do lote (ou da campanha, sem `batchId`).
- `installments`: só quando `batchId` é enviado; `[]` sem lote. `amountCents` segue RN-29. `status` compara valores acumulados até aquela parcela: `remitted` quando `remittedCents` cobre; senão `ready` quando `paidCents` cobre (o dinheiro já entrou e falta repassar); senão `short`. `missingCents` é quanto ainda falta repassar daquela parcela (entre 0 e `amountCents`).
- `remittances`: repasses do lote (ou da campanha), mais recentes primeiro, inclusive os desfeitos (`voided`), para o histórico.
- `grid.rows`: só combinações com pelo menos uma peça `active`, na ordem tipo → cor → adulto antes de infantil. `counts` só traz tamanhos com quantidade > 0 (RN-27).

O PDF do pedido ao fornecedor e a planilha são gerados no navegador a partir deste resumo e de `GET /api/orders`. Não há endpoint de exportação.

## 9. Repasses ao fornecedor

O dinheiro que a igreja já mandou ao fornecedor pelas peças de um lote (RN-29, RN-35). Admin e tesoureiro.

### `POST /api/batches/:id/remittances`

Request:

```json
{ "amountCents": 244500, "paidOn": "2027-05-08", "note": "Transferência para o fornecedor" }
```

- `amountCents` > 0. `paidOn` não pode ser no futuro. `note` até 140 caracteres ou `null`.
- `registeredBy` é o usuário do token.
- Repassar mais do que o total do lote é permitido (o fornecedor pode ter cobrado frete); o Resumo só mostra as parcelas como repassadas.

Response `201`: o `Summary` do lote (mesmo formato de `GET /api/summary?batchId=…`), para a tela atualizar de uma vez.

Erros: `400 VALIDATION_ERROR` (`fields.amountCents`, `fields.paidOn`), `404` (lote não existe).

### `POST /api/remittances/:id/void`

**Só admin** (lançar continua admin e tesoureiro). Desfaz um repasse lançado errado. Request: `{ "reason": null }` (opcional). Response `200`: `Summary` do lote. Erros: `403 FORBIDDEN`, `404`, `409 ALREADY_VOIDED`.

## 10. Pedido pelo link (público)

Página `/p/:slug` do frontend, sem login (RN-36 a RN-39). As rotas abaixo são **públicas**: sem token, sem cookie. O frontend manda `X-Requested-With: merchly` também aqui, e o backend exige o cabeçalho no `POST`.

O que estas rotas **nunca** devolvem: pessoas, pedidos, pagamentos, totais da campanha, usuários, ids que não sejam do catálogo. Nada na resposta muda conforme o nome ou o telefone já existirem (RN-38).

### Tipo `PublicCampaign`

```json
{
  "slug": "juventude-exemplo",
  "name": "Camisetas 2027",
  "branding": { "organizationName": "Juventude Exemplo", "logoUrl": "/api/files/logos/0b6e2f4c-1d7a-4c11-9a51-6f0f3c2b8e10.webp" },
  "status": "open",
  "batch": {
    "id": "b-2",
    "number": 2,
    "endsOn": "2027-05-31",
    "prices": [
      { "garmentTypeId": "t-normal", "amountCents": 5500 },
      { "garmentTypeId": "t-oversize", "amountCents": 6000 },
      { "garmentTypeId": "t-vestido", "amountCents": 8500 }
    ]
  },
  "garmentTypes": [{ "id": "t-normal", "name": "Normal", "allowsKids": true, "active": true }],
  "colors": [{ "id": "c-areia", "name": "Areia", "hex": "#C8B48E", "active": true }],
  "adultSizes": ["PP", "P", "M", "G", "GG"],
  "kidsSizes": ["2", "4", "6", "8"],
  "maxItems": 20,
  "pix": { "keyType": "email", "key": "pix@exemplo.org", "holder": "Tesouraria Exemplo", "bank": null },
  "whatsAppPhone": "00990001234",
  "antiBot": null
}
```

- `status`: `open` (recebendo pedidos), `disabled` (`selfOrder.enabled` é `false`) ou `closed` (ligado, mas nenhum lote aberto hoje).
- Fora de `open`: `batch`, `pix` e `whatsAppPhone` vêm `null` e os arrays do catálogo vêm vazios. Só a marca e o nome aparecem, para a mensagem amigável.
- `garmentTypes` e `colors`: só os ativos.
- `maxItems`: limite de peças por pedido (padrão 20, `SELF_ORDER_MAX_ITEMS` no servidor).
- `antiBot`: `{ "provider": "turnstile", "siteKey": "…" }` quando o servidor tem as chaves do Cloudflare Turnstile no ambiente; `null` sem chave, e aí o frontend não carrega nenhum script de terceiro. A chave secreta fica só no servidor.

### `GET /api/public/campaigns/:slug`

Público. Response `200`: `PublicCampaign`. Erros: `404 NOT_FOUND` (slug não existe, inclusive slug antigo depois de trocado), `429 TOO_MANY_ATTEMPTS`.

Limite: 60 por minuto por IP, no PostgreSQL.

### `POST /api/public/campaigns/:slug/orders`

Público. Cria um pedido **aguardando confirmação** (RN-40). Não cria pessoa nem pedido de verdade: isso só acontece ao confirmar (seção 11).

Request:

```json
{
  "name": "Ana Souza",
  "phone": "00998765432",
  "items": [
    { "garmentTypeId": "t-normal", "colorId": "c-areia", "size": "M", "kids": false, "forWhom": null },
    { "garmentTypeId": "t-normal", "colorId": "c-oceano", "size": "8", "kids": true, "forWhom": "Theo" }
  ],
  "consent": true,
  "website": "",
  "antiBotToken": null
}
```

- `name`: 3 a 80 caracteres depois de tirar espaços repetidos. `phone`: o backend normaliza para dígitos; precisa ter 10 ou 11.
- `items`: de 1 a `maxItems`, com as mesmas regras de `POST /api/orders` (tipo e cor ativos, tamanho da lista, infantil só em tipo que aceita, `forWhom` até 60). O preço de cada peça é o do lote aberto **no momento do envio** e fica gravado no pedido.
- `consent`: precisa ser `true` (RN-39). O backend guarda a data e a hora do consentimento junto com o pedido.
- `website`: **honeypot**. A página nunca mostra esse campo; se vier preenchido, o backend responde `201` igual a um envio normal, com um código qualquer, e **não grava nada** (o robô não aprende que foi barrado).
- `antiBotToken`: token do Turnstile quando `antiBot` não é `null`. O backend valida no Cloudflare antes de gravar. Sem chave configurada, o campo é ignorado.

Response `201`:

```json
{
  "code": "K7QM4P",
  "name": "Ana Souza",
  "batchNumber": 2,
  "items": [
    { "garmentTypeId": "t-normal", "colorId": "c-areia", "size": "M", "kids": false, "forWhom": null, "amountCents": 5500 },
    { "garmentTypeId": "t-normal", "colorId": "c-oceano", "size": "8", "kids": true, "forWhom": "Theo", "amountCents": 5500 }
  ],
  "totalCents": 11000
}
```

- `code`: 6 caracteres do alfabeto `ACDEFGHJKMNPQRTUVWXY34679` (sem 0/O, 1/I/L, 2/Z, 5/S, 8/B), gerado com fonte criptográfica, único na campanha. É o que a pessoa e a equipe usam para se referir ao pedido.
- A resposta é **a mesma** se o nome ou o telefone já existem no cadastro: a rota não consulta pessoas.

Erros:

| Status | `code` | Quando |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `fields.name`, `fields.phone`, `fields.items` (vazio, mais que `maxItems`, peça inválida), `fields.consent` |
| 400 | `ANTI_BOT_FAILED` | Turnstile ligado e token ausente, inválido ou expirado. Mensagem: "Não conseguimos confirmar o envio. Recarregue a página e tente de novo." |
| 404 | `NOT_FOUND` | Slug não existe |
| 409 | `SELF_ORDER_CLOSED` | Página desligada ou nenhum lote aberto (a pessoa abriu a página antes de fechar) |
| 429 | `TOO_MANY_ATTEMPTS` | Limite abaixo. Mensagem genérica, sem dizer qual limite foi atingido |
| 429 | `TOO_MANY_PENDING` | A campanha já tem o máximo de pedidos aguardando confirmação (padrão 300, `SELF_ORDER_MAX_PENDING`). Mensagem: "Não conseguimos receber pedidos agora. Tente de novo mais tarde.", sem número |

Limites (RN-38), contados no servidor:

- por IP, envios que passaram da validação: 5 a cada 10 minutos e 20 por dia (o honeypot conta aqui, porque passou da validação);
- por IP, qualquer envio, válido ou não: 60 a cada 10 minutos. Assim, um script mandando lixo não esgota o limite de quem está atrás do mesmo IP;
- por telefone: 3 envios válidos por dia na mesma campanha;
- teto de pedidos aguardando confirmação na campanha (`TOO_MANY_PENDING`);
- IPv6 conta por bloco /64;
- todos os contadores ficam no PostgreSQL e sobrevivem a reinício. IP, telefone e e-mail são guardados só como HMAC, com uma chave derivada do segredo do servidor (HKDF), nunca em claro.

## 11. Pedidos para confirmar

Pedidos feitos pelo link, aguardando a equipe (RN-40 a RN-43). Admin e secretária.

### Tipo `OrderRequest`

```json
{
  "id": "4c2e…",
  "code": "K7QM4P",
  "name": "Ana Souza",
  "phone": "00998765432",
  "batch": { "id": "b-2", "number": 2, "endsOn": "2027-05-31" },
  "items": [
    { "garmentTypeId": "t-normal", "colorId": "c-areia", "size": "M", "kids": false, "forWhom": null, "amountCents": 5500 }
  ],
  "totalCents": 5500,
  "createdAt": "2027-05-03T21:14:00-03:00",
  "status": "pending",
  "matches": [
    { "id": "p-7", "name": "Ana Beatriz Souza", "phone": "00998765432", "orders": [{ "id": "o-12", "batchId": "b-2" }], "reason": "same_phone" }
  ],
  "decision": null
}
```

- `status`: `pending`, `confirmed` ou `declined`.
- `batch.endsOn`: prazo do lote, para a fila mostrar quando o lote já fechou. O pedido do link não expira sozinho.
- `matches`: só enquanto `pending`. Mesma regra do aviso de duplicado do cadastro (RN-05): mesmo telefone ou nome parecido. Formato de `DuplicateMatch`.
- `decision`: `{ "at", "by": { "id", "name" }, "orderId": string | null, "reason": string | null }` depois de confirmado (`orderId`) ou recusado (`reason`).

### `GET /api/order-requests?status=pending&limit=50&cursor=…`

Admin, secretária. Mais antigos primeiro, uma página por vez.

- `status`: padrão `pending`.
- `limit`: 1 a 100, padrão 50.
- `cursor`: o `nextCursor` da página anterior; ausente na primeira página.

Response `200`:

```json
{ "items": ["OrderRequest", "…"], "nextCursor": "4c2e…", "total": 137 }
```

- `nextCursor`: `null` na última página. É opaco para o frontend (hoje, o id do último item).
- `total`: todos os pedidos com esse `status`, somando as páginas. O menu usa para o contador de "Pedidos".
- `limit` fora da faixa ou `cursor` malformado: `400`.

### `POST /api/order-requests/:id/confirm`

Admin, secretária. Transforma o pedido do link em pedido de verdade, numa transação.

Request: `{ "personId": "p-7" }` para juntar ao cadastro de alguém, ou `{ "personId": null }` para cadastrar a pessoa com o nome e o telefone do pedido.

- Com `personId`: se a pessoa já tem pedido no mesmo lote, **as peças entram nesse pedido** (RN-08); senão, cria um pedido novo no lote do pedido do link.
- Com `null`: cria a pessoa sem novo aviso de duplicado (quem confirma já viu `matches`). Se outro cadastro já tem esse telefone, responde `409 PHONE_IN_USE` com `details.personId`, e a tela sugere juntar.
- O lote é o do pedido do link, mesmo que já tenha fechado. Cada peça mantém o `amountCents` gravado no envio (é o preço que a pessoa viu).
- Quem confirma fica registrado como criador do pedido (ou das peças acrescentadas).

Response `200`:

```json
{
  "request": "OrderRequest com status confirmed",
  "order": "OrderDetail do pedido que recebeu as peças",
  "finalOrder": { "id": "o-12", "totalCents": 16500, "dueCents": 16500 }
}
```

- `finalOrder`: total e saldo do pedido final, o que recebeu as peças. Se a pessoa já tinha pedido no lote, inclui as peças anteriores. A mensagem de confirmação usa `{valor}` = `finalOrder.totalCents`. Os mesmos números estão em `order.totals`; o campo existe para a tela não precisar procurar.

Erros: `404` (pedido ou pessoa), `409 ALREADY_DECIDED` (outra pessoa da equipe já confirmou ou recusou), `409 PHONE_IN_USE`.

### `POST /api/order-requests/:id/decline`

Admin, secretária. Request: `{ "reason": "Pedido repetido" }` (`reason` opcional, até 140 caracteres). Response `200`: `OrderRequest` com `status: "declined"`. Erros: `404`, `409 ALREADY_DECIDED`.

O pedido recusado não aparece em lugar nenhum da operação; fica guardado para histórico.

## 12. Usuários

Só admin.

| Método e rota | Request | Response | Erros |
|---|---|---|---|
| `GET /api/users` | | `200 User[]` (+ `active: boolean`) | |
| `POST /api/users` | `{ name, email, role, password }` | `201 User` | `400` (senha com menos de 10 caracteres), `409 EMAIL_IN_USE` |
| `PATCH /api/users/:id` | `{ name?, role?, active?, password? }` | `200 User` | `400`, `404`, `422 LAST_ADMIN` (não pode tirar o último admin) |

Desativar ou trocar a senha de um usuário revoga os refresh tokens dele.

## 13. Mudanças combinadas

### Rodada 7, 22/12/2026 (reteste de segurança)

Decisões do backend:

- Login: o limite por e-mail deixa de recusar (seção 2). Era possível trancar o admin por 15 minutos errando a senha dele de vários IPs. Agora só os limites por IP recusam; o contador por e-mail só atrasa, e atrasa todas as tentativas, para que o tempo de resposta não revele se a senha estava certa. Quem tenta adivinhar de muitos IPs continua barrado pelos limites por IP (e IPv6 por /64) e pelo custo do argon2.
- `Idempotency-Key`: a chave guarda o hash do conteúdo (corpo e alvo). Mesma chave com outro conteúdo responde `422 IDEMPOTENCY_KEY_REUSED`, inclusive no envio público, em vez de `201` sem gravar.

### Rodada 6, 22/12/2026 (correções de segurança e QA)

Decisões do responsável:

- Repasse de peça (RN-13) continua permitido no mesmo lote para a secretária. A peça só muda de dono dentro do lote; quem pagou fica com o crédito.

Decisões do backend:

- IP real: o proxy TLS do host repassa `X-Forwarded-For`, o nginx confia só nele (`TRUSTED_PROXY`) e manda à API o IP do cliente, e a API confia em um salto. Topologia em [`deploy.md`](deploy.md).
- Limites do login e da leitura da página pública passam ao PostgreSQL (seções 2 e 10). Login certo não conta; há limite por e-mail que não depende do IP.
- Envio público inválido não gasta o limite dos válidos; tem limite próprio, mais alto. IPv6 conta por /64.
- Teto de pedidos aguardando confirmação: `429 TOO_MANY_PENDING`.
- Fila paginada: `GET /api/order-requests` passa a responder `{ items, nextCursor, total }` (antes, uma lista).
- Confirmação devolve `finalOrder`.
- Refresh perdido numa corrida entre abas não apaga o cookie.
- `Idempotency-Key` opcional nas rotas de envio (seção 1).
- NUL em texto: `400`. Telefone com `+55`: aceito e normalizado. Telefone sem dígito: `400`.
- Mensagens: nome longo ("Use no máximo N caracteres."), preço acima do teto ("Valor alto demais: até R$ 100.000,00."), lote em uso ("Lote N já tem pedidos ou repasses e não pode ser removido.", sem sugerir desativar, porque lote não se desativa).
- Pedido, peça, pagamento e repasse de outra campanha não são encontrados nem por id (`404`), também no repositório.
- `GET /api/health`, público, para o healthcheck do container: `{ "status": "ok" }` quando a API e o banco respondem.

### Rodada 5, 22/12/2026 (backend do pedido pelo link)

Decisões do responsável:

- O pedido do link não expira sozinho: fica na fila até alguém confirmar ou recusar. A fila mostra há quanto tempo chegou (`createdAt`) e se o lote já fechou (`batch.endsOn`, campo novo).
- Limites públicos como estão; o limite de peças por pedido passa a 20 (era 10), configurável por `SELF_ORDER_MAX_ITEMS`.
- Recusar não manda mensagem automática; a equipe resolve.
- Os contadores dos envios públicos ficam no PostgreSQL, não em memória, para o limite diário sobreviver a reinício (seção 10).

Decisões do backend:

- Turnstile só liga com `TURNSTILE_SITE_KEY` e `TURNSTILE_SECRET` juntas. Se o Cloudflare não responder, o envio é recusado com `ANTI_BOT_FAILED` (falha fechada).
- O honeypot é conferido depois da validação: um robô que manda dados inválidos recebe o `400` normal, e um que manda dados válidos com o honeypot preenchido recebe o `201` falso.
- `POST /api/order-requests/:id/confirm` com `personId`: o cadastro da pessoa escolhida não muda (nome e telefone continuam os dela). Pedido do link de outra campanha responde `404`.
- Duas confirmações simultâneas com `personId: null` e o mesmo telefone não criam duas pessoas: o telefone é travado na transação.
- Lote, modelo ou cor que aparecem num pedido do link contam como em uso (`409 IN_USE` ao remover).

### Rodada 4, 22/12/2026 (pedido pelo link)

Decisões do responsável:

- Novo: página pública de pedido (seção 10) e fila "Para confirmar" (seção 11). `Campaign` ganha `selfOrder` e `confirmationMessageTemplate`; `PUT /api/campaigns/current` ganha `409 SLUG_IN_USE`.
- `Summary` ganha `pendingRequests`. Pedidos aguardando confirmação ficam fora de todos os outros números.
- Nova permissão: confirmar e recusar pedidos do link, admin e secretária.
- `POST /api/remittances/:id/void` passa a ser **só admin**. Lançar repasse continua admin e tesoureiro.
- Limite de tentativas do login em memória é suficiente; o mesmo vale para os limites da página pública.
- Sessão de 30 dias mantida. Tolerância de 15 segundos no refresh mantida.
- A tela de lotes ganhou o campo opcional "Valor (R$)" por parcela (`installments[].amountCents`), com a explicação "Vazio = divide o restante igualmente".

### Rodada 3, 22/12/2026 (backend implementado)

- `installments[].amountCents` opcional na campanha (RN-29). A tela atual não tem o campo; o tipo do front e o mock já aceitam.
- `logoUrl` é um caminho (`/api/files/logos/<uuid>.webp`). Com a API em outro endereço, o front prefixa `VITE_API_URL`.
- `POST /api/orders/:id/items` em lote fora do período: só admin, como `POST /api/orders` (RN-03).
- `batchId` de outra campanha ou inexistente em `POST /api/orders`: `400` com `fields.batchId`.
- Id de rota que não é UUID: `404`, como id que não existe.
- Sem o cabeçalho `X-Requested-With: merchly` numa rota que muda algo: `403 FORBIDDEN`.
- Desfazer pagamento que deixaria o pago negativo (desfazer um pagamento quando já houve devolução): `422 REFUND_EXCEEDS_PAID`.
- `POST /api/auth/refresh` com um token já trocado há menos de 15 segundos (duas abas renovando juntas): `401` sem revogar a família. Depois disso, é reuso e a família inteira cai.
- Envio repetido (duplo clique) da mesma operação com o mesmo corpo em até 10 segundos devolve o resultado da primeira, sem gravar de novo: pessoa, pedido, pagamento, entrega e repasse.
- Resumo: `money` soma todos os pedidos do recorte, inclusive cancelados (o crédito de um cancelamento continua devido); `people` não conta pedidos cancelados. Grade na ordem do contrato: tipo, cor, adulto antes de infantil. O mock usava tipo, infantil, cor e tirava cancelados do dinheiro; o contrato vale.

### Rodada 2, 22/12/2026 (antes do backend começar)

Decisão do responsável: marca e Pix são configurados por quem usa o app; o código, que será aberto, não traz nenhuma marca nem dado real.

- `Campaign`: saem `congregation`, `pixKey` e `pixHolder`; entram `branding` (com `congregation`), `pix` (com tipo de chave e banco) e `chargeMessageTemplate`.
- Novos `PUT` e `DELETE /api/campaigns/current/logo` e `GET /api/files/logos/:fileName`.
- `Summary`: `installments[].covered` vira `status` (`remitted`, `ready`, `short`); entram `money.remittedCents` e `remittances`.
- Novos `POST /api/batches/:id/remittances` e `POST /api/remittances/:id/void`.
- `POST /api/orders/:id/payments`: a secretária também lança pagamento. Desfazer pagamento continua só admin e tesoureiro.
