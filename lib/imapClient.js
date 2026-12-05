// Csatlakozás a rendszer postafiókjához IMAP-on (a beállítás: imapConfig a lib/mailer.js-ben). A postafiók olvasása
// (lib/mailboxSync.js) és a régi levelek törlése (lib/mailboxPrune.js) is ezt használja; adatbázist nem tölt be.
import { ImapFlow } from 'imapflow';
import { imapConfig } from '@/lib/mailer';

// él-e a postafiókos mód (Resend fogadó domain nélkül, beállított IMAP-pal)
export const mailboxOn = () => !process.env.MAIL_REPLY_DOMAIN && !!imapConfig();

// key: melyik postafiók ('info' | 'op', lib/mailer.js mailAccount)
export async function connectImap(key = 'info') {
  const cfg = imapConfig(key) || imapConfig();
  const client = new ImapFlow({
    host: cfg.host, port: cfg.port, secure: cfg.port === 993, auth: { user: cfg.user, pass: cfg.pass },
    logger: false, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000,
  });
  client.on('error', () => {}); // a hibát a connect / a parancsok dobják; ez csak a kezeletlen esemény ellen van
  await client.connect();
  return client;
}
