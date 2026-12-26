import { writePages } from './build-pages.js';

const written = await writePages();
written.forEach((path) => console.log(`site/${path}`));
