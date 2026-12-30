import { resolve } from 'node:path';

const need = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}. See .env.example.`);
  return value;
};

export const config = () => ({
  databaseUrl: databaseUrl(),
  port: Number(process.env.PORT ?? 8080),
  publicUrl: need('PUBLIC_URL').replace(/\/$/, ''),
  smtpUrl: process.env.SMTP_URL,
  mailFrom: process.env.MAIL_FROM,
  webDir: process.env.WEB_DIR ? resolve(process.env.WEB_DIR) : undefined,
});

/** The scripts that run on the server need only this. */
export function databaseUrl() {
  return need('DATABASE_URL');
}

/** Where backups go. The folder is outside git. */
export function backupDir() {
  return resolve(process.env.BACKUP_DIR || '../backups');
}
