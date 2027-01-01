'use strict';

// The actions that reach the audit log. The log keeps ids, roles and times, never addresses, letters or the text of a diagram.
const AUDIT_ACTIONS = [
  'project.created',
  'project.updated',
  'project.trashed',
  'project.restored',
  'member.role_changed',
  'member.removed',
  'member.left',
  'invitation.created',
  'invitation.revoked',
  'invitation.accepted',
  'invitation.declined',
];

function createAudit({ db, now }) {
  // `transaction` is optional: inside a transaction the record is kept or dropped together with the change.
  const record = ({ projectId, actorId, action, targetUserId = null, role = null }, transaction) =>
    db.ProjectAuditLog.create({ projectId, actorId, action, targetUserId, role, createdAt: new Date(now()) }, { transaction });
  return { record };
}

module.exports = { AUDIT_ACTIONS, createAudit };
