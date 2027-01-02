'use strict';

function createLogMailer({ logger, production }) {
  return {
    // No letter leaves this mailer; production routes must say so instead of pretending.
    configured: false,
    async sendPasswordReset({ to, link, expiresAt }) {
      const detail = production ? '' : ` ${link}`;
      logger.info?.(`mail stub: password reset for ${to}, valid until ${expiresAt.toISOString()}${detail}`);
    },
    async sendEmailConfirmation({ to, link, expiresAt }) {
      const detail = production ? '' : ` ${link}`;
      logger.info?.(`mail stub: email confirmation for ${to}, valid until ${expiresAt.toISOString()}${detail}`);
    },
    async sendProjectInvitation({ to, link, projectTitle }) {
      logger.info?.(`mail stub: invitation to "${projectTitle}" for ${to}${production ? '' : ` ${link}`}`);
    },
    async sendCommentNotice({ to, projectTitle }) {
      logger.info?.(`mail stub: comment in "${projectTitle}" for ${to}`);
    },
    async sendRegistrationNotice({ to }) {
      logger.info?.(`mail stub: registration attempt notice for ${to}`);
    },
  };
}

module.exports = { createLogMailer };
