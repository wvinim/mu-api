const { escapeHtml } = require('../layout');

/**
 * Campanha da exp em dobro nos primeiros 20 resets (07/12/2026): todo
 * personagem com até 20 resets ganha experiência em dobro. Também lembra o
 * /autoreset e as melhorias no PvP do app mobile (versão 23).
 * Arte do topo publicada no site (public/img/email-exp-20-resets.jpg do mu-front).
 * Fonte de referência do layout: mu-front/docs/emails/exp-20-resets.html.
 *
 * Público: só contas com e-mail confirmado (mail_chek = '1'), banidas ou não,
 * menos as contas de teste e o endereço que pediu para não receber.
 */

const subject = ({ name }) => `Olá, ${name}! ⚡ Exp em dobro nos primeiros 20 resets no MU PRO`;

const audience = Object.freeze({
  confirmedEmailOnly: true,
  includeBanned: true,
  excludeAccounts: Object.freeze(['testebeta', 'teste001']),
  excludeEmails: Object.freeze(['mesquita.bitcoins@gmail.com']),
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
<title>Exp em dobro nos primeiros 20 resets no MU PRO</title>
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
    Todo personagem com até 20 resets ganha exp em dobro. E o PvP do app ficou melhor.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#06040c" style="background-color:#06040c;">
    <tr>
      <td align="center" style="padding:24px 10px;">

        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:600px; background-color:#0c0816; border:1px solid #2e2150;">

          <!-- Arte do topo -->
          <tr>
            <td style="padding:0; background-color:#06040c;">
              <a href="${site}" target="_blank" style="text-decoration:none;">
                <img src="${site}/img/email-exp-20-resets.jpg" width="600" alt="MU PRO · Exp em dobro nos primeiros 20 resets" style="width:100%; max-width:600px; height:auto; color:#d6bfff; font-family:Arial, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#06040c;">
              </a>
            </td>
          </tr>

          <!-- Abertura -->
          <tr>
            <td class="px" style="padding:36px 44px 8px; font-family:Arial, Helvetica, sans-serif; font-size:16px; line-height:1.6; color:#c4b4e6;">
              <h1 style="margin:0 0 20px; font-family:Arial, Helvetica, sans-serif; font-size:28px; line-height:1.2; font-weight:bold; color:#efe4ff;">
                Exp em dobro nos primeiros 20 resets!
              </h1>
              <p style="margin:0 0 16px;">Olá, ${safeName}!</p>
              <p style="margin:0 0 16px;">
                Agora todo personagem com <strong style="color:#efe4ff;">até 20 resets</strong> ganha experiência <strong style="color:#ff8fc4;">em dobro</strong> no MU PRO. É o empurrão para quem está começando: você sobe de level muito mais rápido e chega aos primeiros resets em bem menos tempo.
              </p>
              <p style="margin:0 0 16px;">Aproveite também:</p>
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
                    📱 <strong style="color:#efe4ff;">Melhorias no PvP mobile</strong><br>
                    <span style="font-size:14px; color:#a99cc4;">Ao ligar o botão de PvP, o ataque começa na hora e mira o jogador mais próximo. Guild, alliance e party nunca viram alvo, e o joystick tem prioridade. Os anúncios dourados saíram de cima do personagem e o app usa menos memória. Ele atualiza sozinho na próxima vez que você abrir.</span>
                    <a href="${site}/novidades#2026-12-07" target="_blank" style="font-size:14px; color:#bb95ff; font-weight:bold; text-decoration:none; white-space:nowrap;">Ver novidades →</a>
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
    'Exp em dobro nos primeiros 20 resets!',
    '',
    `Olá, ${name}!`,
    '',
    'Agora todo personagem com até 20 resets ganha experiência em dobro no MU PRO. É o empurrão para quem está começando: você sobe de level muito mais rápido e chega aos primeiros resets em bem menos tempo.',
    '',
    'Aproveite também:',
    '',
    `⚡ Exp em dobro + auto reset: com a exp em dobro, você chega ao level de reset na metade do tempo. Ligue o /autoreset e o personagem reseta sozinho, no mesmo lugar e até no /afk: cada auto reset consome 1 Jewel of Reset, com até 10 por dia na conta. ${appUrl}/guias/autoreset`,
    `📱 Melhorias no PvP mobile: ao ligar o botão de PvP, o ataque começa na hora e mira o jogador mais próximo. Guild, alliance e party nunca viram alvo, e o joystick tem prioridade. Os anúncios dourados saíram de cima do personagem e o app usa menos memória. Ele atualiza sozinho na próxima vez que você abrir. ${appUrl}/novidades#2026-12-07`,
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
