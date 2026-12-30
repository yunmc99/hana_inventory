import { buildApp } from './app';
import { config } from './config';
import { connect } from './db';
import { migrate } from './migrate';
import { clearOldRequests } from './once';

const { databaseUrl, port } = config();
const db = connect(databaseUrl);
await migrate(db);
await clearOldRequests(db, new Date());

const app = buildApp({ db, mailer: {}, now: () => new Date(), log: true });
await app.listen({ port, host: '0.0.0.0' });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await db.end();
  });
}
