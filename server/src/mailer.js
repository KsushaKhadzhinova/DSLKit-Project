'use strict';

function createLogMailer({ logger, production }) {
  return {
    async sendPasswordReset({ to, link, expiresAt }) {
      const detail = production ? '' : ` ${link}`;
      logger.info?.(`mail stub: password reset for ${to}, valid until ${expiresAt.toISOString()}${detail}`);
    },
  };
}

module.exports = { createLogMailer };
