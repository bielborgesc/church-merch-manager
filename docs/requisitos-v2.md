# Merchly v2: requisitos

Versão 2 do app que organiza a venda anual de camisetas de um grupo de igreja. Cada grupo configura a própria marca e a chave Pix no app; o código não traz marca nem dado real de nenhum grupo. Este documento descreve o que o app faz e as regras que o backend precisa garantir. O contrato dos endpoints está em [`contrato-api.md`](contrato-api.md).

## 1. Visão

A primeira versão do app resolveu o essencial para algumas dezenas de pessoas e três lotes. Antes dela, a planilha manual gerou estes problemas:

| Problema da planilha | Como a v2 resolve |
|---|---|
| Mesma pessoa cadastrada com grafias diferentes | Cadastro único com aviso de nome parecido ou telefone repetido (RN-05, RN-06) |
| Telefone digitado de qualquer jeito | Telefone guardado só com dígitos e validado (RN-04) |
| Valor pago digitado à mão; o "quanto falta" nunca batia | Pagamento é lançamento; total, pago e falta são calculados (RN-15 a RN-18) |
| Status de cobrança em texto livre | Situação calculada: não pago, parcial, pago (RN-17) |
| "Paga dia 20" sem data | Promessa de pagamento com data, que aparece na cobrança (RN-21) |
| Contagem de camisetas à mão | Grade tipo × cor × tamanho automática por lote (RN-27) |
| Lista de retirada separada | Entrega registrada por peça, no mesmo app (RN-23 a RN-26) |
| Quem paga não é quem veste | Pedido no nome de quem paga; cada peça pode dizer para quem é (RN-10) |
| Cancelamento e repasse de peça | Peça cancelada ou repassada para outra pessoa, sem apagar histórico (RN-12, RN-13) |

**Uso real:** quase só no celular, por pessoas pouco acostumadas com tecnologia, muitas vezes de pé, no corredor da igreja, com uma mão. Toda tela nasce em 375 px e depois ganha um layout de desktop.

**Objetivo de cada papel em uma frase:**

- Secretária: anotar o pedido de alguém em menos de um minuto.
- Tesoureiro: saber quem deve, cobrar pelo WhatsApp e registrar o que recebeu.
- Coordenador: entregar as camisetas certas para a pessoa certa.
- Admin: configurar a campanha do ano e acompanhar o resumo.
- Visualizador: acompanhar, sem alterar nada.

## 2. Glossário

| Termo na tela | Termo no código e na API | Significado |
|---|---|---|
| Campanha | `campaign` | A venda de um ano (ex.: Camisetas 2027). Só uma fica ativa. Guarda a marca do grupo e o Pix. |
| Marca | `branding` | Nome do grupo, congregação, logo e título do PDF da campanha. |
| Lote | `batch` | Período de venda com prazo, preço por tipo e parcelas. |
| Tipo | `garmentType` | Modelo da peça: normal, oversize, vestido... |
| Cor | `color` | Cor da peça no ano (ex.: areia, oceano). |
| Tamanho | `size` | Adulto (PP a G3) ou infantil (1 a 16). |
| Pessoa | `person` | Quem faz o pedido e paga. |
| Pedido | `order` | Pessoa + lote + peças. |
| Peça | `item` | Uma unidade de camiseta ou vestido. |
| Pagamento | `payment` | Lançamento de dinheiro recebido (ou devolvido). |
| Promessa | `paymentPromise` | Lembrete "vai pagar em tal data". |
| Entrega | `delivery` | Registro de que a peça foi retirada, por quem e quando. |
| Parcela | `installment` | Vencimento do repasse da igreja ao fornecedor dentro do lote. |
| Repasse | `remittance` | Dinheiro que a igreja já mandou ao fornecedor pelas peças de um lote. |
| Pedido pelo link | `selfOrder` | Página pública `/p/<endereço>` onde a própria pessoa faz o pedido, sem login. |
| Para confirmar | `orderRequest` | Pedido feito pelo link, aguardando a equipe confirmar ou recusar. Tem um código curto (ex.: K7QM4P). |

## 3. Papéis e permissões

Usuários são criados pelo admin. Não existe cadastro aberto.

| Ação | Admin | Secretária | Tesoureiro | Coordenador | Visualizador |
|---|:-:|:-:|:-:|:-:|:-:|
| Ver pedidos, pessoas e resumo | ✓ | ✓ | ✓ | ✓ | ✓ |
| Cadastrar e editar pessoa | ✓ | ✓ | | | |
| Criar pedido e adicionar peças | ✓ | ✓ | | | |
| Cancelar ou repassar peça | ✓ | ✓ | | | |
| Ver a lista de cobrança | ✓ | ✓ | ✓ | | ✓ |
| Enviar cobrança pelo WhatsApp | ✓ | ✓ | ✓ | | |
| Registrar pagamento ("Recebi") | ✓ | ✓ | ✓ | | |
| Desfazer pagamento lançado errado | ✓ | | ✓ | | |
| Anotar ou apagar promessa | ✓ | ✓ | ✓ | | |
| Registrar e desfazer entrega | ✓ | | | ✓ | |
| Baixar grade (PDF) e planilha | ✓ | ✓ | ✓ | ✓ | ✓ |
| Registrar repasse ao fornecedor | ✓ | | ✓ | | |
| Desfazer repasse ao fornecedor | ✓ | | | | |
| Confirmar ou recusar pedido feito pelo link | ✓ | ✓ | | | |
| Configurar campanha, marca, Pix, pedido pelo link, lotes e preços | ✓ | | | | |
| Gerenciar usuários | ✓ | | | | |

**Navegação por papel** (barra inferior no celular, barra lateral no desktop; no máximo 4 destinos + "Mais"):

| Papel | Destinos, na ordem | Tela inicial |
|---|---|---|
| Admin | Pedidos · Cobrar · Entregar · Resumo · Mais | Pedidos |
| Secretária | Pedidos · Cobrar · Resumo · Mais | Pedidos |
| Tesoureiro | Cobrar · Pedidos · Resumo · Mais | Cobrar |
| Coordenador | Entregar · Pedidos · Resumo · Mais | Entregar |
| Visualizador | Pedidos · Cobrar · Resumo · Mais | Pedidos |

Fazer pedido pelo link não exige login nem papel: qualquer pessoa com o endereço pode, dentro dos limites da RN-38.

Esconder um botão não é controle de acesso: o backend recusa com 403 toda ação fora da matriz (RN-31). Mesmo assim, o app não abre uma tela que o papel não usa: quem digita o endereço (Novo pedido, Cobrar, Entregar, Para confirmar, Configurar campanha, Usuários) volta para a tela inicial do papel.

## 4. Regras de negócio

### Campanha e lotes

- **RN-01** Existe no máximo uma campanha ativa. Todas as telas do dia a dia trabalham com ela.
- **RN-02** A campanha define seus tipos, cores, tamanhos adulto e infantil. Cada tipo diz se aceita tamanho infantil (vestido não aceita). Tipo, cor ou tamanho já usados em alguma peça não podem ser removidos, só desativados.
- **RN-03** Cada lote tem número, data de início, data final (prazo), preço por tipo e de 1 a 6 parcelas com vencimento. Os períodos dos lotes não se sobrepõem. O lote vigente é o que contém a data de hoje; o novo pedido usa o lote vigente por padrão, e só o admin escolhe outro (pedido fora do período). Nesse caso as peças levam o preço do lote escolhido.

### Pessoas

- **RN-04** Telefone é opcional e é guardado só com dígitos, com DDD (10 ou 11 dígitos). A tela aceita qualquer máscara e o backend normaliza de novo.
- **RN-05** Ao cadastrar, o backend avisa possível duplicado quando já existe pessoa com o mesmo telefone ou com nome parecido (comparação sem acento, sem diferença de maiúsculas e tolerante a erro de digitação). O aviso pode ser confirmado ("cadastrar mesmo assim"); o cadastro nunca é bloqueado só por nome parecido.
- **RN-06** Telefone igual é aviso forte: a tela mostra a pessoa existente e sugere usar o cadastro dela.
- **RN-07** Pessoa com pedido não é apagada. Correção de nome ou telefone é edição.

### Pedidos e peças

- **RN-08** Pedido = pessoa + lote + peças. Uma pessoa tem no máximo um pedido por lote; um novo pedido para a mesma pessoa no mesmo lote acrescenta peças ao pedido existente.
- **RN-09** Cada peça tem tipo, cor, tamanho e se é infantil. O valor da peça é copiado do preço do tipo no lote no momento do pedido; mudar o preço do lote depois não altera peças já lançadas.
- **RN-10** Cada peça pode ter "para quem" (nome livre de quem vai vestir). O pedido fica sempre no nome de quem paga.
- **RN-11** Situação de uma peça: `active` (vale), `cancelled` (cancelada) ou `transferred` (repassada). Só peças `active` contam no total do pedido, na grade e na entrega.
- **RN-12** Cancelar peça guarda quem cancelou, quando e motivo opcional. Peça entregue não pode ser cancelada (desfaça a entrega antes).
- **RN-13** Repassar peça para outra pessoa: a peça original vira `transferred` e uma nova peça `active`, igual e com o mesmo valor, entra no pedido da pessoa de destino no mesmo lote (criando o pedido se preciso). Os pagamentos ficam onde foram feitos. Se a pessoa de origem já tinha pago, ela fica com crédito, que aparece no pedido dela para o tesoureiro resolver (devolução ou acerto entre as duas). Admin e secretária repassam; o repasse é sempre dentro do mesmo lote.
- **RN-14** Um pedido sem nenhuma peça `active` aparece como cancelado nas listas, mas o histórico continua acessível.

### Pagamentos e cobrança

- **RN-15** Pagamento é um lançamento, registrado por admin, secretária ou tesoureiro: valor, data, forma (pix, dinheiro, cartão, outro), quem registrou e observação opcional. Lançamentos não são editados; um lançamento errado é desfeito por admin ou tesoureiro (fica registrado quem desfez e quando) e lançado de novo.
- **RN-16** Devolução é um lançamento negativo, permitido só até o valor já pago.
- **RN-17** O backend calcula e devolve, para todo pedido: total (soma das peças `active`), pago (soma dos lançamentos válidos), falta (total − pago, nunca menor que zero), crédito (pago − total, quando positivo) e situação: `unpaid` (pago = 0 e total > 0), `partial` (0 < pago < total) ou `paid` (pago ≥ total). Nenhum desses valores é digitado.
- **RN-18** Valores em dinheiro trafegam em centavos inteiros (`amountCents`). Nada de ponto flutuante.
- **RN-19** O "Recebi" vem preenchido com o valor que falta. Valor acima do que falta é aceito com confirmação na tela e vira crédito.
- **RN-20** A mensagem de cobrança pelo WhatsApp segue o modelo editável da campanha, com as variáveis `{nome}` (primeiro nome), `{valor}` (quanto falta), `{evento}`, `{chave}` e `{titular}` (Pix). É montada no aparelho; o app não envia nada sozinho, só abre o WhatsApp com o texto pronto. Sem chave Pix cadastrada, a mensagem vai sem os parágrafos do Pix e a tela de cobrança avisa (com atalho para o admin cadastrar).
- **RN-21** Promessa de pagamento: uma por pedido, com data e observação opcional. Quando a data passa e o pedido ainda deve, a cobrança mostra "promessa vencida" no topo. A promessa some sozinha quando o pedido fica pago. A pessoa paga quando pode, em quantas vezes quiser; a promessa é o jeito de registrar "quando", sem parcelamento formal para a pessoa.
- **RN-22** A lista de cobrança ordena por: promessas vencidas primeiro, depois maior valor que falta.

### Entrega

- **RN-23** Entrega é registrada por peça, com "retirado por" (padrão: o nome da pessoa do pedido, editável), data e hora e quem registrou.
- **RN-24** Entregar com valor em aberto é permitido (decisão provisória), mas a tela mostra o aviso "Ainda falta pagar R$ X" antes de confirmar.
- **RN-25** Só peças `active` podem ser entregues. Entrega pode ser desfeita por admin ou coordenador.
- **RN-26** A busca da entrega encontra a pessoa pelo nome (sem acento) e pelo "para quem" das peças.

### Resumo

- **RN-27** Grade de camisetas por lote: contagem de peças `active` por tipo × cor × tamanho, separando adulto e infantil, com totais por linha e geral. É a base do pedido ao fornecedor (PDF com o logo, o nome do grupo e o título configurados na campanha) e da planilha.
- **RN-28** Cartões por lote: pessoas pagas, parciais e devendo; total vendido, arrecadado e falta; peças vendidas e entregues.
- **RN-29** Parcelas do repasse ao fornecedor (decisão provisória): a igreja paga o fornecedor em parcelas por lote. Cada parcela pode ter um valor fixo (opcional). As parcelas sem valor dividem igualmente o que sobra do total vendido no lote depois das fixas (os centavos que sobram vão na última delas; se as fixas passam do vendido, as outras ficam com zero). Para cada parcela, o resumo mostra vencimento, valor e a situação, comparando valores acumulados: **repassada** (os repasses já cobrem), **dinheiro disponível** (o arrecadado cobre, falta repassar) ou **falta arrecadar**.
- **RN-35** Repasse ao fornecedor é um lançamento por lote, com valor, data, observação opcional e quem registrou (admin ou tesoureiro). Como o pagamento, não é editado: um repasse errado é desfeito, **só pelo admin**, e lançado de novo.

### Pedido pelo link

- **RN-36** Cada campanha pode ter uma página pública de pedido em `/p/<endereço>`. O admin liga e desliga, escolhe o endereço (3 a 40 letras minúsculas, números e hífens, único) e informa o WhatsApp que recebe os pedidos (obrigatório para ligar). A pessoa informa nome e WhatsApp, escolhe as peças do lote aberto (o mesmo seletor do Novo pedido) e envia. No fim vê o código do pedido, o total, o Pix da campanha e o botão "Enviar meu pedido no WhatsApp", que abre o WhatsApp da equipe com o pedido e o código já escritos.
- **RN-37** A página pública só recebe o necessário: marca (logo, grupo, evento), o lote aberto com preços, o catálogo ativo, o limite de peças, o Pix e o WhatsApp de contato. Nunca recebe pessoas, pedidos, totais ou dados internos. Desligada ou sem lote aberto, mostra uma mensagem amigável com a marca.
- **RN-38** Anti-abuso, no servidor: limite de envios por IP e por telefone; campo invisível (honeypot) que, preenchido, recebe a mesma resposta de sucesso sem gravar nada; verificação anti-robô invisível (Cloudflare Turnstile) quando o servidor tiver as chaves, desligada sem elas; limite de peças por pedido (padrão 20); limite geral de pedidos aguardando confirmação, acima do qual a página recusa novos envios com "Não conseguimos receber pedidos agora. Tente de novo mais tarde." até a equipe esvaziar a fila. A página nunca revela se o nome ou o telefone já existem: a resposta é igual nos dois casos.
- **RN-39** Consentimento (LGPD): para enviar, a pessoa marca "Concordo em usar meu nome e meu WhatsApp só para este pedido: confirmar, cobrar e entregar." O servidor guarda a data e a hora do consentimento com o pedido.
- **RN-40** O pedido do link entra como **aguardando confirmação**. Até ser confirmado, não cria pessoa nem pedido e fica fora da lista de pedidos, da cobrança, da entrega, da grade e de todo número do Resumo. O Resumo mostra à parte quantos pedidos, peças e reais aguardam.
- **RN-41** Fila "Para confirmar" (admin e secretária), com contador no item Pedidos do menu. A fila carrega 50 pedidos por vez, com "Carregar mais"; o contador mostra o total aguardando, não só os carregados. Cada pedido mostra nome, telefone, código, peças, total e possíveis duplicados (mesma regra da RN-05). Ao confirmar, a equipe escolhe juntar a um cadastro existente (padrão quando o telefone é igual) ou cadastrar pessoa nova. Se a pessoa escolhida já tem pedido no mesmo lote, as peças entram nele (RN-08). As peças mantêm o preço que a pessoa viu ao enviar, mesmo que o lote tenha fechado.
- **RN-42** Recusar tira o pedido da fila, com motivo opcional. O pedido recusado fica guardado só para histórico. Recusar não manda mensagem automática: a equipe fala com a pessoa se quiser. O pedido do link não expira sozinho: fica na fila até alguém confirmar ou recusar, e a fila mostra há quanto tempo chegou e se o lote já fechou.
- **RN-43** Depois de confirmar, a tela oferece "Responder no WhatsApp" com a mensagem de confirmação da campanha (modelo editável, com as variáveis da cobrança mais `{codigo}`; `{valor}` é o total do pedido que recebeu as peças: se elas entraram num pedido que a pessoa já tinha, é o total desse pedido).

### Segurança e auditoria

- **RN-30** Login por e-mail e senha. Access token só em memória no navegador; refresh token em cookie HttpOnly, Secure, SameSite=Strict, com rotação a cada uso e revogação no logout.
- **RN-31** Toda permissão é verificada no backend pelo papel do usuário (matriz da seção 3).
- **RN-32** Toda escrita guarda quem fez e quando (criação de pedido, peça, cancelamento, repasse, pagamento, desfazer pagamento, entrega).
- **RN-33** Nenhum dado real em código, testes, exemplos, prints ou documentação: nem de pessoas, nem do grupo (nome, logo, chave Pix, endereço). Exemplos usam o grupo inventado "Juventude Exemplo", e-mails `@exemplo.org` e telefones com DDD 00.
- **RN-34** Marca por campanha: nome do grupo, nome do evento, congregação (opcional), logo (PNG, JPG ou WebP até 1 MB) e título do PDF. O menu, o Resumo, o PDF e a mensagem de cobrança leem a marca da campanha. Sem campanha carregada (tela de entrar), o app mostra só a identidade genérica Merchly.
- **RN-44** Envio repetido não grava duas vezes. Cada formulário que grava (pedido, pessoa, pagamento, entrega, repasse, confirmar pedido do link e o envio da página pública) manda uma chave de idempotência (`Idempotency-Key`), gerada ao abrir o formulário. Reenviar o mesmo formulário, por toque duplo ou conexão que caiu, usa a mesma chave e recebe a resposta da primeira vez. Depois de uma recusa clara do servidor (erro 4xx), o próximo envio leva chave nova.
- **RN-45** Rascunho do Novo pedido: pessoa, lote e peças ficam guardados só nesta aba do navegador (`sessionStorage`, nunca `localStorage`) e voltam se a página recarregar, com a opção "Descartar rascunho". O rascunho some ao salvar o pedido, ao descartar e ao sair da conta.

## 5. Telas e critérios de aceite

Todas as telas: áreas de toque com pelo menos 44 × 44 px, texto base de 16 px, campos de 16 px (o iPhone não dá zoom), foco visível no teclado, estados de carregando, vazio, erro e sucesso, e respeitam tema claro ou escuro do sistema.

### 5.1 Entrar

- E-mail (`type=email`, `autocomplete=username`) e senha (`autocomplete=current-password`), funcionando com o gerenciador de senhas.
- Erro de credencial aparece abaixo do botão, sem apagar o e-mail digitado.
- Com sessão válida (cookie de refresh), abrir o app vai direto para a tela inicial do papel.

### 5.2 Pedidos

- Lista de todos os pedidos da campanha, em ordem alfabética, com busca por nome sem acento e filtro por lote.
- Cada linha mostra nome, quantidade de peças, lote e a situação (falta R$ X, parcial, pago).
- Secretária e admin veem o botão "Novo pedido" ao alcance do polegar.
- Toque na linha abre o pedido: dados de contato, total, pago, falta, peças (com situação e entrega), pagamentos e promessa. Ações aparecem conforme o papel.
- Admin e secretária: quando há pedidos do link esperando, um atalho "Para confirmar" com o número aparece no topo, e o item Pedidos do menu mostra o mesmo número.

### 5.3 Novo pedido (uma tela só)

- Busca de pessoa pelo nome. Pessoas parecidas aparecem enquanto digita, com telefone, para escolher. Se não existe, "Cadastrar «nome»" abre o campo de telefone (teclado numérico).
- Ao salvar uma pessoa nova com telefone igual ou nome parecido, a tela mostra quem já existe e oferece "Usar este cadastro" ou "Cadastrar mesmo assim".
- Se a pessoa já tem pedido no lote, a tela avisa que as peças entram no pedido existente.
- Escolha de peça por toques grandes: tipo (com preço) → cor → tamanho. Tocar no tamanho adiciona a peça e mantém tipo e cor, para lançar várias rápido.
- Peças adicionadas aparecem em lista, cada uma com remover e "para quem" opcional.
- Barra fixa embaixo: "3 peças · R$ 150,00" e o botão "Salvar pedido", habilitado só com pessoa e ao menos uma peça.
- Depois de salvar, abre o pedido com a confirmação "Pedido salvo".
- Nome digitado todo em minúsculas ganha iniciais maiúsculas ("ana-maria d'ângelo" vira "Ana-Maria D'Ângelo"); nome com alguma maiúscula fica como foi digitado.
- Telefone aceita `+55` na frente (colado da agenda): o app guarda só DDD e número. Vale também para a página pública e para o WhatsApp da campanha.
- Rascunho guardado na aba (RN-45).

### 5.4 Cobrar

- Topo: quanto falta receber e de quantas pessoas.
- Filtros: Devendo (padrão), Promessas, Pagos. Busca por nome.
- Ordem: promessas vencidas primeiro, depois maior valor que falta (RN-22).
- Cada linha: nome, "Falta R$ X de R$ Y", promessa (com data, em destaque se vencida), botão do WhatsApp e botão "Recebi".
- "Recebi" abre uma folha com o valor que falta já preenchido, forma (Pix padrão), data (hoje) e confirmação "Confirmar R$ X".
- Valor acima do que falta pede confirmação antes de gravar: "R$ X a mais vira crédito. Confirmar?", com "Corrigir" e "Confirmar" (RN-19).
- Tocar no nome abre a folha da cobrança, com "Anotar promessa" (atalhos de data e data livre) e "Ver pedido".
- Pessoa sem telefone: botão do WhatsApp desabilitado com o motivo.
- Nome longo quebra em até duas linhas, sem cortar o primeiro nome.
- Sem chave Pix na campanha: aviso no topo ("A mensagem vai sem chave Pix"), com "Cadastrar chave" para o admin.

### 5.5 Entregar

- Busca por nome em destaque. Lista mostra quem ainda tem peça para retirar e quantas.
- Tocar na pessoa abre a folha de entrega: cada peça é um toque grande que marca ou desmarca; peças pendentes já vêm marcadas.
- "Retirado por" vem com o nome da pessoa e pode ser trocado.
- Se o pedido deve, aviso visível "Ainda falta pagar R$ X" antes do botão.
- Botão "Entregar 2 peças". Peças já entregues mostram data e quem retirou, com "Desfazer" para admin e coordenador.

### 5.6 Resumo

- Filtro por lote (todos ou um lote).
- Bloco de dinheiro: arrecadado, total vendido, falta, com barra de progresso.
- Bloco de pessoas: pagas, parciais, devendo.
- Bloco de peças: vendidas e entregues.
- Repasse ao fornecedor (quando um lote está selecionado): cada parcela com vencimento, valor e situação (RN-29), quanto já foi repassado e o histórico de repasses. Admin e tesoureiro têm "Registrar repasse" (valor sugerido: o que falta da próxima parcela) e "Desfazer".
- Pedidos do link aguardando confirmação: quantos pedidos, peças e reais, fora dos números acima, com atalho para a fila (admin e secretária).
- Grade tipo × cor × tamanho, rolável na horizontal no celular com a primeira coluna fixa.
- Botões "Baixar pedido (PDF)" e "Baixar planilha".

### 5.7 Mais

- Nome e papel do usuário, "Configurar campanha" (admin), "Usuários" (admin) e "Sair".

### 5.8 Configurar campanha (admin)

- Marca: nome do grupo, nome do evento, ano, congregação (opcional), título do PDF e logo (salvo na hora, com prévia, trocar e remover).
- Pix e mensagem: tipo de chave (CPF, CNPJ, e-mail, telefone, aleatória), chave validada pelo tipo com o teclado certo, titular, banco (opcional), modelo da mensagem com atalhos para as variáveis e prévia ao vivo. Chave vazia = campanha sem Pix.
- Tipos (nome, aceita infantil), cores (nome e cor de amostra), tamanhos adulto e infantil.
- Pedido pelo link: ligar e desligar, link para copiar e abrir, endereço editável (avisa que o link antigo para de funcionar), WhatsApp que recebe os pedidos e modelo da mensagem de confirmação com prévia.
- Lotes: início, prazo, preço por tipo e parcelas, cada uma com vencimento e valor opcional ("Vazio = divide o restante igualmente").
- Um botão "Salvar" no fim; erros de validação aparecem no campo.

### 5.9 Pedido pelo link (público, sem login)

- Topo com logo, nome do grupo e nome do evento; abaixo, o lote e o prazo.
- "Seus dados": nome completo (`autocomplete=name`) e WhatsApp (teclado de telefone, `autocomplete=tel-national`).
- "Quais peças?": o mesmo seletor do Novo pedido, com limite de peças e aviso ao chegar nele; lista "Seu pedido" com "para quem" e remover.
- Consentimento obrigatório (RN-39). Barra fixa com quantidade, total e "Enviar pedido". Erros aparecem no campo, e a tela leva até o primeiro.
- Erro no envio (página fechou, limite de envios, fila cheia, verificação anti-robô, sem internet): aviso logo acima do botão, na própria barra fixa no celular, anunciado ao leitor de tela e com o foco nele. Nunca fica escondido atrás da barra.
- Com a verificação anti-robô ligada, o script do Cloudflare só carrega quando o servidor manda a chave. Se não carregar, a tela diz o motivo e oferece "Tentar de novo".
- Tela final: "Pedido enviado", código grande, "Enviar meu pedido no WhatsApp", total, chave Pix com "Copiar", titular e banco, lista de peças e "Fazer outro pedido".
- Desligada, sem lote aberto ou endereço inexistente: mensagem curta e amigável, sem formulário.

### 5.10 Para confirmar (admin e secretária)

- Lista de cartões, do mais antigo para o mais novo: nome, telefone, quando foi feito, código, total e peças.
- Possível duplicado: opções "Juntar a <nome>" (com motivo: mesmo telefone ou nome parecido, e se já tem pedido no lote) e "Cadastrar como pessoa nova". Mesmo telefone vem escolhido.
- "Confirmar R$ X" e "Recusar" (folha com motivo opcional).
- Confirmado: o cartão vira "Pedido de <nome> confirmado", com "Responder no WhatsApp" (RN-43) e "Ver pedido".
- Fila vazia: "Nada para confirmar"; se o link estiver desligado, o admin vê o atalho para ligar.
- Mais de 50 pedidos: "Carregar mais" no fim, com "Mostrando X de Y" (RN-41). Lote já fechado aparece no cartão ("lote fechou em 31/05").

### 5.11 Usuários (admin)

- Em Mais → Usuários. Lista com nome, e-mail e papel; quem está sem acesso aparece à parte, em "Sem acesso".
- "Novo": nome, e-mail, papel (com o que cada um pode fazer) e senha. A senha vem gerada (12 caracteres fáceis de ditar, "Gerar outra") e pode ser trocada por outra com 10 ou mais caracteres.
- Tocar numa pessoa: editar nome e papel, "Trocar senha" e "Tirar acesso" (ou "Devolver acesso" para quem está sem). O admin não muda o próprio papel nem tira o próprio acesso.
- A senha nova aparece uma vez só, com "Copiar senha", logo depois de criar ou trocar. O app não mostra a senha de novo.
- O sistema nunca fica sem admin: tirar o papel ou o acesso do último admin mostra "Esta é a única pessoa da administração com acesso. Dê esse papel a outra pessoa antes." (erro `LAST_ADMIN`).

## 6. Fora do escopo da v2

- Loja multi-evento, multi-igreja e venda com pagamento online (fase futura). O pedido pelo link (RN-36) não cobra: só registra o pedido para a equipe confirmar.
- Pagamento online (Pix automático, cartão) e conciliação bancária.
- Envio automático de mensagens (WhatsApp, SMS, e-mail). O app só abre o WhatsApp com o texto pronto.
- Estoque e pedido ao fornecedor dentro do app (o app gera a grade; o pedido segue por fora).
- Recuperação de senha por e-mail: o admin redefine a senha do usuário.
- Funcionar sem internet (o PWA instala e abre, mas os dados precisam de conexão).
- Importar dados da primeira versão.
