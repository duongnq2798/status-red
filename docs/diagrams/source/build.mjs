/** Writes docs/diagrams/<name>.svg for every file in drawings/. Names after the command build only those. */
import { readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const all = readdirSync(new URL('drawings/', import.meta.url)).map((file) => file.replace(/\.mjs$/, ''));
const names = process.argv.length > 2 ? process.argv.slice(2) : all;
const unknown = names.filter((name) => !all.includes(name));
if (unknown.length) {
  console.error(`No drawing called ${unknown.join(', ')}. There are: ${all.join(', ')}`);
  process.exit(1);
}

for (const name of names) {
  try {
    const { default: diagram } = await import(`./drawings/${name}.mjs`);
    const svg = diagram.finish();
    writeFileSync(fileURLToPath(new URL(`../${name}.svg`, import.meta.url)), svg);
    console.log(`${name}.svg  ${diagram.width} x ${diagram.height}  ${Math.round(svg.length / 1024)} KB`);
  } catch (error) {
    console.error(`\n${name}: ${error.name === 'Refused' ? error.message : error.stack}`);
    process.exitCode = 1;
  }
}
