import nodemailer from 'nodemailer';

export interface Mail {
  to: string;
  replyTo: string;
  fromName: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(m: Mail): Promise<{ id: string }>;
}

/** Shorter than the app waits for an answer, so the person hears that the email did not go out. */
const PATIENCE = 8000;

export class SmtpMailer implements Mailer {
  private readonly transport;
  constructor(
    smtpUrl: string,
    private readonly from: string,
    private readonly patience = PATIENCE,
  ) {
    this.transport = nodemailer.createTransport({ url: smtpUrl, dnsTimeout: patience, connectionTimeout: patience, greetingTimeout: patience, socketTimeout: patience });
  }

  async send(m: Mail) {
    let timer: NodeJS.Timeout | undefined;
    // Each step has its own limit above. This one is for all of them together.
    const late = new Promise<never>((_, fail) => (timer = setTimeout(fail, this.patience, new Error('The mail server took too long'))));
    const sending = this.transport.sendMail({
      from: { name: m.fromName, address: this.from },
      to: m.to,
      replyTo: m.replyTo,
      subject: m.subject,
      text: m.text,
    });
    const info = await Promise.race([sending, late]).finally(() => clearTimeout(timer));
    return { id: String(info.messageId) };
  }
}

/** Used until SMTP_URL is set, so that everything but email works. */
export class NoMailer implements Mailer {
  async send(): Promise<never> {
    throw new Error('SMTP_URL is not set');
  }
}

/** Keeps mail in memory for tests. */
export class MemoryMailer implements Mailer {
  readonly sent: Mail[] = [];
  private failing = false;

  failNext() {
    this.failing = true;
  }

  async send(m: Mail) {
    if (this.failing) {
      this.failing = false;
      throw new Error('mail server said no');
    }
    this.sent.push(m);
    return { id: `memory-${this.sent.length}` };
  }
}
