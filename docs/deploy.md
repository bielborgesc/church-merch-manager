# Merchly: implantação e IP real do cliente

Como o Merchly roda em produção com `docker-compose.yml`, e por que os limites por IP funcionam.

## Topologia

```
navegador ──HTTPS──> proxy TLS do host ──HTTP──> web (nginx, :8080) ──HTTP──> api (NestJS, :3000) ──> postgres
                     (Caddy, nginx…)            127.0.0.1:MERCHLY_PORT           rede interna do compose
```

- **Proxy TLS do host:** termina o HTTPS e fala com `127.0.0.1:${MERCHLY_PORT:-8080}`. A porta do `web` só é publicada no localhost, então nada de fora chega direto ao nginx.
- **web (nginx):** serve o app e repassa `/api/` para a API. Do ponto de vista dele, o proxy do host vem do gateway da rede do compose, `172.30.57.1` (subnet fixa no `docker-compose.yml`).
- **api:** só é alcançável pela rede interna. Confia em exatamente um salto (`TRUST_PROXY_HOPS=1`): o nginx.
- **postgres:** só na rede interna, sem porta publicada.

## O IP real, passo a passo

Os limites de login e do link público contam por IP. Se a API visse sempre o mesmo IP (o do nginx), os limites virariam globais: 20 logins errados de qualquer pessoa bloqueariam todo mundo. A cadeia é esta:

1. O proxy do host acrescenta o IP do cliente em `X-Forwarded-For` (comportamento padrão do Caddy e do nginx com `$proxy_add_x_forwarded_for`).
2. O nginx do `web` só aceita esse cabeçalho de quem está em `TRUSTED_PROXY` (`set_real_ip_from`). Com `real_ip_recursive on`, pega o último endereço da lista que não é um proxy confiável: o cliente. De qualquer outra origem, o cabeçalho é ignorado e vale o IP da conexão.
3. O nginx **substitui** `X-Forwarded-For` pelo IP já resolvido (`$remote_addr`) antes de passar à API. Assim o cliente não consegue injetar um endereço que a API leia.
4. A API, com `trust proxy = 1`, lê o último endereço de `X-Forwarded-For`, que é o que o nginx escreveu.

IPv6 conta por bloco /64 na API, porque uma conexão doméstica costuma ter um /64 inteiro.

## Variáveis

| Variável | Onde | Padrão | Para quê |
|---|---|---|---|
| `TRUSTED_PROXY` | web | `172.30.57.1/32` | Endereço (ou rede, CIDR) do proxy do host como o nginx o vê. Só ele pode informar o IP do cliente. |
| `TRUST_PROXY_HOPS` | api | `1` (fixo no compose) | Quantos proxies na frente da API. É sempre 1: o nginx. |
| `CSP_TURNSTILE` | web | vazio | `https://challenges.cloudflare.com` quando a API tem as chaves do Turnstile. Libera o script, o iframe e a conexão do Cloudflare na CSP do app. Vazio, a CSP não libera nenhum domínio de fora. |
| `MERCHLY_PORT` | web | `8080` | Porta publicada no localhost do host. |

Se a subnet `172.30.57.0/24` já existir no host, troque a subnet e o gateway em `networks` no `docker-compose.yml` e ajuste `TRUSTED_PROXY`.

Proxy do host num container, em outra rede Docker? Então o nginx o vê pelo IP dele nessa rede: ponha esse endereço (ou a rede) em `TRUSTED_PROXY`. Nunca use `0.0.0.0/0`: qualquer cliente poderia escolher o próprio IP e escapar dos limites.

## Cabeçalhos de segurança

- O nginx põe CSP, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` e `Permissions-Policy` em todos os arquivos do app, inclusive `/assets/` (arquivo `frontend/nginx/security-headers.inc.template`).
- As respostas de `/api/` levam só os cabeçalhos da própria API (helmet), com uma CSP mínima (`default-src 'none'`). Não há CSP duplicada.

## Containers

Todos rodam sem capabilities do Linux (`cap_drop: ALL`), com `no-new-privileges` e sistema de arquivos só de leitura; onde um processo precisa escrever, há `tmpfs`. O `postgres`, a `api` e o `web` têm healthcheck; a API expõe `GET /api/health` (confere o banco).
