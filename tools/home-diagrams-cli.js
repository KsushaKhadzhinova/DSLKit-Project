import { mkdirSync, writeFileSync } from 'node:fs';
import { homeDiagrams } from './home-diagrams.js';

mkdirSync('site/images/home', { recursive: true });
for (const [name, svg] of Object.entries(homeDiagrams())) writeFileSync(`site/images/home/${name}`, svg);
