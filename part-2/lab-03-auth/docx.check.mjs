import { fileURLToPath } from 'node:url';
import { docxSuite } from '../../tools/part2/docx-suite.js';

// Layout of report.docx, run with `npm run test:docx`. It is not part of `npm test` yet: some pages are filled less than required.
process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
docxSuite('part-2/lab-03-auth');
