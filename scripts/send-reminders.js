#!/usr/bin/env node
/* Household Accounts – daily reminder job.
   Reads the household books from Firebase, works out what is due (see reminders-core.js)
   and sends one email and/or WhatsApp message per person.
   This repository is public, so the job never prints names, amounts or contacts in its log.

   Secrets (GitHub → Settings → Secrets and variables → Actions):
     FIREBASE_SERVICE_ACCOUNT  whole JSON key file from Firebase → Project settings → Service accounts
     GMAIL_USER                Gmail address that sends the emails
     GMAIL_APP_PASSWORD        16-letter app password for that Gmail account
     WA_TOKEN, WA_PHONE_ID, WA_TEMPLATE, WA_LANG (optional)  WhatsApp Cloud API

   Local test without sending anything:
     node scripts/send-reminders.js --sample sample.json --today 2026-12-08            */
const path = require('path');
const R = require(path.join(__dirname, '..', 'reminders-core.js'));

const args = process.argv.slice(2);
const arg = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const SAMPLE = arg('--sample');
const env = process.env;
const FORCE = env.FORCE === 'true' || args.includes('--force');
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const TODAY = arg('--today') || todayIST();
const log = (...a) => console.log('[reminders]', ...a);

async function loadBooks() {
  if (SAMPLE) return { S: JSON.parse(require('fs').readFileSync(SAMPLE, 'utf8')), db: null };
  if (!env.FIREBASE_SERVICE_ACCOUNT) { log('Not set up yet: FIREBASE_SERVICE_ACCOUNT secret is missing. Nothing sent.'); return null; }
  const admin = require('firebase-admin');
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT)) });
  const db = admin.firestore();
  const main = await db.doc('books/main').get();
  if (!main.exists) { log('The books are empty. Nothing sent.'); return null; }
  const S = main.data();
  const tx = await db.collection('books/main/txns').get();
  S.txns = tx.docs.flatMap(d => d.data().list || []);
  return { S, db };
}

async function sendEmail(t, to, subject, text) {
  await t.sendMail({ from: `"Household Accounts" <${env.GMAIL_USER}>`, to, subject, text });
}

async function sendWhatsApp(phone, oneLine) {
  const body = {
    messaging_product: 'whatsapp', to: phone, type: 'template',
    template: { name: env.WA_TEMPLATE, language: { code: env.WA_LANG || 'en' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: oneLine.replace(/[\n\t]+/g, ' ').replace(/ {4,}/g, '   ').slice(0, 1000) }] }] }
  };
  const r = await fetch(`https://graph.facebook.com/v21.0/${env.WA_PHONE_ID}/messages`, {
    method: 'POST', headers: { Authorization: 'Bearer ' + env.WA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error('WhatsApp HTTP ' + r.status);
}

(async () => {
  const loaded = await loadBooks();
  if (!loaded) return;
  const { S, db } = loaded;
  if (db && !FORCE) {
    const prev = await db.doc('books/remlog').get();
    if (prev.exists && prev.data().lastRun === TODAY) { log('Already sent today. Nothing sent.'); return; }
  }
  const plan = R.plan(S, TODAY);
  const set = plan.set;
  log(`Date ${TODAY}: ${plan.items.length} reminder(s) for ${plan.recipients.length} person(s).`);

  const canEmail = set.email && env.GMAIL_USER && env.GMAIL_APP_PASSWORD;
  const canWA = set.whatsapp && env.WA_TOKEN && env.WA_PHONE_ID && env.WA_TEMPLATE;
  let transport = null;
  if (canEmail && !SAMPLE) transport = require('nodemailer').createTransport({ service: 'gmail', auth: { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD } });

  let emails = 0, was = 0; const problems = [];
  for (const r of plan.recipients) {
    const m = R.message(r.name, r.items, TODAY);
    if (SAMPLE) { console.log(`\n--- to ${r.name} <${r.email || 'no email'}> +${r.phone || 'no phone'}\n${m.subject}\n${m.text}`); continue; }
    if (canEmail && r.email) { try { await sendEmail(transport, r.email, m.subject, m.text); emails++; } catch (e) { problems.push('email failed'); } }
    if (canWA && r.phone) { try { await sendWhatsApp(r.phone, m.oneLine); was++; } catch (e) { problems.push(String(e.message || 'WhatsApp failed')); } }
  }
  if (!canEmail) problems.push('email not set up');
  if (!canWA) problems.push('WhatsApp not set up');
  log(`Sent ${emails} email(s) and ${was} WhatsApp message(s).${problems.length ? ' Notes: ' + [...new Set(problems)].join(', ') : ''}`);
  if (db) await db.doc('books/remlog').set({ lastRun: TODAY, at: new Date().toISOString(), emails, whatsapps: was, due: plan.items.length, note: [...new Set(problems)].join(', ') });
})().catch(e => { console.error('[reminders] Failed:', e.message); process.exitCode = 1; });
