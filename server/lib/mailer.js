import nodemailer from 'nodemailer';

/** Returns something with sendMail({ to, subject, text }), or null when no mail server is set up. */
export function createMailer({ smtpUrl, mailFrom }) {
  if (!smtpUrl) return null;
  if (!mailFrom) throw new Error('SMTP_URL is set but MAIL_FROM is not. Set MAIL_FROM to the address our mail comes from.');
  return nodemailer.createTransport(smtpUrl, { from: mailFrom });
}
