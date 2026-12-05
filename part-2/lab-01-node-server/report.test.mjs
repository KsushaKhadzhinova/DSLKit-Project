import { fileURLToPath } from 'node:url';
import { docxSuite } from '../../tools/part2/docx-suite.js';
import { reportSuite } from '../../tools/part2/report-suite.js';

// The suite reads files relative to the repository root, so `npm test` works from this folder too.
process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
// The condition has 16 control questions, the report answers n-1, n, n+1 of the variant.
reportSuite('part-2/lab-01-node-server', { questions: 16 });
docxSuite('part-2/lab-01-node-server');
