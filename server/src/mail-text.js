'use strict';

// The password reset letter in one language only: the one of the interface the person used.
const TEXTS = {
  ru: {
    subject: 'DSLKit: сброс пароля',
    text: (link, until) => `Ссылка для сброса пароля DSLKit:\n${link}\nДействует до ${until}.`,
  },
  en: {
    subject: 'DSLKit: password reset',
    text: (link, until) => `DSLKit password reset link:\n${link}\nExpires at ${until}.`,
  },
};

function resetLetter({ link, expiresAt, language }) {
  const words = TEXTS[language] ?? TEXTS.ru;
  return { subject: words.subject, text: words.text(link, expiresAt.toISOString()) };
}

module.exports = { resetLetter };
