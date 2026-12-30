import { buildApp } from './app';
import { config } from './config';
import { connect } from './db';
import { clearOldFiles } from './files/clean';
import { localReader } from './invoices/reader';
import { NoMailer, SmtpMailer } from './mail';
import { migrate } from './migrate';
import { clearOldRequests } from './once';

const { databaseUrl, port, publicUrl, timeZone, smtpUrl, mailFrom, webDir } = config();
const db = connect(databaseUrl);
await migrate(db);

const DAY = 86_400_000;
const cleanUp = async () => {
  await clearOldRequests(db, new Date());
  await clearOldFiles(db, new Date());
};
await cleanUp();
setInterval(() => cleanUp().catch((error) => console.error(error)), DAY).unref();

const mailer = smtpUrl && mailFrom ? new SmtpMailer(smtpUrl, mailFrom) : new NoMailer();
const app = buildApp({ db, mailer, reader: localReader(), now: () => new Date(), timeZone, publicUrl, webDir, log: true });
await app.listen({ port, host: '0.0.0.0' });
await app.reading.resume();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await db.end();
  });
}
