'use strict';
const { Op } = require('sequelize');
const { ConfigError } = require('./config');

const DELAY = 60_000;
const LIMIT = 8;
const LEASE = 5 * DELAY;
const TIMEOUT = 15_000;

const DEFAULT_FROM = 'DSLKit <hello@dslkit.app>';

const resend =
  ({ apiKey, from, fetchImpl }) =>
  async ({ to, subject, text }) => {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    if (!response.ok) throw Object.assign(new Error('Mail provider refused the message'), { name: 'MailProviderRefused', status: response.status });
    return { accepted: [to] };
  };

function waitlistMailer(env, fetchImpl = globalThis.fetch) {
  const { RESEND_API_KEY, MAIL_FROM = DEFAULT_FROM, MAIL_OWNER_TO } = env;
  if (!RESEND_API_KEY || RESEND_API_KEY === 'change-me') return null;
  if (!MAIL_OWNER_TO || MAIL_OWNER_TO === 'change-me' || !MAIL_FROM) {
    const error = new ConfigError('Invalid mail configuration');
    error.variable = 'RESEND_API_KEY';
    throw error;
  }
  return { send: resend({ apiKey: RESEND_API_KEY, from: MAIL_FROM, fetchImpl }), owner: MAIL_OWNER_TO };
}

function applicantMail(row) {
  const russian = row.language === 'ru';
  return {
    to: row.email,
    subject: russian ? 'DSLKit: заявка получена' : 'DSLKit: application received',
    text: russian ? 'Спасибо. Мы получили вашу заявку на DSLKit.' : 'Thank you. We received your DSLKit application.',
  };
}

function ownerMail(row, owner) {
  return {
    to: owner,
    subject: 'DSLKit: new application',
    text: ['New DSLKit application', row.name, row.email, row.notation, String(row.team), row.comment].join('\n'),
  };
}

async function deliverWaitlist({ db, mailer, now = Date.now }) {
  const { WaitlistRequest } = db;
  const due = await WaitlistRequest.findAll({
    where: {
      nextAttemptAt: { [Op.lte]: new Date(now()) },
      attempts: { [Op.lt]: LIMIT },
      [Op.or]: [{ applicantSentAt: null }, { ownerSentAt: null }],
    },
    order: [
      ['nextAttemptAt', 'ASC'],
      ['id', 'ASC'],
    ],
    limit: 10,
  });
  for (const row of due) {
    const lease = new Date(now() + LEASE);
    const [claimed] = await WaitlistRequest.update({ nextAttemptAt: lease }, { where: { id: row.id, nextAttemptAt: row.nextAttemptAt } });
    if (!claimed) continue;
    const where = { id: row.id, nextAttemptAt: lease };
    for (const [field, message] of [
      ['applicantSentAt', applicantMail(row)],
      ['ownerSentAt', ownerMail(row, mailer.owner)],
    ]) {
      if (row[field]) continue;
      try {
        await mailer.send(message);
      } catch {
        continue;
      }
      await WaitlistRequest.update({ [field]: new Date(now()) }, { where });
    }
    const attempts = row.attempts + 1;
    await WaitlistRequest.update({ attempts, nextAttemptAt: new Date(now() + Math.min(60, 2 ** attempts) * DELAY) }, { where });
  }
}

module.exports = { waitlistMailer, deliverWaitlist };
