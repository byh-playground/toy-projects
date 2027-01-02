import { readFile, writeFile, copyFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const out = '_site';
const run = (...args) => execFileSync(process.execPath, args, { stdio: 'inherit' });
run('tools/gamekit.mjs', '--check');
await mkdir(out, { recursive: true });
const home = await readFile('index.html', 'utf8');
await writeFile(join(out, 'index.html'), home.replaceAll('/index.html"', '/"'));
const toys = (await readdir('.', { withFileTypes: true })).filter(
    (d) => d.isDirectory() && home.includes('./' + d.name + '/index.html'),
);
if (!toys.length) throw Error('No linked toys');
for (const { name } of toys) {
    const dir = join(out, name);
    await mkdir(dir, { recursive: true });
    let html = await readFile(join(name, 'index.html'), 'utf8');
    html = html
        .replace('<html lang=ko>', '<html lang=ko><head>')
        .replace('</style>', '</style></head><body>')
        .replace('</html>', '</body></html>');
    if (name === 'twist-paint') {
        const sources = await Promise.all(
            ['balance', 'terrain', 'field', 'physics', 'army', 'simulation'].map((path) =>
                readFile(join(name, path + '.js'), 'utf8'),
            ),
        );
        html = html.replace(/<script src="(?:physics|army|simulation)\.js"><\/script>/g, '');
        await writeFile(
            join(dir, 'worker-source.js'),
            'globalThis.toySource=' + JSON.stringify(sources.join('\n')) + ';',
        );
        html = html.replace('<script src="host.js">', '<script src="worker-source.js"></script><script src="host.js">');
    }
    const modules = [];
    if (name === 'skybound') {
        await mkdir(join(dir, 'textures'), {recursive:true});
        for(const path of await readdir(join(name,'textures')))
            await copyFile(join(name,'textures',path),join(dir,'textures',path));
        html = html.replace('../node_modules/three/build/three.module.js', './three.module.js');
        for (const path of await readdir(name)) {
            if (path.endsWith('.js')) modules.push(path);
        }
        modules.push('three.module.js', 'three.core.js');
        for (const path of modules) {
            const source = path.startsWith('three.') ? 'node_modules/three/build' : name;
            await copyFile(join(source, path), join(dir, path));
        }
    }
    const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
    for (const path of scripts)
        if (path !== 'worker-source.js') await copyFile(join(name, path), join(dir, path.split('/').pop()));
    html = html.replaceAll('../shared/gamekit.js', 'gamekit.js');
    await writeFile(join(dir, 'index.html'), html);
    for (const asset of ['cover.png', 'THREE-LICENSE.txt']) {
        if ((await readdir(name)).includes(asset)) await copyFile(join(name, asset), join(dir, asset));
    }
    const build = '.browser-kit/browser-build.mjs';
    const config = join('.browser-kit', name + '.json');
    await writeFile(config, JSON.stringify({ classic: true }));
    run(build, 'stage', dir, config);
    for (const path of scripts) await unlink(join(dir, path.split('/').pop()));
    for (const path of modules) await unlink(join(dir, path));
    run(build, 'verify', dir, config);
}
