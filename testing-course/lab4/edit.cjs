const fs = require('fs');
const sub = (file, from, to) => {
  const text = fs.readFileSync(file, 'utf8');
  const found = from instanceof RegExp ? from.test(text) : text.includes(from);
  if (!found) throw new Error(`${file}: ${from}`);
  fs.writeFileSync(
    file,
    text.replace(from, () => to),
  );
};
for (const [file, ru] of [
  ['README.md', true],
  ['README.en.md', false],
]) {
  sub(
    file,
    'git switch wip/testing-lab4-selenium\n```\n',
    'git switch wip/testing-lab4-selenium\n```\n\n' +
      (ru
        ? 'Если `git switch` отвечает, что ветка уже используется в другой рабочей папке (`already used by worktree`), перейдите в эту папку (её путь есть в сообщении и в `git worktree list`) и продолжайте с шага 2:\n\n```powershell\ncd .claude/worktrees/lab4-assignment-df6bfc\n```\n'
        : 'If `git switch` says the branch is already used by another working folder (`already used by worktree`), go to that folder (its path is in the message and in `git worktree list`) and continue with step 2:\n\n```powershell\ncd .claude/worktrees/lab4-assignment-df6bfc\n```\n'),
  );
  sub(
    file,
    'ℹ tests 4\nℹ pass 4',
    ru
      ? '✔ повтор: после сбоя браузера тест запускается заново\n✔ повтор: не больше трёх попыток\n✔ повтор: проваленная проверка не повторяется\nℹ tests 7\nℹ pass 7'
      : '✔ повтор: после сбоя браузера тест запускается заново\n✔ повтор: не больше трёх попыток\n✔ повтор: проваленная проверка не повторяется\nℹ tests 7\nℹ pass 7',
  );
  sub(
    file,
    /^\| `support\/server\.js` .*$/m,
    ru
      ? '| `support/server.js`      | запуск сайта на свободном порту или `BASE_URL` |\n| `support/session.js`     | новый браузер на тест, до 3 попыток при сбое самого браузера |\n| `tests/session.test.js`  | три проверки правила повтора, без браузера |'
      : '| `support/server.js`      | starts the site on a free port, or uses `BASE_URL` |\n| `support/session.js`     | a new browser per test, up to 3 attempts when the browser itself crashes |\n| `tests/session.test.js`  | three checks of the retry rule, no browser |',
  );
  sub(
    file,
    ru ? /^- 03\.12\.2026, Windows.*$/m : /^- 3 December 2026, Windows.*$/m,
    ru
      ? '- 03.12.2026, Windows 11, Node.js 24: пять прогонов подряд в Edge, по прогону в Firefox и Chrome, везде 7 из 7 (4 сценария и 3 проверки повтора).\n- Один раз на загруженной машине в Edge упал TC-WL-002: браузер перестал отвечать (`NoSuchSessionError`, `Unable to receive message from renderer`). Теперь при таком сбое тест запускается заново в новом браузере (не более 3 попыток, в выводе есть строка о повторе), а проваленная проверка не повторяется. Сам сбой повторно воспроизвести не удалось.'
      : '- 3 December 2026, Windows 11, Node.js 24: five Edge runs in a row, one Firefox and one Chrome run, 7 of 7 each (4 scenarios and 3 retry checks).\n- Once, on a busy machine, TC-WL-002 failed in Edge because the browser stopped answering (`NoSuchSessionError`, `Unable to receive message from renderer`). Such a crash now restarts the test in a new browser (3 attempts at most, the output says so); a failed assertion is never retried. The crash itself could not be reproduced.',
  );
  sub(file, ru ? /^- Chrome не проверялся.*\n/m : /^- Chrome was not tried.*\n/m, '');
}
sub(
  'THEORY.md',
  '| `@BeforeEach`        | `beforeEach()`                                                 |',
  '| `@BeforeEach`        | `beforeEach()` (здесь функция `onForm` вокруг теста)           |',
);
sub('THEORY.en.md', /^(\| `@BeforeEach` +\| `beforeEach\(\)`)/m, '| `@BeforeEach`              | `beforeEach()` (here the `onForm` wrapper)');
for (const [file, ru] of [
  ['THEORY.md', true],
  ['THEORY.en.md', false],
])
  sub(
    file,
    ru ? '**Зачем headless?**' : '**Why headless?**',
    ru
      ? '**Не прячет ли повтор дефекты?** Нет: заново запускается только тест, в котором умер сам браузер (`support/session.js`). Проваленная проверка падает с первого раза.\n\n**Зачем headless?**'
      : '**Does the retry hide defects?** No: only a test whose browser itself died is started again (`support/session.js`). A failed assertion fails the first time.\n\n**Why headless?**',
  );
