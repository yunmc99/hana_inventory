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

export class SmtpMailer implements Mailer {
  private readonly transport;
  constructor(
    smtpUrl: string,
    private readonly from: string,
  ) {
    this.transport = nodemailer.createTransport(smtpUrl);
  }

  async send(m: Mail) {
    const info = await this.transport.sendMail({
      from: { name: m.fromName, address: this.from },
      to: m.to,
      replyTo: m.replyTo,
      subject: m.subject,
      text: m.text,
    });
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
