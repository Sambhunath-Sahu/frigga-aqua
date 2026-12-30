import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let transport;
export const setTransport = (t) => { transport = t; }; // used by tests

function getTransport() {
  transport ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    connectionTimeout: 10000,
  });
  return transport;
}

const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function sendEmail({ to, subject, body, link, linkText = 'Open Frigga Aqua' }) {
  const url = link && (link.startsWith('http') ? link : `${env.CLIENT_URL}${link}`);
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0b2545">
    <h2 style="color:#0369a1">Frigga Aqua</h2><h3>${esc(subject)}</h3><p>${esc(body)}</p>
    ${url ? `<p><a href="${esc(url)}" style="background:#0369a1;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">${esc(linkText)}</a></p>` : ''}
    <p style="color:#64748b;font-size:12px">One Platform. Every Water Need.</p></div>`;
  return getTransport().sendMail({ from: env.EMAIL_FROM, to, subject, text: [body, url].filter(Boolean).join('\n\n'), html });
}
