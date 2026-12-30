import nodemailer from 'nodemailer';

export interface Mail {
  /** The same id again means the same email again, so a mailbox can tell. */
  id?: string;
  to: string;
  replyTo: string;
  fromName: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(m: Mail): Promise<{ id: string }>;
}

/** The mail server has the whole email but never said that it took it. It may arrive or not. */
export class MaybeSent extends Error {}

export const MAIL_NOT_SET = 'SMTP_URL is not set';

/** Shorter than the app waits for an answer, so the person hears that the email did not go out. */
const PATIENCE = 8000;

export class SmtpMailer implements Mailer {
  constructor(
    private readonly smtpUrl: string,
    private readonly from: string,
    private readonly patience = PATIENCE,
  ) {}

  async send(m: Mail) {
    let handedOver = false;
    const quiet = () => {};
    const info = (entry: { tnx?: string }) => void (handedOver ||= entry.tnx === 'message');
    const transport = nodemailer.createTransport({ url: this.smtpUrl, logger: { level: quiet, trace: quiet, debug: quiet, info, warn: quiet, error: quiet, fatal: quiet } });
    const late = new AbortController();
    const timer = setTimeout(() => late.abort(), this.patience);
    try {
      const sent = await transport.sendMail({
        from: { name: m.fromName, address: this.from },
        to: m.to,
        replyTo: m.replyTo,
        subject: m.subject,
        text: m.text,
        ...(m.id && { messageId: `<${m.id}@${this.from.split('@').pop()!.replace('>', '')}>` }),
        signal: late.signal,
      });
      return { id: String(sent.messageId) };
    } catch (error) {
      const refused = (error as { responseCode?: number }).responseCode;
      if (handedOver && !refused) throw new MaybeSent((error as Error).message);
      throw late.signal.aborted ? new Error('The mail server took too long') : error;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Used until SMTP_URL is set, so that everything but email works. */
export class NoMailer implements Mailer {
  async send(): Promise<never> {
    throw new Error(MAIL_NOT_SET);
  }
}

/** Keeps mail in memory for tests. */
export class MemoryMailer implements Mailer {
  readonly sent: Mail[] = [];
  private next: Error | null = null;

  failNext() {
    this.next = new Error('mail server said no');
  }
  doubtNext() {
    this.next = new MaybeSent('no answer');
  }

  async send(m: Mail) {
    const error = this.next;
    this.next = null;
    if (error) throw error;
    this.sent.push(m);
    return { id: `memory-${this.sent.length}` };
  }
}
