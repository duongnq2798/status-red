/** Writes docs/diagrams/<name>.svg for every file in drawings/. Names after the command build only those. */
import { readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const wanted = process.argv.slice(2);
const names = readdirSync(new URL('drawings/', import.meta.url))
  .map((file) => file.replace(/\.mjs$/, ''))
  .filter((name) => !wanted.length || wanted.includes(name));

for (const name of names) {
  try {
    const { default: diagram } = await import(`./drawings/${name}.mjs`);
    const svg = diagram.finish();
    writeFileSync(fileURLToPath(new URL(`../${name}.svg`, import.meta.url)), svg);
    console.log(`${name}.svg  ${diagram.width} x ${diagram.height}  ${Math.round(svg.length / 1024)} KB`);
  } catch (error) {
    console.error(`\n${name}: ${error.message}`);
    process.exitCode = 1;
  }
}
