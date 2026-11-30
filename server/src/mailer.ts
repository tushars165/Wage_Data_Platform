import { mkdirSync, writeFileSync } from 'node:fs';
import nodemailer from 'nodemailer';
import { config } from './config';

export interface Mail { to: string; subject: string; text: string; }
export interface Mailer { send(mail: Mail): Promise<void>; }

/**
 * `log` (default): writes each message to the server log and, in development, to `server/.data/outbox/*.txt`, so
 * links can be opened without an email account. `smtp`: sends through SMTP_URL (for example smtps://user:pass@smtp.example.org).
 */
export function createMailer(): Mailer {
  if (config.mailDriver === 'smtp') {
    const transport = nodemailer.createTransport(config.smtpUrl);
    return { async send(mail) { await transport.sendMail({ from: config.mailFrom, to: mail.to, subject: mail.subject, text: mail.text }); } };
  }
  return {
    async send(mail) {
      let file: string | undefined;
      // Serverless hosts have a read-only disk: there the message only goes to the log.
      if (!config.production) {
        try {
          mkdirSync(config.outboxDir, { recursive: true });
          const stamp = new Date().toISOString().replace(/[:.]/g, '-');
          file = `${config.outboxDir}/${stamp}-${mail.to.replace(/[^a-z0-9@._-]/gi, '_')}.txt`;
          writeFileSync(file, `To: ${mail.to}\nFrom: ${config.mailFrom}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
        } catch { file = undefined; }
      }
      console.info(JSON.stringify({ msg: 'Email not sent (MAIL_DRIVER=log)', to: mail.to, subject: mail.subject, file, text: config.production ? undefined : mail.text }));
    },
  };
}
