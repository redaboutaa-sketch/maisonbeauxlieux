import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: Number(process.env.SMTP_PORT) === 465,
  requireTLS: Number(process.env.SMTP_PORT) !== 465,
  connectionTimeout: 15_000,
  greetingTimeout: 15_000,
  socketTimeout: 30_000,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_FROM);
}

export async function sendSupportEmail(mail: { to: string; subject: string; text: string; messageId: string; html?: string; headers?: Record<string, string> }) {
  const result = await transporter.sendMail({ ...mail, from: process.env.SMTP_FROM });
  if (result.accepted.length === 0) throw Object.assign(new Error("Recipient rejected"), { code: "EENVELOPE" });
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  const from = process.env.SMTP_FROM || "Maison Beaux Lieux <noreply@maisonbeauxlieux.fr>";

  await transporter.sendMail({
    from,
    to,
    subject: "Réinitialisation de votre mot de passe – Maison Beaux Lieux",
    text: `Bonjour,\n\nVous avez demandé la réinitialisation de votre mot de passe.\n\nCliquez sur le lien ci-dessous pour créer un nouveau mot de passe (valable 1 heure) :\n\n${resetUrl}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.\n\nCordialement,\nL'équipe Maison Beaux Lieux`,
    html: `
<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:Georgia,serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
          <tr>
            <td style="background:#1a1a1a;padding:32px 40px;text-align:center;">
              <p style="margin:0;color:#c9a96e;font-size:11px;letter-spacing:3px;text-transform:uppercase;">TFN – Maison</p>
              <h1 style="margin:6px 0 0;color:#ffffff;font-size:24px;font-weight:400;letter-spacing:1px;">Beauxlieux</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <h2 style="margin:0 0 16px;color:#1a1a1a;font-size:18px;font-weight:600;">Réinitialisation du mot de passe</h2>
              <p style="margin:0 0 12px;color:#444;font-size:15px;line-height:1.6;">
                Vous avez demandé la réinitialisation de votre mot de passe sur la plateforme Maison Beaux Lieux.
              </p>
              <p style="margin:0 0 28px;color:#444;font-size:15px;line-height:1.6;">
                Cliquez sur le bouton ci-dessous pour créer un nouveau mot de passe. Ce lien est valable <strong>1 heure</strong>.
              </p>
              <table cellpadding="0" cellspacing="0" style="margin:0 auto 28px;">
                <tr>
                  <td style="background:#c9a96e;border-radius:6px;">
                    <a href="${resetUrl}" style="display:inline-block;padding:14px 32px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;letter-spacing:0.5px;">
                      Réinitialiser mon mot de passe
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px;color:#888;font-size:13px;line-height:1.5;">
                Si le bouton ne fonctionne pas, copiez et collez ce lien dans votre navigateur :
              </p>
              <p style="margin:0 0 28px;word-break:break-all;">
                <a href="${resetUrl}" style="color:#c9a96e;font-size:12px;">${resetUrl}</a>
              </p>
              <hr style="border:none;border-top:1px solid #eee;margin:0 0 20px;">
              <p style="margin:0;color:#aaa;font-size:12px;line-height:1.5;">
                Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail. Votre mot de passe restera inchangé.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background:#f9f9f9;padding:20px 40px;text-align:center;border-top:1px solid #eee;">
              <p style="margin:0;color:#aaa;font-size:12px;">
                Maison Beaux Lieux · 21 Bis Rue de Faches, 59175 Vendeville
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  });
}
