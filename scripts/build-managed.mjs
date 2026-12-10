import {copyFile, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {build} from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'output/managed-exam');
await mkdir(output, {recursive: true});
await Promise.all([
  build({
    absWorkingDir: root,
    entryPoints: {'managed-exam': 'src/managed/index.js'},
    outdir: output, bundle: true, format: 'esm', target: 'es2022',
  }),
  build({
    absWorkingDir: root,
    entryPoints: ['src/managed/managed-exam.css'],
    outdir: output, bundle: true, target: 'es2022',
  }),
  ...['demo.html', 'demo.js', 'fixture-adapter.js'].map(file => copyFile(path.join(root, 'examples/managed-exam', file), path.join(output, file))),
  copyFile(path.join(root, 'LICENSE'), path.join(output, 'LICENSE')),
]);
console.log('Built Managed Exam module, stylesheet, and local demo in output/managed-exam/.');
