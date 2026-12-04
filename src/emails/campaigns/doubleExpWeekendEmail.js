const { escapeHtml } = require('../layout');

/**
 * Campanha do fim de semana de boas-vindas (04 a 06/12/2026): exp em dobro de
 * sexta 20h até domingo 20h (com o /autoreset), buff da Elf Soldier mais forte
 * e bosses 3 vezes por dia, tudo valendo após a manutenção de 04/12.
 * Arte do topo publicada no site (public/img/email-exp-em-dobro.jpg do mu-front).
 * Fonte de referência do layout: mu-front/docs/emails/exp-em-dobro.html.
 *
 * Público: só contas com e-mail confirmado (mail_chek = '1'), banidas ou não,
 * menos as contas de teste.
 */

const subject = ({ name }) => `Olá, ${name}! ⚡ Exp em dobro neste fim de semana no MU PRO`;

const audience = Object.freeze({
  confirmedEmailOnly: true,
  includeBanned: true,
  excludeAccounts: Object.freeze(['testebeta', 'teste001']),
});

function renderHtml({ name, unsubscribeUrl, appUrl }) {
  const safeName = escapeHtml(name);
  const safeUnsubscribeUrl = escapeHtml(unsubscribeUrl);
  const site = escapeHtml(appUrl);

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>Exp em dobro no fim de semana do MU PRO</title>
<style>
  body { margin: 0; padding: 0; width: 100% !important; background-color: #06040c; }
  table { border-collapse: collapse; }
  img { border: 0; outline: none; text-decoration: none; display: block; }
  @media only screen and (max-width: 620px) {
    .container { width: 100% !important; }
    .px { padding-left: 22px !important; padding-right: 22px !important; }
  }
</style>
</head>
<body style="margin:0; padding:0; background-color:#06040c;">

  <!-- Pré-cabeçalho: texto que aparece ao lado do assunto na caixa de entrada -->
  <div style="display:none; max-height:0; overflow:hidden; mso-hide:all; font-size:1px; line-height:1px; color:#06040c; opacity:0;">
    De sexta 20h até domingo 20h, exp em dobro. E ainda: buff da Elf Soldier mais forte e bosses 3x por dia.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#06040c" style="background-color:#06040c;">
    <tr>
      <td align="center" style="padding:24px 10px;">

        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:600px; background-color:#0c0816; border:1px solid #2e2150;">

          <!-- Arte do topo -->
          <tr>
            <td style="padding:0; background-color:#06040c;">
              <a href="${site}" target="_blank" style="text-decoration:none;">
                <img src="${site}/img/email-exp-em-dobro.jpg" width="600" alt="MU PRO · Exp em dobro! Fim de semana de boas-vindas, de sexta 20h até domingo 20h" style="width:100%; max-width:600px; height:auto; color:#d6bfff; font-family:Arial, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#06040c;">
              </a>
            </td>
          </tr>

          <!-- Abertura -->
          <tr>
            <td class="px" style="padding:36px 44px 8px; font-family:Arial, Helvetica, sans-serif; font-size:16px; line-height:1.6; color:#c4b4e6;">
              <h1 style="margin:0 0 20px; font-family:Arial, Helvetica, sans-serif; font-size:28px; line-height:1.2; font-weight:bold; color:#efe4ff;">
                Exp em dobro neste fim de semana!
              </h1>
              <p style="margin:0 0 16px;">Olá, ${safeName}!</p>
              <p style="margin:0 0 16px;">
                Para dar as boas-vindas a quem está chegando, preparamos um fim de semana especial no MU PRO: de <strong style="color:#efe4ff;">sexta (04/12) às 20h</strong> até <strong style="color:#efe4ff;">domingo (06/12) às 20h</strong>, horário de Brasília, a experiência fica <strong style="color:#ff8fc4;">em dobro</strong>.
              </p>
              <p style="margin:0 0 16px;">Tudo começa sexta às 20h:</p>
            </td>
          </tr>

          <!-- Novidades -->
          <tr>
            <td class="px" style="padding:0 44px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding:16px 18px; background-color:#150e26; border-left:3px solid #ff8fc4; font-family:Arial, Helvetica, sans-serif; font-size:16px; line-height:1.5; color:#c4b4e6;">
                    ⚡ <strong style="color:#efe4ff;">Exp em dobro + auto reset</strong><br>
                    <span style="font-size:14px; color:#a99cc4;">Com a exp em dobro, você chega ao level de reset na metade do tempo. Ligue o /autoreset e o personagem reseta sozinho, no mesmo lugar e até no /afk: cada auto reset consome 1 Jewel of Reset, com até 10 por dia na conta.</span>
                    <a href="${site}/guias/autoreset" target="_blank" style="font-size:14px; color:#bb95ff; font-weight:bold; text-decoration:none; white-space:nowrap;">Ver guia →</a>
                  </td>
                </tr>
                <tr><td style="height:10px; font-size:0; line-height:0;">&nbsp;</td></tr>
                <tr>
                  <td style="padding:16px 18px; background-color:#150e26; border-left:3px solid #9d6bff; font-family:Arial, Helvetica, sans-serif; font-size:16px; line-height:1.5; color:#c4b4e6;">
                    🛡️ <strong style="color:#efe4ff;">Buff da Elf Soldier mais forte</strong><br>
                    <span style="font-size:14px; color:#a99cc4;">Mais defesa e mais dano para quem está começando. Dura 14 horas, não tem limite de level e continua ativo quando você volta do /afk.</span>
                  </td>
                </tr>
                <tr><td style="height:10px; font-size:0; line-height:0;">&nbsp;</td></tr>
                <tr>
                  <td style="padding:16px 18px; background-color:#150e26; border-left:3px solid #9d6bff; font-family:Arial, Helvetica, sans-serif; font-size:16px; line-height:1.5; color:#c4b4e6;">
                    🐲 <strong style="color:#efe4ff;">Bosses 3 vezes por dia</strong><br>
                    <span style="font-size:14px; color:#a99cc4;">A Phoenix nasce em Icarus (04:25, 12:25 e 20:25) e a Hydra em Atlans (05:00, 13:00 e 21:00), no MU PRO e no MU PRO VIP. Até 15/12 eles estão fáceis de matar, e só o último golpe conta: quem der o last hit ganha 3 GOLD, além do drop.</span>
                    <a href="${site}/guias/bosses" target="_blank" style="font-size:14px; color:#bb95ff; font-weight:bold; text-decoration:none; white-space:nowrap;">Ver guia →</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Botão -->
          <tr>
            <td align="center" class="px" style="padding:32px 44px 12px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="#9d6bff" style="background-color:#9d6bff;">
                    <a href="${site}/download" target="_blank" style="display:inline-block; padding:16px 40px; font-family:Arial, Helvetica, sans-serif; font-size:17px; font-weight:bold; letter-spacing:1px; color:#1e0b3d; text-decoration:none;">BAIXAR E JOGAR</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td align="center" class="px" style="padding:0 44px 36px; font-family:Arial, Helvetica, sans-serif; font-size:14px; line-height:1.6; color:#a99cc4;">
              Dá para jogar no <strong style="color:#efe4ff;">PC e no celular Android</strong>, com a mesma conta. Veja tudo em <a href="${site}/novidades" target="_blank" style="color:#bb95ff; font-weight:bold; text-decoration:none;">Novidades</a> e entre na nossa <a href="${site}/discord" target="_blank" style="color:#7983f5; font-weight:bold; text-decoration:none;">comunidade no Discord</a> para eventos e avisos.
            </td>
          </tr>

          <!-- Rodapé -->
          <tr>
            <td class="px" align="center" style="padding:22px 44px 26px; background-color:#08050f; border-top:1px solid #2e2150; font-family:Arial, Helvetica, sans-serif; font-size:12px; line-height:1.6; color:#8070a0;">
              <a href="${site}" target="_blank" style="color:#bb95ff; text-decoration:none;">mupro.vip</a>
              &nbsp;·&nbsp;
              <a href="${site}/contato" target="_blank" style="color:#bb95ff; text-decoration:none;">Suporte</a>
              &nbsp;·&nbsp;
              <a href="mailto:admin@mupro.vip" style="color:#bb95ff; text-decoration:none;">admin@mupro.vip</a>
              <br>
              Você recebeu este e-mail porque tem uma conta no MU PRO.
              <a href="${safeUnsubscribeUrl}" target="_blank" style="color:#8070a0; text-decoration:underline;">Não quero mais receber novidades</a>.
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderText({ name, unsubscribeUrl, appUrl }) {
  return [
    'Exp em dobro neste fim de semana!',
    '',
    `Olá, ${name}!`,
    '',
    'Para dar as boas-vindas a quem está chegando, preparamos um fim de semana especial no MU PRO: de sexta (04/12) às 20h até domingo (06/12) às 20h, horário de Brasília, a experiência fica em dobro.',
    '',
    'Tudo começa sexta às 20h:',
    '',
    `⚡ Exp em dobro + auto reset: com a exp em dobro, você chega ao level de reset na metade do tempo. Ligue o /autoreset e o personagem reseta sozinho, no mesmo lugar e até no /afk: cada auto reset consome 1 Jewel of Reset, com até 10 por dia na conta. ${appUrl}/guias/autoreset`,
    '🛡️ Buff da Elf Soldier mais forte: mais defesa e mais dano para quem está começando. Dura 14 horas, não tem limite de level e continua ativo quando você volta do /afk.',
    `🐲 Bosses 3 vezes por dia: a Phoenix nasce em Icarus (04:25, 12:25 e 20:25) e a Hydra em Atlans (05:00, 13:00 e 21:00), no MU PRO e no MU PRO VIP. Até 15/12 eles estão fáceis de matar, e só o último golpe conta: quem der o last hit ganha 3 GOLD, além do drop. ${appUrl}/guias/bosses`,
    '',
    'Dá para jogar no PC e no celular Android, com a mesma conta.',
    `Baixe e jogue: ${appUrl}/download`,
    `Todas as mudanças: ${appUrl}/novidades`,
    `Comunidade no Discord: ${appUrl}/discord`,
    '',
    '--',
    `MU PRO · ${appUrl} · admin@mupro.vip`,
    'Você recebeu este e-mail porque tem uma conta no MU PRO.',
    `Para não receber mais novidades: ${unsubscribeUrl}`,
  ].join('\n');
}

module.exports = { subject, audience, renderHtml, renderText };
