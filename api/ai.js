const nodemailer = require('nodemailer');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  if (!process.env.APP_PASSCODE || req.headers['x-pass'] !== process.env.APP_PASSCODE)
    return res.status(401).json({ error: 'Wrong access code' });
  const { GMAIL_USER: user, GMAIL_APP_PASSWORD: pass } = process.env;
  if (!user || !pass)
    return res.status(500).json({ error: 'Gmail is not set up. Add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel, then redeploy.' });
  const { to, subject, body, filename, pdf } = req.body || {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to || '') || !subject || !body)
    return res.status(400).json({ error: 'Need a valid recipient, subject and message' });
  try {
    const t = nodemailer.createTransport({ service: 'gmail', auth: { user, pass: pass.replace(/\s/g, '') } });
    await t.sendMail({
      from: user, to,
      subject: String(subject).slice(0, 200),
      text: String(body).slice(0, 5000),
      attachments: pdf ? [{ filename: String(filename || 'Resume.pdf').slice(0, 80), content: pdf, encoding: 'base64', contentType: 'application/pdf' }] : []
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'Gmail refused: ' + e.message });
  }
};
