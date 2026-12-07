import 'dotenv/config';
import { sendAuthEmail } from '../src/auth/auth.service.js';
import { Resend } from 'resend';

async function main() {
  const resendApiKey = process.env.RESEND_API_KEY!;
  const from = process.env.SENDER_EMAIL!;
  const to = 'adejumoadeyemi32@gmail.com';
  const resend = new Resend(resendApiKey);
  const email = await sendAuthEmail(
    resend,
    from,
    to,
    'Reset your Cadence password',
    `<p>Hello there,</p><p>Click the link below to reset your Cadence password:</p><p><a href="/">Reset password</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
  );
  console.log(email);
}

main();
