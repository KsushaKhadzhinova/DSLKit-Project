'use strict';

// The money spent on the AI per month, kept in the database so a restart or a second instance does not forget it.
function createAiSpend({ db }) {
  const locked = async (month, transaction) => {
    const [row] = await db.AiSpend.findOrCreate({ where: { month }, defaults: { micro: 0 }, transaction, lock: transaction.LOCK.UPDATE });
    return row;
  };
  return {
    // Takes `amount` for the month unless that would pass `limit`; answers { ok, spent }.
    async reserve(month, amount, limit) {
      return db.transaction(async (transaction) => {
        const row = await locked(month, transaction);
        if (row.micro + amount > limit) return { ok: false, spent: row.micro };
        const spent = row.micro + amount;
        await row.update({ micro: spent }, { transaction });
        return { ok: true, spent };
      });
    },
    // Replaces a reservation by the real cost (delta may be negative); the sum never goes below zero.
    async adjust(month, delta) {
      return db.transaction(async (transaction) => {
        const row = await locked(month, transaction);
        const micro = Math.max(0, row.micro + delta);
        await row.update({ micro }, { transaction });
        return micro;
      });
    },
  };
}

module.exports = { createAiSpend };
