// Writes a backup into BACKUP_DIR and deletes the ones older than two weeks: npm run backup -w server
// With --daily it keeps running and does so once a day.
import { setTimeout as wait } from 'node:timers/promises';
import { backup, removeOld } from '../src/backup';
import { backupDir, databaseUrl } from '../src/config';

const HOUR = 60 * 60 * 1000;

async function run() {
  const now = new Date();
  console.log(`백업했습니다: ${await backup(databaseUrl(), backupDir(), now)}`);
  // Only after a new one is there, so that the last good backups stay when backing up stops working.
  const old = await removeOld(backupDir(), now);
  if (old.length) console.log(`오래된 백업을 지웠습니다: ${old.join(', ')}`);
}

if (process.argv.includes('--daily')) {
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit());
  for (;;) {
    const done = await run().then(
      () => true,
      (error: Error) => void console.error(`백업을 못 했습니다. 한 시간 뒤에 다시 합니다. ${error.message}`),
    );
    await wait(done ? 24 * HOUR : HOUR);
  }
} else await run();
