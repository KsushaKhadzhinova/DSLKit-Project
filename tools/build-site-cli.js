import { buildSite } from './build-site.js';

const sizes = await buildSite();
Object.entries(sizes.pages).forEach(([name, bytes]) => console.log(`dist/js/${name}.js ${bytes} bytes plus shared chunks`));
console.log(`dist/css/style.css ${sizes.style} bytes`);
