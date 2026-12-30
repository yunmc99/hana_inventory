import { buildApp } from './app';
import { config } from './config';
import { connect } from './db';
import { NoMailer, SmtpMailer } from './mail';
import { migrate } from './migrate';
import { clearOldRequests } from './once';

const { databaseUrl, port, publicUrl, timeZone, smtpUrl, mailFrom, webDir } = config();
const db = connect(databaseUrl);
await migrate(db);
await clearOldRequests(db, new Date());

const mailer = smtpUrl && mailFrom ? new SmtpMailer(smtpUrl, mailFrom) : new NoMailer();
const app = buildApp({ db, mailer, now: () => new Date(), timeZone, publicUrl, webDir, log: true });
await app.listen({ port, host: '0.0.0.0' });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await db.end();
  });
}
