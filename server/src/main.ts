import { buildApp } from './app';
import { config } from './config';
import { connect } from './db';
import { clearOldFiles } from './files/clean';
import { localReader } from './invoices/reader';
import { NoMailer, SmtpMailer } from './mail';
import { migrate } from './migrate';
import { clearOldRequests } from './once';

const { databaseUrl, port, publicUrl, timeZone, smtpUrl, mailFrom, webDir, filesDir, onlyWhileAsked } = config();
const db = connect(databaseUrl);
await migrate(db);

const DAY = 86_400_000;
const cleanUp = async () => {
  await clearOldRequests(db, new Date());
  await clearOldFiles(db, new Date(), filesDir);
};

const mailer = smtpUrl && mailFrom ? new SmtpMailer(smtpUrl, mailFrom) : new NoMailer();
const app = buildApp({ db, mailer, reader: localReader(), now: () => new Date(), timeZone, publicUrl, webDir, filesDir, onlyWhileAsked, log: true });
await app.files.check();
await app.listen({ port, host: '0.0.0.0' });
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await db.end();
  });
}

// Somebody may be waiting for the server to start, but nobody waits for these.
await app.reading.resume();
const tidy = () => cleanUp().catch((error) => app.log.error(error));
setInterval(tidy, DAY).unref();
await tidy();
