# Seção 16 — Sistema de indicação (cupons)

> Status: **especificação validada pelo usuário** (2026-12-29). Entrega 1
> (trava do mercado) na main; entrega 2 (cupons) programada, migration `0023`
> **antes** do deploy da API; entrega 3 (influenciadores) pendente.
> Evolui os links de campanha da `SECTION_13_CAMPAIGN_LINKS.md`.

## Resumo
"Use o cupom: ganhe 30 gold no cadastro e 10% a mais em toda compra."

Link (`mupro.vip/bonus/<codigo>`) e cupom são o mesmo código.

## Regras

### Decididas pelo usuário (2026-12-29)
| Situação | Resultado |
|---|---|
| Conta nova sem indicação | 3 dias de Mega Vip ao confirmar o e-mail (como hoje) |
| Conta nova com link ou cupom | 3 dias de Mega Vip + 30 gold, na confirmação do e-mail |
| Compra de gold com cupom (conta nova ou antiga, quantas vezes quiser) | +10% de gold para quem compra |
| Dono do cupom é jogador comum | 10% do pacote em gold, na hora |
| Dono do cupom é influenciador aprovado | 10% do valor em reais, pago por Pix, percentual ajustável por influenciador |
| Mercado | Só para contas com pelo menos um char de 40 resets, novas e antigas |

- Qualquer conta com e-mail confirmado pode criar seu cupom, **sem exigir
  resets**: a comissão só nasce de um Pix pago e o mercado já é travado.
- Conta abaixo de 40 resets pode ver os anúncios do mercado.
- Influenciador: pagamento até o dia 10, com mínimo de R$ 50 (acumula).
- Um código por conta; só o admin troca.
- Conta abaixo de 40 resets não anuncia, não renova e não compra no mercado,
  mas **retira os próprios itens**. Anúncios já ativos seguem até vender ou vencer.

### Complementares (propostas)
- **Valores por pacote** (arredondados para baixo): 90 → 99, 210 → 231,
  340 → 374. A comissão em gold é de 9, 21 e 34; em reais, R$ 1,50, R$ 3,00 e
  R$ 4,50. Tudo é calculado sobre o pacote, sem somar o bônus.
- **Um cupom por compra.** A comissão é do dono do cupom usado naquela compra.
- **Cupom digitado a cada compra** (decidido em 29/12/2026): a loja nunca
  preenche nem guarda o cupom, nem para quem veio por link ou já comprou com
  um. O link `/bonus/` só preenche o campo do cadastro.
- **Cupom próprio não vale** na conta do dono.
- **Presente não aceita cupom:** sem bônus e sem comissão.
- **Valores congelados na criação da cobrança.** Mudar percentual, tipo ou
  desativar o cupom não afeta um Pix já gerado.
- **Um código por conta**, escolhido pelo dono, de 3 a 20 caracteres
  (`a-z 0-9 _ -`). Depois de criado, só o admin altera. Códigos já usados e
  palavras reservadas (`admin`, `mupro`, `suporte` etc.) são recusados. O jogador também não pode
  usar o próprio login (sem diferenciar maiúsculas, `_` e `-`), porque o cupom é público.
- **Virar influenciador mantém o código.** A comissão passa a ser em Pix só
  nas cobranças seguintes.
- **Campanhas atuais de `WebCampaigns`** continuam valendo e passam a dar os
  bônus ao jogador. Sem dono vinculado, não geram comissão.
- **Contas cadastradas antes do lançamento** não recebem os 30 gold, mesmo que
  confirmem o e-mail depois.

## Banco — migration `0023_referrals.sql`
Idempotente e manual, como as anteriores. Nenhuma tabela do gameserver é
alterada. Atenção a `DB_NOTES.md`: collation de `memb___id`, sem `OFFSET/FETCH`
e `RAISERROR` em vez de `THROW`.

**`WebReferralSettings`** (uma linha, editável no admin)
| Coluna | Padrão |
|---|---|
| `Enabled` | 0 (liga no lançamento) |
| `SignupBonusCredits` | 30 |
| `PurchaseBonusPercent` | 10 |
| `DefaultCommissionPercent` | 10 |
| `MinPayoutCents` | 5000 |

**`WebCampaigns`** — colunas novas
- `OwnerAccount VARCHAR(10) NULL`, no máximo um código por conta
- `Kind`: `player` ou `influencer`
- `CommissionPercent TINYINT NULL` (NULL = padrão; limite de 0 a 50)
- `Active BIT` (padrão 1)

Hoje a API só lê esta tabela; passa a precisar de `INSERT` e `UPDATE`.

**`WebInfluencerRequests`** (migration `0025_influencer_requests.sql`) —
`AccountId`, `ChannelName`, `ChannelUrl`, `Message`, `Status` (`pending`,
`approved`, `rejected`), `Reason`, `CreatedAt`, `ReviewedAt`, `ReviewedBy`.
Ser influenciador em si é o `Kind` do cupom.

**`WebAccountReferrals`** — `BonusCredits INT NOT NULL DEFAULT 0`: bônus
prometido no cadastro. Linhas antigas ficam com 0.

**`WebPixCharges`** — `CouponCode`, `BonusCredits` (padrão 0), `CommissionOwner`,
`CommissionKind` (`gold` ou `pix`), `CommissionAmount` (gold ou centavos).

**`WebCommissions`** — uma linha por cobrança paga
- `PixChargeId` **UNIQUE**, `CouponCode`, `OwnerAccount`, `Kind`, `Amount`
- `Status`: `credited` (gold), `pending`, `paid` ou `cancelled` (Pix)
- `PayoutId`, `CancelReason`, `CreatedAt`

**`WebCommissionPayouts`** (migration `0024_commission_payouts.sql`, junto com
`WebCommissions.PayoutId`) — `Id`, `OwnerAccount`, `AmountCents`, `Purchases`,
`PeriodMonth`, `PaidAt`, `PaidBy`, `Note`.

## Fluxos

### Cadastro
1. O formulário ganha o campo "Cupom (opcional)", preenchido pelo link quando
   houver. O texto digitado substitui o do link.
2. `POST /auth/register` continua recebendo `ref`. Cupom inválido **não impede
   o cadastro**; o front valida antes e avisa.
3. A atribuição é gravada com `BonusCredits` = valor atual da configuração.
4. Em `confirmEmail`, o valor lido entra no `bonus.cash` de
   `setEmailConfirmed`, que já grava gold e Mega Vip no mesmo `UPDATE` e só na
   primeira confirmação.

### Compra com cupom
1. `POST /shop/purchase` aceita `coupon` (só em `credit:*` e sem `gift`).
2. Cupom inexistente, inativo ou próprio responde erro **antes** de gerar o
   Pix. O jogador nunca paga achando que terá um bônus que não virá.
3. A cobrança é gravada com bônus e comissão já calculados.
4. `markPaidAndCredit`, na mesma transação que já existe:
   - credita `CreditsAmount + BonusCredits` ao comprador;
   - comissão em gold: credita o dono e grava `WebCommissions` (`credited`);
   - comissão em Pix: grava `WebCommissions` (`pending`).
5. Se a conta do dono não existir mais, a compra é creditada normalmente, a
   comissão é gravada como `cancelled` e o caso vai para o log. **Um problema na
   comissão nunca pode segurar o gold de quem pagou.**
6. Webhook repetido não credita de novo: vale o filtro `Status = 'pending'`
   atual, reforçado pelo `UNIQUE` em `PixChargeId`.

### Pedido para ser influenciador
- No painel, para quem já tem cupom ativo: nome do canal, link, mensagem e
  aceite das condições. Um pedido em análise por conta; depois de uma recusa,
  novo pedido em 30 dias.
- Aprovar troca o `Kind` do cupom na mesma transação, com o mesmo código, e
  vale para os próximos Pix. Recusar pode levar um motivo, visto pelo jogador.
- Para suspender alguém, voltar o tipo ou desativar o cupom na aba Cupons.

### Pagamento ao influenciador
- Mês fechado no horário de Brasília, pagamento até o dia 10.
- Mínimo de R$ 50; abaixo disso, acumula.
- "Marcar como pago" junta as comissões pendentes até o fim do mês em um
  `WebCommissionPayouts`, em transação. O Pix em si é feito fora do sistema.
- O pedido leva o valor visto na tela. Se a soma mudou, ou já foi paga, a API
  recusa com `PAYOUT_CHANGED` e nada é gravado.
- Pix devolvido: a API não detecta. O admin cancela a comissão com motivo; se
  ela já tiver sido paga, o desconto é feito à mão no mês seguinte.

### Trava do mercado
- Configuração: `MARKET_MIN_RESETS` no `.env` da API (0 = trava desligada, o
  padrão). No
  deploy, colocar 40.
- Critério: `MAX(Character.ResetsMonth) >= MARKET_MIN_RESETS` entre os chars da
  conta. Apesar do nome, `ResetsMonth` é o **total histórico** (Seção 4), então
  o acesso não se perde se `Resets` diminuir.
- Middleware novo em `POST /market/listings`, `/:id/buy` e `/:id/renew`.
  `/:id/return` e as consultas ficam liberados.
- Erro `403 MARKET_LOCKED`, com resets atuais e exigidos. **Não reutilizar
  `MARKET_DISABLED`:** o front o guarda em sessionStorage e esconde o menu.

## API
| Método | Rota | Uso |
|---|---|---|
| GET | `/coupons/:code` | Pública, com rate limit. `{ valid, signupBonus, purchaseBonusPercent }`, sem revelar o dono |
| GET | `/referrals/me` | Situação do cupom, totais, comissões |
| POST | `/referrals/me/coupon` | Cria o código da conta |
| POST | `/referrals/me/influencer` | Pede para ser influenciador |
| GET, PATCH | `/admin/referrals/settings` | Configurações |
| GET | `/admin/referrals/coupons` | Lista com funil: visitas, cadastros, confirmados, compras, receita |
| POST, PATCH | `/admin/referrals/coupons[/:code]` | Criar, vincular dono, mudar percentual, ativar ou desativar |
| GET, POST | `/admin/referrals/requests[/:id/approve, /:id/reject]` | Pedidos: listar, aprovar, recusar |
| GET | `/admin/referrals/commissions` | Comissões por mês e dono |
| POST | `/admin/referrals/commissions/:id/cancel` | Cancelar com motivo |
| POST | `/admin/referrals/payouts` | Marcar como pago |
| GET | `/admin/referrals/alerts` | Alertas de fraude |

Erros novos: `COUPON_INVALID`, `COUPON_OWN`, `COUPON_NOT_SUPPORTED`,
`COUPON_TAKEN`, `MARKET_LOCKED`. Toda ação de admin vai para o
audit log.

## Telas (mu-front)
- **Registro:** campo de cupom e aviso "+30 gold" quando válido.
- **Confirmar e-mail:** mostra os 30 gold recebidos.
- **Loja de gold:** campo de cupom; cada pacote mostra o total com bônus.
- **`/painel/indicacao`:** criação do código, botões de copiar cupom e link, contas indicadas, compras e ganhos.
  **Sem nomes de jogadores.** Inclui o pedido para virar influenciador.
- **Mercado:** aviso com os resets que faltam no lugar dos botões de anunciar,
  renovar e comprar. "Retirar" continua visível.
- **`/admin/indicacoes`:** abas Cupons, Influenciadores, Comissões, Alertas e
  Configurações.
- **Textos:** guia `/guias/indicacao`, `/regras`, `/privacidade`, guia do
  mercado e nota em `/novidades`.

## Abuso e privacidade
- **Alertas, sem bloqueio** (celular e lan house dividem IP): 3 ou mais contas
  com bônus de cadastro no mesmo IP em 30 dias; comprador com o mesmo IP do
  dono do cupom.
- **Risco aceito:** usar o próprio cupom em uma segunda conta rende no máximo
  20% (bônus + comissão).
- **Risco aceito:** os 30 gold compram kits, que podem passar por trade no
  jogo. A trava do mercado não cobre isso.
- **A chave Pix do influenciador não é guardada no site** (decidido em
  29/12/2026): a equipe combina por fora.
- Termo do influenciador: identificar a divulgação como publicidade, sem spam
  e sem se passar pela equipe. Confirmar com o contador como registrar os
  pagamentos.

## Entregas
1. **Trava do mercado**, sem aviso prévio (a maioria dos jogadores já passa de
   40 resets). Precisa estar no ar antes dos 30 gold.
2. **Cupons:** cadastro, loja, comissão em gold, painel do jogador e, no admin,
   Cupons, Alertas e Configurações.
3. **Influenciadores:** pedido, aprovação, comissão em Pix e pagamentos.

Em cada entrega: migration, API, front, nesta ordem. `Enabled = 0` permite
publicar os cupons e ligar só no lançamento. Enquanto estiver desligado, os
links `/bonus/` continuam apenas contando visitas e cadastros, como hoje.

## Testes obrigatórios
- Webhook repetido ou simultâneo credita comprador e dono uma única vez.
- Dono inexistente não impede o crédito do comprador.
- Compra sem cupom e compra de presente funcionam exatamente como hoje.
- Percentual ou tipo alterado entre gerar e pagar o Pix não muda a cobrança.
- Cupom próprio, inativo ou inexistente não gera cobrança.
- Confirmação de e-mail repetida não dá os 30 gold de novo.
- Mercado com 39 e 40 resets, e retirada de item com a conta travada.
- "Marcar como pago" duas vezes não duplica o pagamento.
