import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { createMailer } from '../../server/lib/mailer.js';

test('mail really goes out through SMTP_URL, from MAIL_FROM', async (t) => {
  let got = '';
  const server = net.createServer((socket) => {
    let inData = false;
    socket.write('220 test\r\n');
    socket.on('data', (chunk) => {
      got += chunk;
      if (inData) { if (/\r\n\.\r\n$/.test(got)) { inData = false; socket.write('250 ok\r\n'); } return; }
      inData = /^DATA/i.test(chunk);
      socket.write(inData ? '354 go\r\n' : '250 ok\r\n');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); t.after(() => server.close());
  const mailer = createMailer({ smtpUrl: `smtp://127.0.0.1:${server.address().port}`, mailFrom: 'BlazeTV <hello@blaze.example>' });
  await mailer.sendMail({ to: 'mia@example.test', subject: 'Hi', text: 'Your link' });
  assert.match(got, /MAIL FROM:<hello@blaze\.example>/); assert.match(got, /RCPT TO:<mia@example\.test>/); assert.match(got, /Your link/);
});

test('no SMTP_URL means no mailer; half a setup is an error', () => {
  assert.equal(createMailer({ smtpUrl: null, mailFrom: null }), null);
  assert.throws(() => createMailer({ smtpUrl: 'smtp://x', mailFrom: null }), /MAIL_FROM/);
});
