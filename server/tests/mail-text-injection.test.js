'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mailText = require('../src/mail-text');

test('an invitation letter keeps a project title and a name on one line', () => {
  const letter = mailText.inviteLetter({
    link: 'https://dslkit.app/app/dashboard.html#invitations',
    expiresAt: new Date('2027-01-10T00:00:00Z'),
    language: 'en',
    projectTitle: 'Plan\r\nBcc: evil@example.test',
    inviterName: 'Ann\nDelete this',
    role: 'viewer',
  });
  assert.doesNotMatch(letter.subject, /[\r\n]/);
  assert.match(letter.subject, /Plan Bcc: evil@example\.test/);
  assert.equal(letter.text.split('\n').length, 3);
});
