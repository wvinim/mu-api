# Referência da API — MU Online Season 2.5 (para o front-end)

Gerado a partir do código-fonte atual (`src/routes`, `src/controllers`,
`src/validators`). Serve como contrato para a sessão do front-end —
evita precisar ler o backend inteiro de novo. Se o backend mudar depois
desta data, regenere este doc (peça pra sessão da API atualizar) em vez
de confiar cegamente nele.

## Base

- **Base URL**: `http://localhost:3000/api/v1` (dev) — prefixo `/api/v1`
  em tudo, exceto os health checks (`GET /health`, `GET /health/db`, sem
  prefixo).
- **Auth**: header `Authorization: Bearer <accessToken>` nas rotas
  protegidas.
- **Erro padronizado** (sempre este formato, em qualquer 4xx/5xx):
  ```json
  { "error": { "code": "ALGUM_CODE", "message": "Mensagem legível.", "details": {} } }
  ```
  `details` é opcional e nem sempre existe.
- **`503 DB_UNAVAILABLE`**: qualquer rota que usa o banco pode devolver isso
  quando o SQL Server está fora do ar (a API continua de pé e reconecta
  sozinha). Mostrar "servidor em manutenção / tente em instantes" — não é
  erro do usuário, não deslogar, não tratar como falha de credencial.
  Obs: um `502` **sem corpo JSON** (e que o navegador reporta como erro de
  CORS) significa que o processo da API em si não está respondendo — é
  problema de infra, não do front.
- **`403 IP_BLOCKED`**: qualquer rota pode devolver isso quando o IP foi
  bloqueado temporariamente por comportamento de scanner (muitas rotas
  inexistentes, ou caminhos como `/.env`/`.php`). O bloqueio padrão dura
  60 min. O front não deve chamar rotas que não existem em loop. Basta
  mostrar "acesso bloqueado temporariamente", sem deslogar.
- **CORS**: em dev aceita qualquer origin (`credentials: true`). Em
  produção será restrito — ver CLAUDE.md do backend.
- Rotas paginadas sempre devolvem `{ page, limit, total, items }`.

## Papéis (roles)

`player` | `staff` | `admin`, calculado no backend por lista fixa de
usernames (nunca é uma coluna do banco). Aparece em `GET /account/me`
como `role`, em `GET /admin/accounts` (um `role` por item da listagem) e
em `req.user.role` internamente. Rotas `/admin/*` exigem `admin` (staff
recebe 403).

---

## Auth (`/auth`) — nenhuma exige token, exceto `change-password`

| Método | Rota | Body | Resposta 200/201 | Erros notáveis |
|---|---|---|---|---|
| POST | `/auth/register` | `{ username, password, email, ref?, visitorId? }` — username 4-10 alfanumérico/`_`, password 6-10 chars (limite do client do jogo). `ref`/`visitorId` opcionais: link de campanha `/bonus/<codigo>` (ver Campanhas); `ref` inválido ou de campanha removida é ignorado, nunca impede o registro | 201 `{ message }` | 409 `USERNAME_TAKEN`, 409 `EMAIL_TAKEN` (e-mail já vinculado a outra conta), 400 `EMAIL_DOMAIN_NOT_ALLOWED` (só os principais provedores são aceitos; mostrar `message` no campo de e-mail), 400 `EMAIL_ALIAS_NOT_ALLOWED` (e-mail com `+`); `EMAIL_TAKEN` também vale para outra grafia da mesma caixa (pontos no Gmail); 429 `TOO_MANY_REQUESTS` (10 contas criadas/hora por IP) |
| POST | `/auth/confirm-email` | `{ token }` | `{ message, betaBonus }` — `betaBonus` é `null` ou `{ cash, vipTier, vipEndDate }` quando a confirmação concedeu o bônus do beta aberto (ver abaixo) | token inválido/expirado |
| POST | `/auth/resend-confirmation` | `{ email }` | `{ message }` — sempre a mesma mensagem, nunca revela se o e-mail existe | rate limit 3/hora por e-mail e 20/hora por IP (somado com `forgot-password`) |
| POST | `/auth/login` | `{ username, password }` | `{ accessToken, refreshToken, expiresIn }` | 401 `INVALID_CREDENTIALS`, 403 `ACCOUNT_BANNED`, 403 `EMAIL_NOT_CONFIRMED`; rate limit 5/15min (IP e username) |
| POST | `/auth/refresh-token` | `{ refreshToken }` | `{ accessToken, refreshToken, expiresIn }` — **refresh token é rotativo (uso único)**: o antigo é invalidado, use sempre o novo devolvido | 401 se inválido/revogado/expirado |
| POST | `/auth/logout` | `{ refreshToken }` | `{ message }` | — |
| POST | `/auth/forgot-password` | `{ email }` | `{ message }` — mesma resposta sempre | rate limit 3/hora por e-mail e 20/hora por IP (somado com `resend-confirmation`) |
| POST | `/auth/reset-password` | `{ token, password }` | `{ message }` | token de uso único, TTL 1h |
| POST | `/auth/change-password` 🔒 | `{ currentPassword, newPassword }` | `{ message }` — **invalida todos os refresh tokens ativos**, é preciso logar de novo | 401 `INVALID_CURRENT_PASSWORD` |

**Bônus de boas-vindas (desde 2026-10-30, substitui o bônus do beta):** toda
conta que confirma o e-mail recebe uma única vez **Mega Vip por 3 dias, sem
Cash**. O campo continua se chamando `betaBonus` por compatibilidade.
Exemplo de resposta do `confirm-email`:
`{ "message": "E-mail confirmado com sucesso.", "betaBonus": { "cash": 0, "vipTier": 3, "vipEndDate": "2026-11-02T15:00:00.000Z" } }`.
Se a conta já estava confirmada, `betaBonus` é `null`.
`vipTier` 3 = Mega Vip: o jogador escolhe o autopick dentro do jogo (Recursos > Autopicker).

`accessToken` expira em 15min (`expiresIn` no formato `"15m"`),
`refreshToken` em 7 dias. Front-end precisa implementar o fluxo de
refresh automático (ex: interceptor que tenta `/auth/refresh-token` no
primeiro 401 e refaz a request original).

---

## Campanhas (links `/bonus/<codigo>`)

| Método | Rota | Body | Resposta | Erros |
|---|---|---|---|---|
| POST | `/campaigns/visit` | `{ code, visitorId }` — `code` `[a-z0-9_-]{2,30}` (normalizado para minúsculo), `visitorId` UUID gerado e guardado pelo navegador | `{ recorded }` — `false` se esse navegador já tinha visitado essa campanha | 404 `CAMPAIGN_NOT_FOUND` (campanha não cadastrada), 400 `VALIDATION_ERROR`, 429 (10/min por IP) |

Campanhas são cadastradas direto no banco (`WebCampaigns`). O front chama
`/campaigns/visit` ao abrir `mupro.vip/bonus/<codigo>`, guarda o código (último
clique) e envia `ref` + `visitorId` no `/auth/register`. Detalhes em
`docs/SECTION_13_CAMPAIGN_LINKS.md` do mu-api.

---

## Indicação por cupom — adicionado em 2026-12-29
Regras em `docs/SECTION_16_REFERRALS.md`. O cupom é o mesmo código do link `/bonus/<codigo>`.
Com o sistema desligado (`enabled: false`), nenhum cupom é válido.

| Método | Rota | Auth | Entrada | Resposta |
|---|---|---|---|---|
| GET | `/referrals/config` | — | — | `{ enabled, signupBonusCredits, purchaseBonusPercent, commissionPercent, minPayoutCents }` |
| GET | `/coupons/:code` | — | — | `{ code, valid }`. Rate limit por IP |
| GET | `/shop/coupon/:code` | 🔒 | — | `{ code, bonusPercent }`; `400 COUPON_INVALID`, `400 COUPON_OWN` |
| GET | `/referrals/me` | 🔒 | — | `{ enabled, coupon, stats, influencerRequest }`; `coupon` e `stats` são `null` sem cupom; `influencerRequest` é `null` ou `{ status, reason, createdAt, retryAt }` |
| POST | `/referrals/me/influencer` | 🔒 | `{ channelName, channelUrl, message?, acceptTerms: true }` | **201** `{ status }`; `400 COUPON_REQUIRED`, `403 COUPON_INACTIVE`, `409 ALREADY_INFLUENCER`, `409 REQUEST_EXISTS` (em análise ou recusado há menos de 30 dias) |
| POST | `/referrals/me/coupon` | 🔒 | `{ code }` (3 a 20) | **201** `{ code }`; `400 COUPON_RESERVED`, `400 COUPON_IS_LOGIN`, `409 COUPON_TAKEN`, `409 COUPON_ALREADY_CREATED`, `403 REFERRALS_DISABLED` |
| GET | `/referrals/me/commissions` | 🔒 | `?page&limit&month` (`2026-12`, horário de Brasília) | `{ page, limit, total, totals: { purchases, gold, cents }, items: [{ id, kind, amount, status, createdAt, purchaseCents }] }`; `amount` em gold (`gold`) ou centavos (`pix`); `totals` é do período, sem as canceladas |
| GET, PATCH | `/admin/referrals/settings` | 🔒 admin | campos da configuração | configuração completa |
| GET | `/admin/referrals/coupons` | 🔒 admin | `?page&limit&search&kind` | lista com o funil de cada cupom |
| POST | `/admin/referrals/coupons` | 🔒 admin | `{ code, name, ownerAccount?, kind?, commissionPercent? }` | **201** `{ code }`; `404 OWNER_NOT_FOUND` |
| PATCH | `/admin/referrals/coupons/:code` | 🔒 admin | `{ name?, ownerAccount?, kind?, commissionPercent?, active? }` | `{ message }` |
| GET | `/admin/referrals/alerts` | 🔒 admin | — | `{ signupIps, sharedIps }` |
| GET | `/admin/referrals/payouts/pending` | 🔒 admin | — | `{ month, minPayoutCents, owners: [{ ownerAccount, code, name, dueCents, duePurchases, openCents }] }`; `month` é o último mês fechado (Brasília), `dueCents` vai até ele e `openCents` é do mês em curso |
| GET | `/admin/referrals/payouts` | 🔒 admin | `?page&limit` | histórico: `{ id, ownerAccount, amountCents, purchases, month, note, paidBy, paidAt }` |
| POST | `/admin/referrals/payouts` | 🔒 admin | `{ ownerAccount, amountCents, month, note? }`, com o valor visto na tela | **201** `{ id, purchases }`; `409 PAYOUT_CHANGED` (valor mudou ou já pago), `400 PAYOUT_BELOW_MIN`, `400 MONTH_NOT_CLOSED` |
| GET | `/admin/referrals/commissions` | 🔒 admin | `?owner&page&limit` | comissões em reais do dono, com `buyerAccount` e `cancelReason` |
| POST | `/admin/referrals/commissions/:id/cancel` | 🔒 admin | `{ reason }` | `{ message }`; `409 COMMISSION_NOT_PENDING` |
| GET | `/admin/referrals/requests` | 🔒 admin | `?status&page&limit` (`status` padrão `pending`) | pedidos com `accountId`, `email`, `code`, `signups`, `purchases`, canal, mensagem e resposta |
| POST | `/admin/referrals/requests/:id/approve` | 🔒 admin | `{ commissionPercent? }` (`null` = padrão) | `{ message }`; o cupom vira influenciador, com o mesmo código; `409 REQUEST_NOT_PENDING`, `409 COUPON_REQUIRED` |
| POST | `/admin/referrals/requests/:id/reject` | 🔒 admin | `{ reason? }`, mostrado ao jogador | `{ message }`; `409 REQUEST_NOT_PENDING` |

- `POST /shop/purchase` aceita `coupon` em `credit:*` sem `gift` (`400 COUPON_NOT_SUPPORTED` nos outros casos). A cobrança
  e `GET /shop/charges/:txid` trazem `bonusCredits`, creditado além de `creditsAmount`.
- `POST /auth/confirm-email`: `betaBonus.cash` traz o gold do cupom usado no cadastro.

## Conta (`/account`) — todas exigem 🔒

| Método | Rota | Query/Body | Resposta |
|---|---|---|---|
| GET | `/account/me` | — | `{ username, displayName, email, role, emailConfirmed, cash, vip, vipStartDate, vipEndDate, createdAt }` |
| PATCH | `/account/me` | `{ displayName }` (obrigatório, max 10) | `{ message }` |
| GET | `/account/characters` | — | `{ characters: [...] }` — mesmos campos do perfil de personagem completo (ver abaixo), sem filtro de privacidade (é o dono) |
| GET | `/account/security-log` | `?page&limit` (limit máx 100) | `{ page, limit, total, items }` — histórico de login/troca de senha/etc |
| GET | `/account/autopick` | — | `{ items: [{ itemGroup, itemIndex, itemLevel, name }] }` — seleção salva de autopick VIP. Retorna o que já foi salvo **mesmo que a conta não seja Mega Vip agora** (não limpa em downgrade/expiração) |
| PUT | `/account/autopick` | — | **410** `AUTOPICK_IN_GAME` desde 2026-12-21: a seleção é feita dentro do jogo (janela Recursos > Autopicker, GameServer `/pick set`, que grava `MEMB_AUTOPICK_ITEMS` e troca a lista na hora). Nada é gravado pela API.

Lista fechada de itens selecionáveis pro autopick (Mega Vip) — o
front-end deve mostrar os `name` abaixo como opções fixas, marcando as
combinações `itemGroup:itemIndex:itemLevel` já presentes em
`GET /account/autopick`:

| name | itemGroup | itemIndex | itemLevel |
|---|---|---|---|
| Horn of Uniria | 13 | 2 | 0 |
| Imp | 13 | 1 | 0 |
| Jewel of Chaos | 12 | 15 | 0 |
| Jewel of Soul | 14 | 14 | 0 |
| Jewel of Bless | 14 | 13 | 0 |
| Jewel of Life | 14 | 16 | 0 |
| Box of Kundun +1 | 14 | 11 | 8 |
| Box of Kundun +2 | 14 | 11 | 9 |
| Box of Kundun +3 | 14 | 11 | 10 |
| Box of Kundun +4 | 14 | 11 | 11 |
| Box of Kundun +5 | 14 | 11 | 12 |
| Loch's Feather | 13 | 14 | 0 |
| Jewel of Creation | 14 | 22 | 0 |
| Spirit of Dark Horse | 13 | 31 | 0 |
| Spirit of Dark Raven | 13 | 31 | 1 |

O Super Vip (tier 2) tem autopick **fixo** (Jewel of Soul + Jewel of
Bless). Desde 2026-12-21 a lista vale pelo arquivo `FT/AutoPick.txt` do
GameServer (coluna SUPER), não pelas linhas gravadas na compra, e a lista
permitida do Mega Vip também é a desse arquivo (este JSON ficou só para o GET).

---

## Personagens (`/characters`) — públicas, sem auth

| Método | Rota | Query/Params | Resposta |
|---|---|---|---|
| GET | `/characters/ranking` | `?period(total\|char\|month\|week\|day, padrão total)&previous(bool)&limit(1-30, padrão 10)&classCode` | `{ period, previous, periodStart, periodEnd, page: 1, limit, total, items: [{ rank, name, level, classCode, resets }] }` — **no máximo o top 30** (desde 2026-12-02). `total` = total histórico desde o wipe (`ResetsMonth`); `char` = resets atuais do personagem (`Resets`, máx. 200), mesmo desempate do total; `day`/`week`/`month` = resets feitos no período (tabela `ResetDiario`), semana de segunda a domingo, dia em horário de Brasília. `previous=true` = ontem / semana passada / mês passado (não vale para `total` nem `char`, dá 400). `periodStart`/`periodEnd` = `YYYY-MM-DD` inclusivos (null no total e no char); o período fecha em `periodEnd` + 1 às 00:00 de Brasília. Empate no período: quem chegou primeiro ao número. `page` é ignorado e `limit` de 31 a 100 vira 30 (acima de 100 é 400). Cache ~180s (período atual) / 1h (anterior). Personagens ocultos (`HideFromRanking`) não aparecem. Sem build/experiência/PvP. |
| GET | `/characters/ranking/mr` | `?classCode` | `{ items: [{ rank, name, level, classCode, masterResets }] }` — ranking de MR, top 30. 1 MR = 1 troca de resets por Jewel of Excellent no Time Collector, contada desde o wipe de 2026-11-26 (tabela `TimeCollectorLog`, migration 0022). Sem período. Empate: quem chegou primeiro ao número. Quem nunca trocou e personagens ocultos (`HideFromRanking`) não aparecem. `rank` vem como string. Cache ~180s. |

**Filtro `classCode` = raça inteira.** O ranking interpreta `classCode`
como a raça: `?classCode=0` devolve Dark Wizard (0), Soul Master (1) e
Grand Master (3) juntos. Internamente usa `classCode & 0xF0` (base da
raça, múltiplo de 16) e filtra `Class` na faixa `[base, base+16)`.
Qualquer código da raça funciona (`?classCode=3` = `?classCode=0`), mas
o esperado é mandar a base: 0 DW, 16 DK, 32 Elf, 48 MG, 64 DL, 80 Summoner.
Não aceita lista de códigos.

`classCode` é o `tinyint` cru da coluna `Class` — **não decodificado**
para nome de classe (ex: "Dark Knight"). Se precisar exibir nome, o
front-end precisa da tabela de mapeamento (não existe no backend ainda).

Não existe `GET /characters/:name/inventory` (decisão: site não mostra
inventário).

### Ranking PvP (`/pvp`)

| Método | Rota | Query | Resposta |
|---|---|---|---|
| GET | `/pvp/ranking` | `?previous(bool)` | `{ previous, periodStart, periodEnd, items: [{ rank, name, classCode, wins }] }` — público, top 30 do evento PvP por faixa de reset no mês corrente (ou no anterior com `previous=true`). 1 vitória = 1 partida vencida (finalizada, inclusive W.O.), contada pelo mês do fim; empate = última vitória mais antiga, depois o nome. Lê as views `vw_PvPRankingMes`/`vw_PvPRankingMesAnterior` (script `sql/2026-12-17_pvp_evento.sql` do GameServer + migration 0021). `rank` vem como string. Nunca expõe a conta. Cache ~180s (mês corrente) / 1h (anterior). `HideFromRanking` fica de fora. |

---

## Loja / Créditos (`/shop`)

| Método | Rota | Auth | Body/Query | Resposta |
|---|---|---|---|---|
| GET | `/shop/items` | não | — | `{ items: [...] }` — catálogo único misturando pacotes de crédito, itens resgatáveis e **pacotes de itens (bundles)**, diferenciados por `kind` |
| GET | `/shop/items/:id` | não | `id` = `credit:<n>`, `item:<n>` ou `bundle:<n>` | uma entrada do catálogo, 404 se inativo/inexistente |
| POST | `/shop/purchase` | 🔒 | `{ catalogId, gift? }` — mesmo body pra todo tipo de compra, nenhuma recebe `characterName`; `gift: true` só com `credit:*` (ver "Gold de presente") | ver abaixo |
| GET | `/shop/credits` | 🔒 | — | `{ cash }` |
| GET | `/shop/history` | 🔒 | `?page&limit` | `{ page, limit, total, items }` — unifica compras de crédito (`credit_purchase`) + compras de presente (`gift_purchase`) — só cobranças PIX com status `paid` + resgates de item + resgates de pacote + compras de VIP (`vip_purchase`) + resgates de chave de presente (`gift_redemption`, `reference` = 4 últimos caracteres da chave) |
| GET | `/shop/charges/:txid` | 🔒 | — | status de uma cobrança Pix **da própria conta** (ver "Gold de presente"). 404 se não existe ou é de outra conta |
| GET | `/shop/gift-codes` | 🔒 | `?page&limit` | `{ page, limit, total, items }` — chaves de presente compradas pela conta |
| POST | `/shop/gift-codes/redeem` | 🔒 | `{ code }` | `{ type: "gift_code_redeemed", creditsAmount }` |

**`catalogId`** sempre no formato `"credit:<id>"` (pacote Pix→Cash),
`"item:<id>"` (item avulso resgatável, gasta Cash), `"bundle:<id>"`
(pacote — vários itens do catálogo entregues juntos por um preço único)
ou `"vip:<id>"` (plano VIP, gasta Cash). O front-end deve usar esse
`catalogId` exatamente como veio de `/shop/items` — não montar na mão.
**Nenhum tipo de compra recebe `characterName`** — resgate de item/pacote
vai pro baú da conta (warehouse), não pro personagem (mudou em
2026-09-17, ver abaixo).

Uma entrada `kind: "vip_plan"` de `/shop/items` traz `{ tier, priceCredits, durationDays }`
(`tier`: 1 = Vip, 2 = Super Vip, 3 = Mega Vip; `durationDays` sempre 30
hoje, mas trate como dinâmico). Catálogo sempre tem exatamente 3 planos
ativos por padrão (um por tier) — admin só edita preço/ativo, não
cria/remove planos.

Uma entrada `kind: "item_bundle"` de `/shop/items` traz
`items: [{ name, quantity }]` com o conteúdo do pacote, pra mostrar pro
comprador o que ele está levando (ex: `[{ name: "Jewel Pack", quantity: 10 }, { name: "Kundun Box", quantity: 10 }]`).

Resposta de `POST /shop/purchase`:
- Se `catalogId` é `credit:*` → **201** `{ type: "pix_charge", txid, pixCopiaECola, qrCodeImage, amountCents, creditsAmount, gift }`. O front-end mostra o QR code / copia-e-cola Pix; o crédito de `cash` (ou a liberação da chave, se `gift`) só acontece depois, via webhook confirmado pela Efí (assíncrono — o front-end faz polling em `GET /shop/charges/:txid` até `status === "paid"`, não há WebSocket/push). `gift: true` com outro tipo de `catalogId` → **400** `GIFT_NOT_SUPPORTED`.
- Se `catalogId` é `item:*` → **201** `{ type: "item_redeemed", item, slot }` — `slot` é uma posição no **baú da conta** (warehouse), 0 a 119, não mais na mochila do personagem. Erros: 402 `INSUFFICIENT_CREDITS`, 404 se item não existe/inativo, 409 `CHARACTER_ONLINE` se a conta está logada no jogo neste momento, 409 `WAREHOUSE_CHANGED` se o baú mudou ou o jogador entrou no jogo durante a compra (Cash devolvido, pode tentar de novo), 409 `WAREHOUSE_FULL` se não há espaço livre de verdade no baú (a checagem entende o tamanho real de cada item já presente — um item 2x2 ocupa 4 células, não 1 — não só conta bytes vazios no array), 409 `WAREHOUSE_UNKNOWN_ITEM` se o baú tiver algum item que não reconhecemos (não sabemos o footprint dele com segurança, então a API recusa em vez de arriscar) — nesses 409 e no 402 o Cash **não é debitado** (checagem acontece antes do débito, front-end não precisa se preocupar com estorno aqui). Se a conta nunca abriu o baú no jogo, a API cria a linha automaticamente (não é erro).
- Se `catalogId` é `bundle:*` → **201** `{ type: "bundle_redeemed", bundle, slots: [...] }` — um slot do baú por unidade de cada item do pacote. Mesmos erros do resgate de item avulso (402/404/409 `CHARACTER_ONLINE`/`WAREHOUSE_CHANGED`/`WAREHOUSE_FULL`/`WAREHOUSE_UNKNOWN_ITEM`, o `WAREHOUSE_FULL` aqui é quando não há espaço pra **todos** os itens do pacote de uma vez); em nenhum desses casos o Cash é debitado.
- Se `catalogId` é `vip:*` → **sem** `characterName`. **201** `{ type: "vip_purchased", tier, vipStartDate, vipEndDate }`. Erros: 402 `INSUFFICIENT_CREDITS`, 404 se o plano não existe/está inativo. A tier sempre passa a ser a do plano comprado (dá pra trocar de tier "no meio" da validade). Regra de soma de dias (mudou em 2026-09-17, ver abaixo): **upgrade não soma, renovação/downgrade soma**. Comprar Super Vip (tier 2) grava automaticamente o autopick fixo (Jewel of Soul + Jewel of Bless) — ver seção `/account/autopick` acima.

  **Regra de validade (`vipStartDate`/`vipEndDate`) — vale igual pra `/shop/purchase` (`vip:*`) e `POST /admin/accounts/:id/vip`:**
  - Sem VIP ativo no momento da compra (expirado ou nunca teve): conta a partir de agora — `vipStartDate = agora`, `vipEndDate = agora + duração do plano`.
  - **Upgrade** (tier comprada **maior** que a tier ativa agora): **reseta**, não soma — `vipStartDate = agora`, `vipEndDate = agora + duração do novo plano`. Os dias restantes do plano anterior (mais barato) são **descartados**, não creditados.
  - **Renovação** (mesma tier) ou **downgrade** (tier comprada **menor** que a ativa): **soma** a duração do plano à validade atual — `vipStartDate` não muda, `vipEndDate = vipEndDate atual + duração do plano comprado`.
  - Front-end: ao exibir o resultado de uma compra de VIP, não presuma mais "sempre soma X dias" — leia `vipEndDate` da resposta e compare com o valor anterior pra saber se foi upgrade (resetou) ou renovação/downgrade (somou); se for útil pra UX, mostre um aviso antes da confirmação de compra quando a tier escolhida for maior que a atual, avisando que os dias restantes do plano atual serão perdidos.
- Rate limit: 1 compra a cada 3s por conta (evita clique duplicado).

`GET /shop/payment/webhook/:secret` **não é para o front-end** — é
chamado pela Efí diretamente.

### Gold de presente (chaves) — adicionado em 2026-10-08

Só pacotes de gold (`credit:*`). Quem compra paga o Pix e recebe uma
**chave** (`MUPRO-XXXX-XXXX-XXXX-XXXX`) em vez do gold; qualquer conta
logada (inclusive a do próprio comprador) resgata a chave e recebe o gold.
Chave não expira e só pode ser resgatada uma vez.

1. `POST /shop/purchase { catalogId: "credit:3", gift: true }` → 201
   `{ type: "pix_charge", ..., gift: true }`. **A chave não vem aqui** —
   só existe para o usuário depois do pagamento.
2. Polling em `GET /shop/charges/:txid` (vale também para compra normal):
   ```json
   { "txid": "...", "status": "pending", "gift": true, "amountCents": 1000,
     "creditsAmount": 1000, "createdAt": "...", "paidAt": null, "giftCode": null }
   ```
   Depois do pagamento: `"status": "paid"` e, se `gift`,
   `"giftCode": { "code": "MUPRO-ABCD-EFGH-JKMN-PQRS", "status": "available" }`.
   Compra normal paga: `status: "paid"`, `giftCode: null` (aí atualizar o saldo).
   `status` da cobrança: `pending` | `paid` | `expired` | `failed`.
3. A chave também é enviada por e-mail ao comprador e fica listada em
   `GET /shop/gift-codes`:
   ```json
   { "page": 1, "limit": 20, "total": 2, "items": [
     { "id": 5, "code": null, "creditsAmount": 1000, "status": "awaiting_payment",
       "createdAt": "...", "paidAt": null, "redeemedAt": null },
     { "id": 4, "code": "MUPRO-ABCD-EFGH-JKMN-PQRS", "creditsAmount": 500, "status": "redeemed",
       "createdAt": "...", "paidAt": "...", "redeemedAt": "..." } ] }
   ```
   `status`: `awaiting_payment` (Pix ainda não pago — `code` vem `null`;
   some da lista quando a cobrança expira), `available`, `redeemed`,
   `cancelled` (cancelada pelo admin). **Não** informa quem resgatou.
4. `POST /shop/gift-codes/redeem { code }` — aceita maiúsculas/minúsculas,
   espaços e com/sem o prefixo `MUPRO-`. 200
   `{ type: "gift_code_redeemed", creditsAmount }` (o gold já está no saldo;
   atualizar o usuário). Erros: **404** `GIFT_CODE_INVALID` (inexistente,
   não paga ou cancelada — mesma resposta), **409**
   `GIFT_CODE_ALREADY_REDEEMED`, **429** `TOO_MANY_REQUESTS` (10 tentativas
   **com erro** por hora, por conta e por IP; resgates certos não contam).

---

## Mercado entre jogadores (`/market`) — adicionado em 2026-11-24

Jogador **offline** anuncia um item do baú por gold (`cash`). O item sai do
baú e fica no mercado; quem compra paga em gold e recebe o item no baú que
escolher. O vendedor recebe o preço menos **10%** de taxa. Regras completas:
`docs/SECTION_14_MARKET.md`.

**Liberação:** enquanto `MARKET_ENABLED=false` no backend, só as contas de
teste (`MARKET_TESTERS`) usam o mercado; as outras recebem **403**
`MARKET_DISABLED` em todas as rotas abaixo, exceto `/market/catalog`. O
front pode esconder o menu do mercado ao receber esse erro.

| Método | Rota | Auth | Body/Query | Resposta |
|---|---|---|---|---|
| GET | `/market/catalog` | não | — | `{ categories, classes, items, rules }` (ver abaixo) |
| GET | `/market/unlock` | 🔒 | — | `{ minResets, resets, unlocked }` — trava por resets (`MARKET_MIN_RESETS`). Travada, a conta recebe `403 MARKET_LOCKED` ao anunciar, comprar e renovar; ver e retirar itens é livre |
| GET | `/market/vaults` | 🔒 | — | `{ online, vaultsAvailable, listings: { active, limit }, vaults }` |
| GET | `/market/listings` | 🔒 | filtros abaixo + `?sort&page&limit` | `{ page, limit, total, listings }` — só anúncios ativos e não expirados |
| GET | `/market/listings/:id` | 🔒 | — | um anúncio + `mine` (bool). 404 se vendido, retirado ou expirado |
| POST | `/market/listings` | 🔒 | `{ vaultId, slot, price }` | **201** `{ id, price, item }` |
| POST | `/market/listings/:id/buy` | 🔒 | `{ vaultId }` (baú de destino) | `{ id, price, item, vaultId, slot }` |
| POST | `/market/listings/:id/return` | 🔒 | `{ vaultId }` (baú de destino) | `{ id, vaultId, slot }` — cancela um anúncio ativo ou resgata um expirado |
| POST | `/market/listings/:id/renew` | 🔒 | — | `{ id, expiresAt }` — só anúncio **seu** e **já expirado**; vale mais 7 dias |
| GET | `/market/my/listings` | 🔒 | `?state&page&limit` (`state`: `active`, `expired`, `sold`, `returned`) | `{ page, limit, total, listings }` |
| GET | `/market/my/purchases` | 🔒 | `?page&limit` | `{ page, limit, total, purchases }` |
| GET | `/admin/market/repeated-serials` | 🔒 admin | — | `{ serials }` (ver abaixo) |

**`/market/catalog`** (para montar os filtros):
- `categories: [{ id, label, group }]`. `id` é um de `sword, axe, mace, scepter, spear, bow, crossbow, staff, shield, helm, armor, pants, gloves, boots, ring, pendant, wing, feather, jewel` (`feather` = "Penas", grupo `wing`, desde 2026-12-15). `group` agrupa no menu: `weapon`, `shield`, `set`, `accessory`, `wing`, `jewel`.
- `classes: [{ id, label }]`, com `id` em `dw, dk, elf, mg, dl`.
- `items: [{ group, index, name, category, width, height, classes, image, excellentRequired, levels, packQuantities }]`: os 242 itens que podem ser vendidos. Sets = mesmo `index` nos grupos 7 a 11 (ex.: Dragon = `index` 1). Joias (`category: "jewel"`, desde 2026-11-27): Jewel of Excellent (`14:84`) e Jewel of Reset (`14:92`), com `classes: []` (não são equipamento: não aparecem no filtro de classe) e `item.excellent: []`, `additionalOptionText: null`.
- Desde 2026-12-15: asas de 2º nível (`12:3` a `12:6`) e Cape of Lord (`13:30`, categoria `wing`, classe `dl`); packs de joias (`category: "jewel"`) Pack of Jewel of Bless (`12:30`), Soul (`12:31`) e Life (`14:90`), com `packQuantities: [10, 20, 30]` (quantidade pelo level +0/+1/+2; level acima de +2 não pode ser vendido); pena (`13:14`, `category: "feather"`), com `levels: { "1": { name: "Crest of Monarch", image } }` (a +1 é a Crest; acima de +1 não pode ser vendida). `levels` e `packQuantities` são `null` nos demais itens.
- `rules: { minPrice: 3, maxPrice: 10000, feePercent: 10, minFee: 1, listingLimit: 10, listingDays: 7 }`. A taxa é `feePercent`% do preço **arredondado para cima**, nunca menos que `minFee`: o vendedor recebe `floor(price * 0.9)` (ex.: 3 → recebe 2, taxa 1; 10 → 9 e 1; 11 → 9 e 2). Use as `rules` em vez de números fixos no front.

**`image`** é o caminho relativo dentro do pacote de imagens do mercado (ex.: `"Helm/Dragon Helm.jpg"`, `"Capas e Asas/Wing of Satan.jpg"`). As imagens (92x119 JPG) vêm de `docs/imgs_shop/` do backend; o front serve como arquivos estáticos e monta a URL. O caminho tem espaços, então use `encodeURI`.

**Objeto `item`** (em baús, anúncios e históricos):
`{ name, group, index, category, width, height, classes, image, level, quantity, skill, luck, additionalOption, additionalOptionText, excellentCount, excellent: [texto...], durability }`.
`additionalOptionText` e os textos de `excellent` já vêm em português (ex.: `"Defesa adicional +20"`, `"Vida máxima +4%"`). Exiba como `Nome +level`, **exceto** quando `quantity` não for `null` (pack de joias: exiba a quantidade, não o level).
`name` e `image` já vêm pelo level (pena +1 = `"Crest of Monarch"`). Asas de 2º nível e Cape of Lord trazem as opções extras em `excellent` (ex.: `"Vida máxima +50 +5 por nível"`, `"Comando +10 +5 por nível"` só na capa) e o tipo certo da opção adicional (dano, dano de magia ou recuperação de vida).

**`/market/vaults`**:
- `vaults: [{ vaultId, active, items: [{ slot, x, y, sellable, notSellableReason, item }] }]`, um por baú (ativo e guardados, em ordem de número). `active: true` = o baú em uso no jogo. Um baú guardado nunca usado vem com `items: []`.
- `sellable: false` vem com `notSellableReason` pronto para mostrar (ex.: "Só a versão excelente deste item pode ser vendida no mercado.").
- `online: true` = a conta está no jogo: avise que é preciso sair do jogo (e esperar 2 minutos) antes de anunciar, comprar ou retirar.
- `vaultsAvailable: false` = a conta tem baú duplicado e não pode usar o mercado (mostre "abra um ticket").
- `listings: { active, limit }` = quantos anúncios a conta tem (inclui expirados não resgatados) e o máximo (10).

**Filtros de `/market/listings`** (todos opcionais, combináveis):
- `category`: uma ou várias separadas por vírgula (`category=helm,armor`).
- `class`: um de `dw, dk, elf, mg, dl`, para itens que a classe usa.
- `group` + `index`: um item específico. Só `index` com `category=helm,armor,...` = um set inteiro.
- `minLevel` (0-15), `minExc` (nº mínimo de opções excelentes, 0-6), `skill=true`, `luck=true`, `minPrice`, `maxPrice`.
- `q`: texto no nome do item.
- `sort`: `newest` (padrão), `price_asc`, `price_desc`, `level_desc`, `exc_desc`. `limit` máximo 50.
- Cada anúncio: `{ id, price, createdAt, expiresAt, item }`. **Anônimo**: não vem nome do vendedor.

**`/market/my/listings`**: cada anúncio traz também `state` (`active`, `expired`, `sold` ou `returned`), `closedAt`, `sourceVault` e `destVault`. Quando `sold`, traz também `received` (gold recebido) e `fee`. **Nunca** traz quem comprou. Anúncios ativos vêm primeiro.
- Botões: `active` → "Cancelar" (`/return`); `expired` → "Resgatar" (`/return`) e "Renovar" (`/renew`).

**`/market/my/purchases`**: cada compra traz `boughtAt` e `destVault`. **Nunca** traz quem vendeu.

**Escolha do baú de destino** (`/buy` e `/return`): mostre os baús de `/market/vaults`. A API acha o primeiro espaço livre do tamanho do item (`width` x `height`) no baú escolhido.

**Erros das ações** (formato padrão `{ error: { code, message } }`, mensagens prontas para mostrar):

| HTTP | `code` | Quando |
|---|---|---|
| 409 | `ACCOUNT_ONLINE` | conta logada no jogo ou saiu há menos de 2 minutos |
| 409 | `VAULT_CHANGED` | o baú mudou durante a operação (raro); nada mudou, pode tentar de novo |
| 503 | `MARKET_BUSY` | o banco estava ocupado com o jogo; nada mudou, tente de novo em alguns segundos |
| 404 | `VAULT_NOT_FOUND` | `vaultId` não é um baú da conta |
| 409 | `VAULT_NOT_AVAILABLE` | baú duplicado ou indisponível; abrir ticket |
| 422 | `ITEM_NOT_SELLABLE` | slot vazio ou item que não pode ser vendido |
| 409 | `LISTING_LIMIT` | já tem 10 anúncios |
| 409 | `LISTING_UNAVAILABLE` | anúncio vendido, retirado, expirado ou (no `/return`) não é seu |
| 409 | `OWN_LISTING` | tentou comprar o próprio anúncio |
| 409 | `WAREHOUSE_FULL` | não cabe no baú escolhido; o gold **não** é debitado |
| 409 | `WAREHOUSE_UNKNOWN_ITEM` | o baú tem um item que a API não reconhece; recusa para não arriscar |
| 402 | `INSUFFICIENT_CREDITS` | gold insuficiente |
| 409 | `LISTING_NOT_RENEWABLE` | renovar algo que não é seu ou que ainda não expirou |
| 400 | `VALIDATION_ERROR` | preço fora de 10 a 10.000, slot fora de 0 a 119 etc. |

Em todos os erros, nada muda: nem o gold nem o item. Rate limit: uma ação (anunciar, comprar, retirar ou renovar) a cada 3s por conta.

**`/admin/market/repeated-serials`**: `serials: [{ serial, listings, activeCount, sellers, lastListedAt, entries: [{ id, itemName, sellerAccount, buyerAccount, price, state, createdAt, closedAt }] }]`. Lista os itens com o mesmo serial em mais de um anúncio. `activeCount > 1` = o mesmo item anunciado duas vezes ao mesmo tempo, suspeita de item duplicado: destaque em vermelho. Revenda e anúncio de novo depois de retirar também repetem o serial, e isso é normal. Mostra no máximo 100 seriais.

---

## Campanha de story no Instagram (`/account/instagram`) — adicionado em 2026-11-25

O jogador vincula o Instagram mandando um **código no Direct do @muproserver**.
Depois posta um story marcando o perfil e recebe **40 gold** automaticamente
(uma vez por Instagram **e** uma vez por conta do site, para sempre; mudou em 2026-11-25). O Instagram precisa ter pelo menos **50
seguidores** e estar **público na hora de postar** (story de conta privada não
chega ao @muproserver, limitação do Instagram). Um story postado **até 7 dias antes** do vínculo é premiado no
momento do vínculo. As respostas (vinculado, gold creditado, poucos seguidores
etc.) chegam ao jogador **no próprio Direct**. O site só mostra o status.
Valores (40, 50, 7, @) vêm sempre de `GET /account/instagram`, nunca fixos no front.

| Método | Rota | Body | Resposta | Erros |
|---|---|---|---|---|
| GET | `/instagram/campaign` (pública) | — | `{ enabled, instagramHandle, rewardCash, minFollowers, retroactiveDays }`, para o hotsite sem login. `enabled` é o liga/desliga geral; conta de teste logada deve usar `campaignEnabled` do `/account/instagram` | — |
| GET | `/account/instagram` 🔒 | — | status (abaixo) | — |
| POST | `/account/instagram/link-code` 🔒 | — | **201** `{ code, expiresAt, instagramHandle }`. Gerar outro invalida o anterior. Vale 30 min | 403 `CAMPAIGN_DISABLED`, 429 (5 a cada 10 min) |
| DELETE | `/account/instagram` 🔒 | — | `{ message }` | 404 `INSTAGRAM_NOT_LINKED` |

Resposta do `GET /account/instagram`:
```json
{
  "campaignEnabled": true,
  "instagramHandle": "muproserver",
  "rewardCash": 40,
  "minFollowers": 50,
  "retroactiveDays": 7,
  "link": { "igUsername": "fulano", "linkedAt": "2026-11-25T15:00:00.000Z" },
  "reward": { "amount": 40, "createdAt": "2026-11-25T15:05:00.000Z", "toThisAccount": true },
  "accountReward": { "amount": 40, "createdAt": "2026-11-25T15:05:00.000Z", "igUsername": "fulano" },
  "lastMention": { "status": "rewarded", "followerCount": 152, "createdAt": "2026-11-25T15:05:00.000Z" }
}
```
- `campaignEnabled: false` → esconda o card ou mostre "campanha encerrada".
  `link-code` responde 403. Contas de teste veem `true` mesmo com a campanha
  desligada.
- `link: null` → não vinculado (`reward` e `lastMention` também `null`).
  `link.igUsername` fica `null` até o primeiro story chegar (o @ é consultado
  na Meta só nessa hora, para economizar chamadas). Mostre "Instagram vinculado" sem o @.
- `reward` → este Instagram já foi premiado. `toThisAccount: false` = o prêmio
  foi para outra conta do jogo (o Instagram foi vinculado lá antes).
- `accountReward` → esta **conta do site** já ganhou o prêmio (com o Instagram
  `igUsername`). Vem mesmo sem vínculo. Com ele preenchido, não adianta
  vincular outro Instagram: mostre "você já ganhou" em vez do fluxo de vínculo.
- `lastMention.status`: `rewarded` (ganhou), `already_rewarded` (este Instagram já tinha
  ganhado antes), `account_rewarded` (a conta do site já ganhou com outro Instagram), `low_followers` (menos de `minFollowers`, pode postar outro
  story quando chegar lá), `unlinked` (postou antes de vincular), `disabled`,
  `profile_error`/`received` (em processamento, a Meta reenvia).
- O vínculo acontece fora do site (no Direct): depois de gerar o código, faça
  polling de `GET /account/instagram` (ex.: a cada 5s enquanto o código estiver
  na tela) até `link` deixar de ser `null`.
- O jogador pode mandar o código com texto em volta ("meu código MUPRO-AB12CD"),
  e o formato aceita minúsculas e espaço no lugar do hífen.

## Suporte / Tickets (`/support`) — todas exigem 🔒

| Método | Rota | Body/Query | Resposta |
|---|---|---|---|
| POST | `/support/tickets` | `{ subject(máx 200), message(máx 4000) }` | 201 `{ id, subject, status: "open" }`. Rate limit 5/hora |
| GET | `/support/tickets` | `?page&limit&status(open\|closed)` | `{ page, limit, total, items }` — player vê só os próprios (todos os status por padrão); staff/admin veem todos, mas **sem `status`, encerrados ficam escondidos** — usar `?status=closed` pra ver |
| GET | `/support/tickets/:id` | — | ticket + `{ replies: [{ ..., authorRole }] }`. **404 (não 403)** se não for o dono e não for staff/admin |
| POST | `/support/tickets/:id/reply` | `{ message(máx 4000) }` | 201 `{ message }`. Mesma regra de acesso do GET |
| POST | `/support/tickets/:id/close` | — | 200 `{ message }`. Mesma regra de acesso do GET. **409** se já estiver encerrado |

---

## Administração (`/admin`) — todas exigem 🔒 + role `admin` (staff = 403)

| Método | Rota | Body/Query | Resposta |
|---|---|---|---|
| GET | `/admin/accounts` | `?page&limit&search&banned(bool)` | `{ page, limit, total, items }` — item: `{ id, username, displayName, email, emailConfirmed, banned, cash, vip, createdAt, role }`. `id` = `username` (MEMB_INFO não tem PK numérica própria — memb___id é a chave real, e é o mesmo valor esperado em `:id` nas rotas de ban/unban abaixo). `role` é derivado (`player`/`staff`/`admin`) das listas fixas do `.env`, não é coluna |
| POST | `/admin/accounts/:id/ban` | — | `{ message }` — também revoga todos os refresh tokens da conta. `:id` é o username |
| POST | `/admin/accounts/:id/unban` | — | `{ message }` |
| POST | `/admin/accounts/:id/vip` | `{ tier(0-3), days }` — `days` obrigatório se `tier > 0`, proibido se `tier === 0` | `{ message, vip, vipStartDate, vipEndDate }`. `tier > 0`: concede/estende (mesma regra de soma de dias da compra normal). `tier === 0`: revoga imediatamente (`VipEndDate = agora`) |
| GET | `/admin/logs` | `?page&limit&accountId&eventType` | `{ page, limit, total, items }` — `WebAuditLog` completo, incluindo `id` (PK própria da tabela) |
| GET/POST | `/admin/shop/items` | POST: `{ name, description?, priceCredits, itemGroup, itemIndex, itemLevel?, quantity?, active? }` | GET `{ items }`; POST 201 `{ id }` |
| PATCH/DELETE | `/admin/shop/items/:id` | PATCH: qualquer subconjunto dos campos acima | `{ message }`. DELETE é soft-delete (`active=false`) |
| GET/POST | `/admin/shop/bundles` | POST: `{ name, description?, priceCredits, active?, items: [{ shopItemId, quantity? }] }` (`items` não pode ser vazio) | GET `{ items }` — cada item traz `items: [{ shopItemId, itemName, quantity }]`; POST 201 `{ id }` |
| PATCH/DELETE | `/admin/shop/bundles/:id` | PATCH: qualquer subconjunto dos campos acima — **se `items` vier, substitui a lista inteira**, não faz merge | `{ message }`. DELETE é soft-delete (`active=false`) |
| GET/POST | `/admin/shop/credit-packages` | POST: `{ name, priceCents, creditsAmount, active? }` | igual ao padrão acima |
| PATCH/DELETE | `/admin/shop/credit-packages/:id` | PATCH: subconjunto dos campos | igual ao padrão acima |
| GET | `/admin/shop/vip-plans` | — | `{ items: [{ id, tier, name, priceCredits, durationDays, active, createdAt }] }` — sempre 3 linhas (uma por tier) |
| GET | `/admin/gift-codes` | `?page&limit&code&accountId&status` — `code` aceita o mesmo formato frouxo do resgate; `accountId` casa com comprador **ou** quem resgatou | `{ page, limit, total, items }` — item: `{ id, code, buyerAccountId, creditsAmount, status, txid, amountCents, createdAt, paidAt, redeemedByAccountId, redeemedAt, cancelledBy, cancelledAt }` |
| POST | `/admin/gift-codes/:id/cancel` | — | `{ message }`. Só chave `available`; senão **409** `GIFT_CODE_NOT_CANCELLABLE` (404 se não existe). Não estorna dinheiro — estorno é no painel da Efí |
| PATCH | `/admin/shop/vip-plans/:id` | `{ priceCredits?, active? }` — **só esses 2 campos**, `tier`/`name`/`durationDays` não são editáveis | `{ message }` |
| GET | `/admin/email-campaigns` | — | `{ items }` — um item por campanha disponível, no formato abaixo |
| GET | `/admin/email-campaigns/:key` | — | `{ key, subject, totals: { sent, failed }, pending, job }` — `pending` = quantos receberiam num envio agora; `job` = envio em andamento ou o último desde o restart (`null` se nenhum): `{ status: running\|finished\|cancelled\|aborted, startedBy, startedAt, finishedAt, total, sent, failed, error, cancelRequested }`. 404 se a chave não existe |
| POST | `/admin/email-campaigns/:key/test` | `{ to? }` — sem `to`, vai para o e-mail da conta do admin | `{ message }`. Assunto com `[TESTE]`, não grava envio. **503** `SMTP_NOT_CONFIGURED` / `API_PUBLIC_URL_NOT_CONFIGURED` |
| POST | `/admin/email-campaigns/:key/send` | — | **202** `{ message, job }` — envia em segundo plano só para quem ainda não recebeu. **409** `CAMPAIGN_ALREADY_RUNNING`; mesmos 503 do teste |
| POST | `/admin/email-campaigns/:key/cancel` | — | `{ message }` — para depois do e-mail atual. **409** `CAMPAIGN_NOT_RUNNING` |

`shopItemId` em `/admin/shop/bundles` referencia um item já cadastrado em
`/admin/shop/items` — pra vender só dentro do pacote (não avulso), marque
esse item com `active: false`; ele some do catálogo avulso mas continua
funcionando como componente de um pacote.

---

## Descadastro de e-mails (`/email`) — público, sem auth

| Método | Rota | Query | Resposta |
|---|---|---|---|
| GET | `/email/unsubscribe` | `?email&token` (vêm prontos no link do e-mail) | Página HTML com botão de confirmação. Não descadastra. 400 (HTML) se o token não confere |
| POST | `/email/unsubscribe` | mesma query | Página HTML "Pronto!". Também atende o descadastro com um clique do Gmail/Yahoo (`List-Unsubscribe-Post`) |

Campanhas: ver `docs/SECTION_12_EMAIL_CAMPAIGNS.md`. Campanha disponível hoje: `inauguracao`.

---

## Status do servidor (`/server`) — públicas, sem auth

| Método | Rota | Resposta |
|---|---|---|
| GET | `/server/status` | `{ status: "online", playersOnline: N }`. Cacheado ~15s. Se o SQL Server cair, retorna erro (não um `"offline"` silencioso) |
| GET | `/server/info` | `{ name, season, expRate, dropRate, maxResets, websiteUrl }` — metadados estáticos, podem vir vazios (`""`) se não configurados no `.env` do backend |

---

## Não implementado (fora do escopo desta API)

- Notícias/changelog (`/news`, `/changelog`) — seção pulada por decisão
  do usuário.
- Downloads, Guild, Eventos — removidos do escopo do backend.
- Ranking de guild.
- Inventário de personagem via API pública.

## Fluxo de auth sugerido no front-end

1. Login → guardar `accessToken` (memória/estado, não localStorage se
   puder evitar) e `refreshToken` (httpOnly cookie seria ideal, mas o
   backend hoje devolve os dois no corpo — decisão de storage é do
   front-end).
2. Em cada 401 de uma rota protegida, tentar `/auth/refresh-token` uma
   vez com o refresh guardado; se funcionar, refazer a request original
   com o novo `accessToken`; se falhar, deslogar.
3. Lembrar que refresh token é **rotativo**: sempre substituir o
   guardado pelo novo devolvido, nunca reusar o antigo.
