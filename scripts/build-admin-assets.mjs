import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, '.worker-assets');
const editor = join(root, 'admin-worker');
const admin = await readFile(join(editor, 'index.html'), 'utf8');
if (!admin.includes('id="loginForm"') || /http-equiv=["']refresh/i.test(admin)) {
    throw new Error('Worker assets must include the real admin login page.');
}
await stat(join(editor, 'admin.js'));

await rm(output, { force: true, recursive: true });
await mkdir(output);
const filter = source => !source.endsWith('/.DS_Store') && !source.endsWith('/vault.js');
for (const path of ['index.html', 'enquiry-relay.html', 'assets', 'css', 'data', 'js']) {
    await cp(join(root, path), join(output, path), { recursive: true, filter });
}
await cp(editor, join(output, 'admin'), { recursive: true, filter });
