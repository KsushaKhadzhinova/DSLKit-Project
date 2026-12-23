'use strict';
const { Op } = require('sequelize');

const DELAY = 60_000;
const LIMIT = 8;
const LEASE = 5 * DELAY;

// Plain text only: the user's words are never put into a subject line.
function ownerMail(row, owner) {
  const lines = [`Kind: ${row.kind}`, `Language: ${row.language}`, `Reply to: ${row.email ?? '-'}`, `Account: ${row.userId ?? 'guest'}`, '', row.message];
  if (row.tech) lines.push('', `Technical: ${row.tech}`);
  if (row.diagram) lines.push('', 'Diagram:', row.diagram);
  return { to: owner, subject: `DSLKit feedback: ${row.kind}`, text: lines.join('\n') };
}

async function deliverFeedback({ db, mailer, now = Date.now }) {
  const { FeedbackReport } = db;
  const due = await FeedbackReport.findAll({
    where: { nextAttemptAt: { [Op.lte]: new Date(now()) }, attempts: { [Op.lt]: LIMIT }, ownerSentAt: null },
    order: [
      ['nextAttemptAt', 'ASC'],
      ['id', 'ASC'],
    ],
    limit: 10,
  });
  for (const row of due) {
    const lease = new Date(now() + LEASE);
    const [claimed] = await FeedbackReport.update({ nextAttemptAt: lease }, { where: { id: row.id, nextAttemptAt: row.nextAttemptAt } });
    if (!claimed) continue;
    const where = { id: row.id, nextAttemptAt: lease };
    try {
      await mailer.send(ownerMail(row, mailer.owner));
      await FeedbackReport.update({ ownerSentAt: new Date(now()) }, { where });
    } catch {
      // Stays in the table; the next round retries with growing pauses.
    }
    const attempts = row.attempts + 1;
    await FeedbackReport.update({ attempts, nextAttemptAt: new Date(now() + Math.min(60, 2 ** attempts) * DELAY) }, { where });
  }
}

module.exports = { deliverFeedback, ownerMail };
