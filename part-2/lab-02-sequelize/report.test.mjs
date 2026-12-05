import { fileURLToPath } from 'node:url';
import { docxSuite } from '../../tools/part2/docx-suite.js';
import { reportSuite } from '../../tools/part2/report-suite.js';

// The suite reads files relative to the repository root, so `npm test` works from this folder too.
process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
reportSuite('part-2/lab-02-sequelize', { questions: 10, database: true });
docxSuite('part-2/lab-02-sequelize');
