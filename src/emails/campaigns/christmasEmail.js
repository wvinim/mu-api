const { escapeHtml } = require('../layout');

/**
 * Campanha de Natal (24/12/2026): exp em dobro até domingo (27/12) às 19h15,
 * agradecimento, Arena PvP nivelada, novo boss Kundun, drops novos da Phoenix
 * e da Hydra e bosses de 4 em 4 horas.
 * Artes publicadas no site (public/img/email-natal*.jpg do mu-front).
 * Fonte de referência do layout: mu-front/docs/emails/natal.html.
 *
 * Tem prazo: não disparar depois de 27/12/2026 às 19h15.
 *
 * Público: o mesmo da sem-instalar-nada (e-mail confirmado, banidas inclusive,
 * sem as contas de teste e sem o endereço que pediu para não receber).
 */

const subject = ({ name }) => `Olá, ${name}! 🎄 Exp em dobro de Natal até domingo no MU PRO`;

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
<title>Exp em dobro de Natal no MU PRO</title>
<style>
  body { margin: 0; padding: 0; width: 100% !important; background-color: #06040c; }
  table { border-collapse: collapse; }
  img { border: 0; outline: none; text-decoration: none; display: block; }
  @media only screen and (max-width: 620px) {
    .container { width: 100% !important; }
    .px { padding-left: 20px !important; padding-right: 20px !important; }
    .h2 { font-size: 27px !important; }
    .num { font-size: 32px !important; }
  }
</style>
</head>
<body style="margin:0; padding:0; background-color:#06040c;">

  <!-- Pré-cabeçalho: texto que aparece ao lado do assunto na caixa de entrada -->
  <div style="display:none; max-height:0; overflow:hidden; mso-hide:all; font-size:1px; line-height:1px; color:#06040c; opacity:0;">
    Até domingo às 19h15! E mais: Arena PvP nivelada, o novo boss Kundun, drops novos e bosses de 4 em 4 horas.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#06040c" style="background-color:#06040c;">
    <tr>
      <td align="center" style="padding:0;">

        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:600px; background-color:#0c0816; border:1px solid #2e2150;">

          <!-- 1. Exp em dobro de Natal -->
          <tr>
            <td style="padding:0; background-color:#0c0816;">
              <a href="${site}/download" target="_blank" style="text-decoration:none;">
                <img src="${site}/img/email-natal.jpg" width="600" alt="MU PRO · Exp em dobro de Natal até domingo (27/12) às 19h15" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
              </a>
            </td>
          </tr>

          <!-- 1. Chamada da exp em dobro -->
          <tr>
            <td class="px" align="center" bgcolor="#0c0816" style="padding:10px 36px 34px; background-color:#0c0816; font-family:Arial, Helvetica, sans-serif; font-size:17px; line-height:1.55; color:#c4b4e6;">
              <h1 class="h2" style="margin:0 0 12px; font-family:Arial, Helvetica, sans-serif; font-size:30px; line-height:1.2; font-weight:bold; color:#efe4ff;">Olá, ${safeName}!<br><span style="color:#ff8fc4;">É hora de upar em dobro!</span></h1>
              <p style="margin:0 0 22px;">A <strong style="color:#efe4ff;">exp em dobro de Natal</strong> vai até <strong style="color:#ff8fc4;">domingo (27/12) às 19h15</strong>, horário de Brasília. Entre, chame a party e aproveite cada minuto!</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
                <tr>
                  <td align="center" bgcolor="#9d6bff" style="background-color:#9d6bff;">
                    <a href="${site}/download" target="_blank" style="display:inline-block; padding:16px 34px; font-family:Arial, Helvetica, sans-serif; font-size:17px; font-weight:bold; color:#1e0b3d; text-decoration:none;">JOGAR AGORA</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Ligação com o próximo bloco -->
          <tr>
            <td style="padding:0 0 26px; background-color:#0c0816;">
              <img src="${site}/img/email-natal-liga-1.jpg" width="600" alt="Mas antes de entrar no jogo, temos um recado para você" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
            </td>
          </tr>

          <!-- 2. Feliz Natal -->
          <tr>
            <td style="padding:0; background-color:#0c0816;">
              <a href="${site}" target="_blank" style="text-decoration:none;">
                <img src="${site}/img/email-natal-feliz.jpg" width="600" alt="Feliz Natal!" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
              </a>
            </td>
          </tr>

          <!-- 2. Agradecimento -->
          <tr>
            <td class="px" align="center" bgcolor="#0c0816" style="padding:4px 36px 44px; background-color:#0c0816; font-family:Arial, Helvetica, sans-serif; font-size:17px; line-height:1.55; color:#c4b4e6;">
              <p style="margin:0 0 14px; font-size:20px; line-height:1.4;"><strong style="color:#efe4ff;">Obrigado por fazer parte do MU PRO.</strong></p>
              <p style="margin:0 0 14px;">O servidor só existe por causa de quem joga, dá ideias, chama os amigos e ajuda quem está começando.</p>
              <p style="margin:0;">Desejamos um Natal cheio de alegria para você e sua família. É muito bom ter você com a gente! 💜</p>
            </td>
          </tr>

          <!-- Ligação com o próximo bloco -->
          <tr>
            <td style="padding:0 0 26px; background-color:#0c0816;">
              <img src="${site}/img/email-natal-liga-2.jpg" width="600" alt="Curte PvP? Essa novidade é para você" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
            </td>
          </tr>

          <!-- 3. Arena PvP (mesmo conteúdo do bloco da Home) -->
          <tr>
            <td style="padding:0; background-color:#0c0816;">
              <a href="${site}/guias/arena-pvp" target="_blank" style="text-decoration:none;">
                <img src="${site}/img/email-natal-arena.jpg" width="600" alt="Exclusivo MU PRO: Arena PvP nivelada. Luta justa: todos com pontos iguais" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
              </a>
            </td>
          </tr>

          <!-- 3. Texto da Arena PvP -->
          <tr>
            <td class="px" align="center" bgcolor="#0c0816" style="padding:10px 36px 40px; background-color:#0c0816; font-family:Arial, Helvetica, sans-serif; font-size:17px; line-height:1.55; color:#c4b4e6;">
              <p style="margin:0 0 22px;"><strong style="color:#efe4ff;">Não importa quantos resets você tem.</strong> Ao entrar na Arena, todos recebem a mesma quantidade de pontos para montar a build. Na abertura, digite <strong style="color:#ff8fc4;">/pvp entrar</strong> para se inscrever.</p>
              <p style="margin:0 0 12px; font-size:18px;"><strong style="color:#efe4ff;">O EVENTO PODE SER DE</strong></p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="46%" align="center" bgcolor="#2c1228" style="padding:18px 4px; background-color:#2c1228; border:1px solid #ff8fc4; font-family:Arial, Helvetica, sans-serif;"><div class="num" style="font-size:40px; line-height:1; font-weight:bold; color:#ff8fc4;">40.000</div><div style="padding-top:7px; font-size:14px; line-height:1.3; font-weight:bold; color:#efe4ff;">pontos para a build</div><div style="font-size:13px; line-height:1.5; color:#c4b4e6;">partida de 100 resets</div></td><td align="center" style="font-family:Arial, Helvetica, sans-serif; font-size:15px; color:#c4b4e6;">ou</td><td width="46%" align="center" bgcolor="#2c1228" style="padding:18px 4px; background-color:#2c1228; border:1px solid #ff8fc4; font-family:Arial, Helvetica, sans-serif;"><div class="num" style="font-size:40px; line-height:1; font-weight:bold; color:#ff8fc4;">66.000</div><div style="padding-top:7px; font-size:14px; line-height:1.3; font-weight:bold; color:#efe4ff;">pontos para a build</div><div style="font-size:13px; line-height:1.5; color:#c4b4e6;">partida de 200 resets</div></td>
                </tr>
              </table>
              <p style="margin:24px 0 12px; font-size:18px; line-height:1.3;"><strong style="color:#efe4ff;">MODO SOBREVIVÊNCIA</strong><br><span style="font-size:14px;">(solo ou em time)</span></p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="31%" align="center" bgcolor="#1a1130" style="padding:15px 4px; background-color:#1a1130; border:1px solid #5a3f96; font-family:Arial, Helvetica, sans-serif;"><div style="font-size:30px; line-height:1; font-weight:bold; color:#d6bfff;">1x1</div><div style="padding-top:6px; font-size:14px; line-height:1.3; color:#c4b4e6;">Solo</div></td><td style="width:10px; font-size:0; line-height:0;">&nbsp;</td><td width="31%" align="center" bgcolor="#1a1130" style="padding:15px 4px; background-color:#1a1130; border:1px solid #5a3f96; font-family:Arial, Helvetica, sans-serif;"><div style="font-size:30px; line-height:1; font-weight:bold; color:#d6bfff;">2x2</div><div style="padding-top:6px; font-size:14px; line-height:1.3; color:#c4b4e6;">Dupla</div></td><td style="width:10px; font-size:0; line-height:0;">&nbsp;</td><td width="31%" align="center" bgcolor="#1a1130" style="padding:15px 4px; background-color:#1a1130; border:1px solid #5a3f96; font-family:Arial, Helvetica, sans-serif;"><div style="font-size:30px; line-height:1; font-weight:bold; color:#d6bfff;">3x3</div><div style="padding-top:6px; font-size:14px; line-height:1.3; color:#c4b4e6;">Trio</div></td>
                </tr>
              </table>
              <p style="margin:26px 0 22px; font-size:21px; line-height:1.3;"><strong style="color:#efe4ff;">HABILIDADE + BUILD + SET PVP =</strong> <strong style="color:#ffc94a;">GOLD</strong></p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
                <tr>
                  <td align="center" bgcolor="#9d6bff" style="background-color:#9d6bff;">
                    <a href="${site}/guias/arena-pvp" target="_blank" style="display:inline-block; padding:16px 34px; font-family:Arial, Helvetica, sans-serif; font-size:17px; font-weight:bold; color:#1e0b3d; text-decoration:none;">VER GUIA DA ARENA PVP</a>
                  </td>
                </tr>
              </table>
              <p style="margin:16px 0 0; font-size:15px;"><a href="${site}/ranking?periodo=pvp" target="_blank" style="color:#bb95ff; font-weight:bold; text-decoration:none;">Ver o Ranking PvP →</a></p>
            </td>
          </tr>

          <!-- Ligação com o próximo bloco -->
          <tr>
            <td style="padding:0 0 26px; background-color:#0c0816;">
              <img src="${site}/img/email-natal-liga-3.jpg" width="600" alt="Prefere caçar boss? Olha quem chegou em Lorencia" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
            </td>
          </tr>

          <!-- 4. Novo boss Kundun -->
          <tr>
            <td style="padding:0; background-color:#0c0816;">
              <a href="${site}/guias/bosses" target="_blank" style="text-decoration:none;">
                <img src="${site}/img/email-natal-kundun.jpg" width="600" alt="Novo boss: Kundun, com 5x Talisman of Luck" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
              </a>
            </td>
          </tr>

          <!-- 4. Texto do Kundun -->
          <tr>
            <td class="px" align="center" bgcolor="#0c0816" style="padding:8px 36px 48px; background-color:#0c0816; font-family:Arial, Helvetica, sans-serif; font-size:17px; line-height:1.55; color:#c4b4e6;">
              <p style="margin:0 0 14px;">O Kundun nasce em <strong style="color:#efe4ff;">Lorencia (144, 140)</strong>, na área PvP da cidade, e dropa <strong style="color:#ff8fc4;">5 Talisman of Luck</strong>. Quem der o último golpe ainda leva <strong style="color:#ffc94a;">3&nbsp;GOLD</strong>.</p>
              <p style="margin:0;">Ele é resistente, regenera vida rápido e às vezes fica imune por alguns segundos. Não vá sem a sua party!</p>
            </td>
          </tr>

          <!-- Ligação com o próximo bloco -->
          <tr>
            <td style="padding:0 0 26px; background-color:#0c0816;">
              <img src="${site}/img/email-natal-liga-4.jpg" width="600" alt="E não é só o Kundun: os outros têm drop novo" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
            </td>
          </tr>

          <!-- 5. Novos drops: Phoenix -->
          <tr>
            <td style="padding:0; background-color:#0c0816;">
              <a href="${site}/guias/bosses" target="_blank" style="text-decoration:none;">
                <img src="${site}/img/email-natal-phoenix.jpg" width="600" alt="Phoenix: 80% de chance de Loch's Feather" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
              </a>
            </td>
          </tr>

          <!-- 5. Drops da Phoenix -->
          <tr>
            <td class="px" align="center" bgcolor="#0c0816" style="padding:4px 36px 48px; background-color:#0c0816; font-family:Arial, Helvetica, sans-serif; font-size:17px; line-height:1.55; color:#c4b4e6;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="#2c1228" style="padding:15px 6px; background-color:#2c1228; border:1px solid #ff8fc4; font-family:Arial, Helvetica, sans-serif;"><div style="font-size:30px; line-height:1; font-weight:bold; color:#ff8fc4;">80%</div><div style="padding-top:7px; font-size:15px; line-height:1.3; font-weight:bold; color:#efe4ff;">Loch's Feather</div></td><td style="width:10px; font-size:0; line-height:0;">&nbsp;</td><td align="center" bgcolor="#1a1130" style="padding:15px 6px; background-color:#1a1130; border:1px solid #5a3f96; font-family:Arial, Helvetica, sans-serif;"><div style="font-size:30px; line-height:1; font-weight:bold; color:#d6bfff;">20%</div><div style="padding-top:7px; font-size:15px; line-height:1.3; font-weight:bold; color:#efe4ff;">Crest of Monarch</div></td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Ligação com o próximo bloco -->
          <tr>
            <td style="padding:0 0 26px; background-color:#0c0816;">
              <img src="${site}/img/email-natal-liga-5.jpg" width="600" alt="Gostou? Agora olha a Hydra" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
            </td>
          </tr>

          <!-- 5. Novos drops: Hydra -->
          <tr>
            <td style="padding:0; background-color:#0c0816;">
              <a href="${site}/guias/bosses" target="_blank" style="text-decoration:none;">
                <img src="${site}/img/email-natal-hydra.jpg" width="600" alt="Hydra: 60% de chance de Item Ancient" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
              </a>
            </td>
          </tr>

          <!-- 5. Drops da Hydra -->
          <tr>
            <td class="px" align="center" bgcolor="#0c0816" style="padding:4px 36px 48px; background-color:#0c0816; font-family:Arial, Helvetica, sans-serif; font-size:17px; line-height:1.55; color:#c4b4e6;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="#2c1228" style="padding:15px 6px; background-color:#2c1228; border:1px solid #ff8fc4; font-family:Arial, Helvetica, sans-serif;"><div style="font-size:30px; line-height:1; font-weight:bold; color:#ff8fc4;">60%</div><div style="padding-top:7px; font-size:15px; line-height:1.3; font-weight:bold; color:#efe4ff;">Item Ancient</div></td><td style="width:10px; font-size:0; line-height:0;">&nbsp;</td><td align="center" bgcolor="#1a1130" style="padding:15px 6px; background-color:#1a1130; border:1px solid #5a3f96; font-family:Arial, Helvetica, sans-serif;"><div style="font-size:30px; line-height:1; font-weight:bold; color:#d6bfff;">20%</div><div style="padding-top:7px; font-size:15px; line-height:1.3; font-weight:bold; color:#efe4ff;">Pack de 10 Soul</div></td><td style="width:10px; font-size:0; line-height:0;">&nbsp;</td><td align="center" bgcolor="#1a1130" style="padding:15px 6px; background-color:#1a1130; border:1px solid #5a3f96; font-family:Arial, Helvetica, sans-serif;"><div style="font-size:30px; line-height:1; font-weight:bold; color:#d6bfff;">20%</div><div style="padding-top:7px; font-size:15px; line-height:1.3; font-weight:bold; color:#efe4ff;">Pack de 10 Bless</div></td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Ligação com o próximo bloco -->
          <tr>
            <td style="padding:0 0 26px; background-color:#0c0816;">
              <img src="${site}/img/email-natal-liga-6.jpg" width="600" alt="Agora só falta saber a hora de cada boss" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
            </td>
          </tr>

          <!-- 6. Novos horários dos bosses -->
          <tr>
            <td style="padding:0; background-color:#0c0816;">
              <a href="${site}/guias/bosses" target="_blank" style="text-decoration:none;">
                <img src="${site}/img/email-natal-horarios.jpg" width="600" alt="Novos horários: bosses de 4 em 4 horas" style="width:100%; max-width:600px; height:auto; color:#ffffff; font-family:Arial, Helvetica, sans-serif; font-size:22px; font-weight:bold; text-align:center; background-color:#0c0816;">
              </a>
            </td>
          </tr>

          <!-- 6. Horários -->
          <tr>
            <td class="px" align="center" bgcolor="#0c0816" style="padding:4px 36px 44px; background-color:#0c0816; font-family:Arial, Helvetica, sans-serif; font-size:17px; line-height:1.55; color:#c4b4e6;">
              <p style="margin:0 0 20px;">Cada boss nasce <strong style="color:#efe4ff;">6 vezes por dia</strong> e fica 30 minutos no mapa, nos servers MU PRO e MU PRO VIP. O jogo avisa 5 minutos antes.</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="#1a1130" style="padding:16px 14px; background-color:#1a1130; border:1px solid #5a3f96; border-top:3px solid #ffc94a; font-family:Arial, Helvetica, sans-serif;">
                    <div style="font-size:22px; line-height:1.2; font-weight:bold; color:#ffc94a;">👹 Kundun</div>
                    <div style="padding:3px 0 8px; font-size:14px; line-height:1.4; color:#c4b4e6;">Lorencia (144, 140)</div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">01:35</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">05:35</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">09:35</td></tr><tr><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">13:35</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">17:35</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">21:35</td></tr></table>
                  </td>
                </tr>
              </table>
              <div style="height:12px; font-size:0; line-height:0;">&nbsp;</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="#1a1130" style="padding:16px 14px; background-color:#1a1130; border:1px solid #5a3f96; border-top:3px solid #ff9a3f; font-family:Arial, Helvetica, sans-serif;">
                    <div style="font-size:22px; line-height:1.2; font-weight:bold; color:#ff9a3f;">🔥 Phoenix</div>
                    <div style="padding:3px 0 8px; font-size:14px; line-height:1.4; color:#c4b4e6;">Icarus (33, 33)</div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">00:25</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">04:25</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">08:25</td></tr><tr><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">12:25</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">16:25</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">20:25</td></tr></table>
                  </td>
                </tr>
              </table>
              <div style="height:12px; font-size:0; line-height:0;">&nbsp;</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="#1a1130" style="padding:16px 14px; background-color:#1a1130; border:1px solid #5a3f96; border-top:3px solid #2dd4bf; font-family:Arial, Helvetica, sans-serif;">
                    <div style="font-size:22px; line-height:1.2; font-weight:bold; color:#2dd4bf;">🐉 Hydra</div>
                    <div style="padding:3px 0 8px; font-size:14px; line-height:1.4; color:#c4b4e6;">Atlans (29, 229)</div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">01:00</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">05:00</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">09:00</td></tr><tr><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">13:00</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">17:00</td><td width="33%" align="center" style="padding:5px 2px; font-family:Arial, Helvetica, sans-serif; font-size:22px; line-height:1.2; font-weight:bold; color:#efe4ff;">21:00</td></tr></table>
                  </td>
                </tr>
              </table>
              <div style="height:12px; font-size:0; line-height:0;">&nbsp;</div>
              <p style="margin:0 0 20px; font-size:14px;">Horário de Brasília</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
                <tr>
                  <td align="center" bgcolor="#9d6bff" style="background-color:#9d6bff;">
                    <a href="${site}/guias/bosses" target="_blank" style="display:inline-block; padding:16px 34px; font-family:Arial, Helvetica, sans-serif; font-size:17px; font-weight:bold; color:#1e0b3d; text-decoration:none;">VER GUIA DOS BOSSES</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Fechamento -->
          <tr>
            <td class="px" align="center" bgcolor="#2c1228" style="padding:34px 36px; background-color:#2c1228; font-family:Arial, Helvetica, sans-serif; font-size:17px; line-height:1.55; color:#c4b4e6;">
              <h2 class="h2" style="margin:0 0 14px; font-family:Arial, Helvetica, sans-serif; font-size:30px; line-height:1.15; font-weight:bold; color:#efe4ff;">Agora é com você:<br>bora upar em dobro?</h2>
              <p style="margin:0 0 22px;">No PC, no app Android ou direto no navegador, com a mesma conta.</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
                <tr>
                  <td align="center" bgcolor="#ff8fc4" style="background-color:#ff8fc4;">
                    <a href="${site}/download" target="_blank" style="display:inline-block; padding:16px 34px; font-family:Arial, Helvetica, sans-serif; font-size:17px; font-weight:bold; color:#1e0b3d; text-decoration:none;">ENTRAR NO MU PRO</a>
                  </td>
                </tr>
              </table>
              <p style="margin:20px 0 0; font-size:15px;">Fique por dentro dos eventos no nosso <a href="${site}/discord" target="_blank" style="color:#7983f5; font-weight:bold; text-decoration:none;">Discord</a>.</p>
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
    `Olá, ${name}! É hora de upar em dobro!`,
    '',
    '⚡ A exp em dobro de Natal vai até domingo (27/12) às 19h15, horário de Brasília. Entre, chame a party e aproveite cada minuto!',
    `Jogar agora: ${appUrl}/download`,
    '',
    '🎄 FELIZ NATAL!',
    'Obrigado por fazer parte do MU PRO. O servidor só existe por causa de quem joga, dá ideias, chama os amigos e ajuda quem está começando.',
    'Desejamos um Natal cheio de alegria para você e sua família. É muito bom ter você com a gente!',
    '',
    '⚔️ ARENA PVP NIVELADA: LUTA JUSTA, TODOS COM PONTOS IGUAIS',
    'Não importa quantos resets você tem. Ao entrar na Arena, todos recebem a mesma quantidade de pontos para montar a build: 40.000 (partida de 100 resets) ou 66.000 (partida de 200 resets). Na abertura, digite /pvp entrar para se inscrever.',
    'Modo sobrevivência: 1x1 (solo), 2x2 (dupla) e 3x3 (trio).',
    'HABILIDADE + BUILD + SET PVP = GOLD',
    `Guia da Arena PvP: ${appUrl}/guias/arena-pvp`,
    `Ranking PvP: ${appUrl}/ranking?periodo=pvp`,
    '',
    '👹 NOVO BOSS: KUNDUN',
    'O Kundun nasce em Lorencia (144, 140), na área PvP da cidade, e dropa 5 Talisman of Luck. Quem der o último golpe ainda leva 3 GOLD. Ele é resistente, regenera vida rápido e às vezes fica imune por alguns segundos. Não vá sem a sua party!',
    '',
    '🎁 DROPS NOVOS',
    "Phoenix: Loch's Feather (80%) ou Crest of Monarch (20%).",
    'Hydra: Item Ancient (60%), Pack de 10 Soul (20%) ou Pack de 10 Bless (20%).',
    '',
    '⏰ NOVOS HORÁRIOS: BOSSES DE 4 EM 4 HORAS (horário de Brasília)',
    'Kundun, Lorencia (144, 140): 01:35, 05:35, 09:35, 13:35, 17:35 e 21:35',
    'Phoenix, Icarus (33, 33): 00:25, 04:25, 08:25, 12:25, 16:25 e 20:25',
    'Hydra, Atlans (29, 229): 01:00, 05:00, 09:00, 13:00, 17:00 e 21:00',
    'Cada boss fica 30 minutos no mapa, nos servers MU PRO e MU PRO VIP. O jogo avisa 5 minutos antes.',
    `Guia dos bosses: ${appUrl}/guias/bosses`,
    '',
    `Comunidade no Discord: ${appUrl}/discord`,
    '',
    '--',
    `MU PRO · ${appUrl} · admin@mupro.vip`,
    'Você recebeu este e-mail porque tem uma conta no MU PRO.',
    `Para não receber mais novidades: ${unsubscribeUrl}`,
  ].join('\n');
}

module.exports = { subject, audience, renderHtml, renderText };
