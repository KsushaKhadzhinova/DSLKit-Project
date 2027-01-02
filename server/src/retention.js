'use strict';
const { Op } = require('sequelize');

// Keeps the request log and the refresh-token and password-reset tables from growing without bound.
async function purgeOldRecords({ db, config, now }) {
  const t = now();
  const logs = await db.RequestLog.destroy({ where: { createdAt: { [Op.lt]: new Date(t - config.limits.logRetentionDays * 86400_000) } } });
  const tokens = await db.RefreshToken.destroy({ where: { expiresAt: { [Op.lt]: new Date(t) } } });
  const resets = await db.PasswordReset.destroy({ where: { expiresAt: { [Op.lt]: new Date(t) } } });
  await db.RateLimit.destroy({ where: { resetAt: { [Op.lte]: new Date(t) } } });
  await db.EmailConfirmation.destroy({ where: { expiresAt: { [Op.lt]: new Date(t) } } });
  await db.ProjectInvitation.destroy({ where: { expiresAt: { [Op.lt]: new Date(t) } } });
  // An account that never confirmed its address frees the address again.
  await db.User.destroy({ where: { emailVerifiedAt: null, createdAt: { [Op.lt]: new Date(t - config.limits.unconfirmedAccountDays * 86400_000) } } });
  const trashed = await db.Project.destroy({ where: { deletedAt: { [Op.lt]: new Date(t - config.limits.trashDays * 86400_000) } } });
  const waitlist = await db.WaitlistRequest.destroy({ where: { createdAt: { [Op.lt]: new Date(t - config.limits.waitlistRetentionDays * 86400_000) } } });
  await db.FeedbackReport.destroy({ where: { createdAt: { [Op.lt]: new Date(t - config.limits.feedbackRetentionDays * 86400_000) } } });
  await db.ProjectAuditLog.destroy({ where: { createdAt: { [Op.lt]: new Date(t - config.limits.auditRetentionDays * 86400_000) } } });
  // Finished background jobs (done or failed) are kept for a while so clients can read the result.
  const jobs = await db.Job.destroy({
    where: { status: { [Op.in]: ['done', 'failed'] }, finishedAt: { [Op.lt]: new Date(t - config.limits.jobsRetentionDays * 86400_000) } },
  });
  return { logs, tokens, resets, trashed, waitlist, jobs };
}

module.exports = { purgeOldRecords };
