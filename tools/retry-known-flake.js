// Usage in a CI step: node tools/retry-known-flake.js <flake id>... -- <command> [args]
// Runs the command; if it fails with one of the listed known flakes (tools/ci-retry.js), runs it once more.
import { runWithRetry } from './ci-retry.js';

const argv = process.argv.slice(2);
const split = argv.indexOf('--');
if (split < 1 || split === argv.length - 1) throw new Error('Usage: retry-known-flake.js <flake id>... -- <command> [args]');
process.exit(runWithRetry(argv[split + 1], argv.slice(split + 2), argv.slice(0, split)));
