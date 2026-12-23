'use strict';

// Requests to the AI per account and UTC day, kept in the database so a restart or a second instance does not give them back.
function createAiUsage({ db, now }) {
  return {
    async take(userId, limit) {
      const t = new Date(now());
      const day = t.toISOString().slice(0, 10);
      const resetAt = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1)).toISOString();
      return db.transaction(async (transaction) => {
        const [row] = await db.AiUsage.findOrCreate({ where: { userId, day }, defaults: { count: 0 }, transaction, lock: transaction.LOCK.UPDATE });
        if (row.count >= limit) return { ok: false, limit, resetAt };
        await row.update({ count: row.count + 1 }, { transaction });
        return { ok: true, limit, resetAt };
      });
    },
  };
}

module.exports = { createAiUsage };
