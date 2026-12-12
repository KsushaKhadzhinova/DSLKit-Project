'use strict';

function createLogMailer({ logger, production }) {
  return {
    // No letter leaves this mailer; production routes must say so instead of pretending.
    configured: false,
    async sendPasswordReset({ to, link, expiresAt }) {
      const detail = production ? '' : ` ${link}`;
      logger.info?.(`mail stub: password reset for ${to}, valid until ${expiresAt.toISOString()}${detail}`);
    },
  };
}

module.exports = { createLogMailer };
