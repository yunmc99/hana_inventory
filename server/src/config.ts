import { resolve } from 'node:path';

const need = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}. See .env.example.`);
  return value;
};

export const config = () => ({
  databaseUrl: databaseUrl(),
  port: Number(process.env.PORT ?? 8080),
  timeZone: timeZone(),
  publicUrl: need('PUBLIC_URL').replace(/\/$/, ''),
  smtpUrl: process.env.SMTP_URL,
  mailFrom: process.env.MAIL_FROM,
  filesDir: process.env.FILES_DIR ? resolve(process.env.FILES_DIR) : undefined,
  // Without it the server reads invoices by itself, one page after the other.
  readerUrl: process.env.READER_URL || undefined,
  readers: Number(process.env.READERS ?? 1),
  // Cloud Run names the service here.
  onlyWhileAsked: !!process.env.K_SERVICE,
  webDir: process.env.WEB_DIR ? resolve(process.env.WEB_DIR) : undefined,
});

/** Which day it is in the shop. A misspelled name would quietly mean London time, so it stops the server. */
export function timeZone() {
  const name = need('TZ');
  try {
    return new Intl.DateTimeFormat('en', { timeZone: name }).resolvedOptions().timeZone;
  } catch {
    throw new Error(`TZ=${name} is not a time zone. Use a name such as America/New_York.`);
  }
}

/** The scripts that run on the server need only this. */
export function databaseUrl() {
  return need('DATABASE_URL');
}

/** Where backups go. The folder is outside git. */
export function backupDir() {
  return resolve(process.env.BACKUP_DIR || '../backups');
}
