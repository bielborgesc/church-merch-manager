# Merchly

Pré-venda de camisetas e outros produtos para igrejas e eventos: anotar quem quer, cobrar pelo WhatsApp com Pix, saber quanto cada um já pagou e entregar. Feito para o celular, para gente que não é acostumada com tecnologia.

> Nasceu para resolver um problema real: todo ano a juventude de uma igreja vende as camisetas do evento, e tudo ficava numa planilha em que a mesma pessoa aparecia com três grafias e o "quanto falta" nunca batia.
>
> Todas as imagens abaixo usam **dados inventados**.

![Novo pedido, Cobrar e Resumo no celular](docs/screenshots/readme-celular.webp)

## O que faz

|                                                                                                                                  |                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Novo pedido**: tipo, cor e tamanho em toques grandes, total sempre à vista e aviso quando a pessoa já tem cadastro.             | **Cobrar**: quem deve, do maior saldo para o menor, mensagem pronta no WhatsApp com o Pix e "Recebi" com o valor já preenchido.          |
| ![Novo pedido](docs/screenshots/04-novo-pedido-pecas.webp)                                                                       | ![Cobrar](docs/screenshots/07-cobrar.webp)                                                                                              |
| **Entregar**: busca pelo nome, um toque por peça e aviso se ainda falta pagar.                                                    | **Resumo**: arrecadado e o que falta por lote, quem pagou, a grade de camisetas para o fornecedor e as parcelas do repasse.              |
| ![Entregar](docs/screenshots/12-entregar-pecas.webp)                                                                             | ![Resumo](docs/screenshots/14-resumo-repasse-grade.webp)                                                                                |
| **Campanha**: cada grupo põe o próprio nome, logo, lotes, preços, chave Pix e o texto da cobrança. Nada disso fica no código.    | **Usuários**: secretaria, tesouraria, entrega e leitura, cada um vendo só o que pode fazer.                                             |
| ![Campanha](docs/screenshots/17-campanha-marca.webp)                                                                             | ![Usuários](docs/screenshots/43-usuarios.webp)                                                                                          |

E também: saldo e situação sempre calculados a partir dos pagamentos (ninguém digita "quanto falta"), promessa de pagamento com data, peça cancelada ou repassada para outra pessoa, PDF do pedido ao fornecedor e planilha.

### Pedido pelo link

Quem tem mais familiaridade faz o próprio pedido por um link da campanha. O pedido entra como "Aguardando confirmação", fora da cobrança e da grade, e a secretária confirma com um toque, juntando ao cadastro certo. A pessoa manda o pedido e o código pelo WhatsApp, sem nenhum serviço pago.

![Pedido pelo link: peças, tela final com o WhatsApp e a confirmação](docs/screenshots/readme-pedido-pelo-link.webp)

### No computador

As mesmas telas se abrem em colunas, para quem prefere conferir no notebook.

![Pedidos no computador](docs/screenshots/25-desktop-pedidos.webp)

## Partes

| Pasta                                            | O que é                                                   | Tecnologia                                                |
| ------------------------------------------------ | --------------------------------------------------------- | --------------------------------------------------------- |
| [`frontend/`](frontend/)                         | O app, instalável no celular (PWA)                        | React 19, TypeScript, Vite, Tailwind                      |
| [`backend/`](backend/)                           | API: regras de negócio, dados e autenticação              | NestJS, Prisma, PostgreSQL                                |
| [`docs/requisitos-v2.md`](docs/requisitos-v2.md) | Papéis, permissões, regras de negócio e critérios de aceite |                                                         |
| [`docs/contrato-api.md`](docs/contrato-api.md)   | Cada endpoint, com payloads, erros e quem pode chamar     |                                                           |
| [`docs/deploy.md`](docs/deploy.md)               | Como rodar em produção atrás de um proxy HTTPS            |                                                           |

O backend segue a Arquitetura Limpa: o domínio (dinheiro, saldo, parcelas, permissões) não conhece NestJS nem Prisma, e o lint impede que isso mude. Dinheiro é sempre em centavos inteiros. O que não pode acontecer duas vezes (pedido, pagamento, entrega, repasse, confirmação) é garantido no banco, com transação, trava de linha e chave de idempotência.

## Rodar só o app, com dados de exemplo

Requer Node 22. Não precisa de banco: a API é simulada no navegador.

```bash
cd frontend
npm install
npm run dev:mock
```

Abra http://localhost:5173 e entre com um destes e-mails e qualquer senha de 4 ou mais caracteres:

| E-mail                   | Papel           |
| ------------------------ | --------------- |
| `admin@exemplo.org`      | Administração   |
| `secretaria@exemplo.org` | Secretaria      |
| `tesouraria@exemplo.org` | Tesouraria      |
| `entrega@exemplo.org`    | Entrega         |
| `leitura@exemplo.org`    | Somente leitura |

A página pública fica em http://localhost:5173/p/juventude-exemplo. Os dados voltam ao início a cada recarga, e `?cenario=vazio`, `erro`, `lento` ou `cheio` na URL mostra os outros estados das telas.

## Rodar para desenvolver

Requer Node 22 e um PostgreSQL 17. Um banco só para isso:

```bash
PGPW="$(openssl rand -hex 16)"; echo "$PGPW"
docker run -d --name merchly-dev-postgres -p 127.0.0.1:5434:5432 \
  -e POSTGRES_USER=merchly -e POSTGRES_DB=merchly -e POSTGRES_PASSWORD="$PGPW" postgres:17-alpine
docker exec merchly-dev-postgres createdb -U merchly merchly_test
```

**1. API**

```bash
cd backend
npm install
cp .env.example .env      # preencha DATABASE_URL, TEST_DATABASE_URL, JWT_SECRET, FRONTEND_URL e UPLOAD_DIR
npm run db:deploy
SEED_ADMIN_NAME="Seu Nome" SEED_ADMIN_EMAIL=voce@exemplo.org SEED_ADMIN_PASSWORD='uma senha longa' npm run seed:admin
npm run dev               # http://localhost:3000/api
```

A API não sobe sem esses valores, e recusa um `JWT_SECRET` fraco (gere com `openssl rand -base64 48`). Não existe senha padrão nem cadastro aberto: o primeiro admin vem do comando acima e cria os outros usuários pelo app.

**2. App**

```bash
cd frontend
cp .env.example .env.local
npm run dev               # http://localhost:5173
```

Abra em `localhost`: o cookie de sessão é `Secure`, e fora de `localhost` só funciona com HTTPS.

## Primeiro acesso

1. Entre com o admin criado no passo 1 e abra **Mais → Campanha**: nome do grupo, evento, logo, tipos de peça, cores, tamanhos, lotes com preço e prazo, chave Pix e o texto da cobrança.
2. Em **Mais → Usuários**, crie as contas da secretaria, da tesouraria e de quem entrega.
3. Para receber pedidos pelo link, ligue **Pedido pelo link** na campanha, informe o WhatsApp que recebe os pedidos e divulgue o endereço.

Para ver o app cheio, como nas imagens, rode em um banco sem pedidos: `SEED_DEMO_PASSWORD='senha dos usuários de exemplo' npm run seed:demo` (em `backend/`).

## Rodar com Docker

O [`docker-compose.yml`](docker-compose.yml) sobe PostgreSQL, as migrations, a API e o app servido por nginx, tudo construído na sua máquina:

```bash
cp .env.example .env    # preencha POSTGRES_PASSWORD, JWT_SECRET e FRONTEND_URL
docker compose up -d --build
docker compose run --rm -e SEED_ADMIN_NAME -e SEED_ADMIN_EMAIL -e SEED_ADMIN_PASSWORD api node dist/cli/create-admin.js
```

O app fica em http://localhost:8080. Nenhum container roda como root, o sistema de arquivos é só de leitura e o banco não tem porta publicada. Para colocar na internet, atrás de um proxy HTTPS, leia [`docs/deploy.md`](docs/deploy.md): ele explica como o IP real do cliente chega à API, sem o que os limites de tentativas não funcionam.

## Testar

**Backend**, em `backend/`, com o PostgreSQL ligado:

```bash
npm run lint && npm run typecheck
npm test                  # unidade + integração
npm run test:unit         # só as regras, sem banco
```

Os testes de integração sobem a API inteira contra o PostgreSQL de verdade e cobrem, entre outros, concorrência (duas confirmações ao mesmo tempo, estornos em paralelo), permissões por papel e a rotação da sessão. Eles só rodam com `TEST_DATABASE_URL` apontando para um banco terminado em `_test`, que é limpo a cada caso.

**Frontend**, em `frontend/`:

```bash
npm run typecheck && npm run lint && npm run build
```

O CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) roda tudo isso, mais o `npm audit` das dependências de produção, a cada push e pull request, sem nenhum segredo.

## De onde veio

O Merchly é a segunda versão. A primeira, o GetsCami, foi um app em React com Supabase feito às pressas para a venda de 2026. Funcionou: a secretária e o financeiro usaram pelo celular a campanha inteira. Mas os dados do evento ficavam no código, não havia testes, e cobrar e conferir pagamentos dependia de cuidado manual.

O Merchly reescreveu tudo com o que aquela venda ensinou: backend próprio, saldo sempre calculado a partir dos pagamentos, marca e Pix configuráveis pela tela, permissões por papel, o pedido feito pela própria pessoa e testes. O código do GetsCami não foi publicado. O que valia a pena dele está aqui.

## Como foi feito: um time de agentes

O Merchly foi construído com o [Claude Code](https://claude.com/claude-code) em papéis separados, na ordem em que um time de verdade trabalharia:

1. **Frontend** abriu cada funcionalidade: desenhou as telas primeiro para o celular, com a API simulada, e escreveu os requisitos e o contrato da API.
2. **Backend** implementou o contrato com TDD.
3. **QA** testou no localhost como usuário real, em cada papel e em tela de celular.
4. **Revisor de segurança** atacou a aplicação no localhost (permissões, sessão, limites de tentativas, upload, concorrência) e só aprovou depois das correções.

Os [requisitos](docs/requisitos-v2.md) e o [contrato](docs/contrato-api.md) guardam as decisões de cada rodada, inclusive o que mudou depois da revisão.

## Limites conhecidos

- Uma campanha ativa por vez: o app foi pensado para um grupo, não para vários.
- O envio de mensagens pelo WhatsApp é manual (abre a conversa pronta). Envio automático exigiria a API paga do WhatsApp Business.
- A verificação anti-robô da página pública (Cloudflare Turnstile) é opcional e vem desligada.

## Contribuir

- Commits em português, no imperativo: "Adiciona filtro de lote no resumo".
- Código e comentários em inglês.
- O repositório é público: nunca inclua nome, telefone, e-mail, chave Pix ou endereço de servidor reais, nem em mocks e prints. O grupo de exemplo é "Juventude Exemplo", os e-mails usam `exemplo.org` e os telefones o DDD 00, que não existe.

## Licença

MIT. Veja [`LICENSE`](LICENSE).
