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

const CONFIRM = {
  ru: {
    subject: 'DSLKit: подтверждение почты',
    text: (link, until) =>
      `Для подтверждения почты и входа в DSLKit откройте ссылку:\n${link}\nДействует до ${until}. Если регистрацию начали не вы, письмо можно удалить.`,
  },
  en: {
    subject: 'DSLKit: confirm your email',
    text: (link, until) =>
      `To confirm your email and sign in to DSLKit, open the link:\n${link}\nExpires at ${until}. If you did not start the registration, delete this letter.`,
  },
};

const NOTICE = {
  ru: {
    subject: 'DSLKit: попытка регистрации',
    text: (link) =>
      `Кто-то пытался зарегистрироваться в DSLKit с этой почтой, но аккаунт уже есть. Если это были вы, войдите или восстановите пароль:\n${link}\nЕсли нет, ничего делать не нужно.`,
  },
  en: {
    subject: 'DSLKit: registration attempt',
    text: (link) =>
      `Someone tried to register at DSLKit with this email, but an account already exists. If it was you, sign in or recover the password:\n${link}\nIf not, no action is needed.`,
  },
};

function confirmLetter({ link, expiresAt, language }) {
  const words = CONFIRM[language] ?? CONFIRM.ru;
  return { subject: words.subject, text: words.text(link, expiresAt.toISOString()) };
}

function noticeLetter({ link, language }) {
  const words = NOTICE[language] ?? NOTICE.ru;
  return { subject: words.subject, text: words.text(link) };
}

// The three account letters on top of a plain transport.
function accountMailer(mailer) {
  const post = (letter) => (mail) => mailer.send({ to: mail.to, ...letter(mail) });
  return { sendPasswordReset: post(resetLetter), sendEmailConfirmation: post(confirmLetter), sendRegistrationNotice: post(noticeLetter) };
}

module.exports = { resetLetter, confirmLetter, noticeLetter, accountMailer };
