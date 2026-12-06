import { readFileSync, readdirSync } from 'node:fs';
import { checkAll, formatReport } from './design-check.js';

const dir = new URL('../site/css/', import.meta.url);
const sheets = Object.fromEntries(readdirSync(dir).map((name) => [name, readFileSync(new URL(name, dir), 'utf8')]));
const found = checkAll(sheets);
console.log(formatReport(found));
process.exitCode = found.length === 0 ? 0 : 1;
