const clean = (text, max) =>
  String(text ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '?')
    .slice(0, max);

// Security events go to the AuditEvents table. The detail is short text without passwords, tokens or codes.
// The journal is mandatory: a failed write is thrown, so the request answers 500 and the action that is in the same
// transaction (see transaction.js) is rolled back. Working without the journal is not allowed.
const createAudit = ({ AuditEvent }) => ({
  record: async (type, { userId, actorId, ip, detail } = {}) => {
    await AuditEvent.create({ type, userId: userId ?? null, actorId: actorId ?? null, ip: clean(ip, 64), detail: clean(detail, 500) });
  },
});

module.exports = { createAudit };
