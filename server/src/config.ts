const need = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}. See .env.example.`);
  return value;
};

export const config = () => ({
  databaseUrl: need('DATABASE_URL'),
  port: Number(process.env.PORT ?? 8080),
  publicUrl: need('PUBLIC_URL').replace(/\/$/, ''),
  smtpUrl: process.env.SMTP_URL,
  mailFrom: process.env.MAIL_FROM,
});
