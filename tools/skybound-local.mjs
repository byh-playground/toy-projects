// Build a self-contained local preview which works over file:// without CORS.
import { build } from 'esbuild';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
const textures = {};
for (const name of await readdir('skybound/textures')) {
  const key = 'textures/' + name;
  textures[key] = 'data:image/jpeg;base64,' + (await readFile('skybound/' + key)).toString('base64');
}
const app = await build({
  entryPoints: ['skybound/main.js'],
  bundle: true,
  write: false,
  minify: true,
  format: 'iife',
});
const html = await readFile('skybound/index.html', 'utf8');
const license = await readFile('skybound/THREE-LICENSE.txt', 'utf8');
const kit = await readFile('shared/gamekit.js', 'utf8');
const body =
  '/* ' +
  license +
  ' */\n' +
  kit +
  '\n;globalThis.skyboundAssets=' +
  JSON.stringify(textures) +
  ';\n' +
  app.outputFiles[0].text;
await mkdir('_site', { recursive: true });
await writeFile(
  '_site/Skybound.html',
  html.slice(0, html.indexOf('<script')) +
    '<script>' +
    body.replaceAll('</script', '<\\/script') +
    '</script></html>',
);
