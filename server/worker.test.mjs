import assert from 'node:assert/strict';
import { generateKeyPairSync, pbkdf2Sync } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { blobSha } from './github.mjs';
import worker from './worker.mjs';

const origin = 'https://editor.example.test';
const repo = '/repos/XiaoCaoLSJ/TSJ';
const password = 'only-for-isolated-test';
const salt = '44194b33b109423087b6dba45dad1839';
const master = JSON.parse(await readFile(new URL('../data/site.json', import.meta.url)));
const english = JSON.parse(await readFile(new URL('../data/i18n/en.json', import.meta.url)));
const contents = new Map();
const commits = new Map();
const commit = 'a'.repeat(40);
const batchCommit = 'b'.repeat(40);
const baseTree = 'c'.repeat(40);
const batchTree = 'd'.repeat(40);
const previousCommit = 'e'.repeat(40);
let head = commit;
let staged = [];
let advances = 0;
let rejectRefUpdate = false;
let published = false;
let deployment = 'failure';
const liveAt = '2026-12-01T03:05:00Z';
let writes = 0;
let reruns = 0;
let allowed = true;
let redirectTokenRequest = false;
const mp4 = Buffer.concat([
    Buffer.from([0, 0, 0, 16]), Buffer.from('ftypisom'), Buffer.alloc(4),
    Buffer.from([0, 0, 0, 9]), Buffer.from('moov.'),
    Buffer.from([0, 0, 0, 9]), Buffer.from('mdat.'),
]);

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const env = {
    ADMIN_PASSWORD_HASH: salt + '.' + pbkdf2Sync(password, Buffer.from(salt, 'hex'), 100000, 32, 'sha256').toString('hex'),
    SESSION_SECRET: 'test-session-signing-secret-longer-than-32',
    GITHUB_APP_ID: '123',
    GITHUB_INSTALLATION_ID: '456',
    GITHUB_APP_PRIVATE_KEY: privateKey.export({ format: 'pem', type: 'pkcs8' }),
    LOGIN_LIMIT: { limit: async () => ({ success: allowed }) },
    ASSETS: { fetch: async () => new Response('asset') }
};

async function stored(path, config, asBytes = false) {
    const bytes = asBytes ? Buffer.from(config, 'base64') : Buffer.from(JSON.stringify(config, null, 2) + '\n');
    const record = { sha: await blobSha(bytes), content: bytes.toString('base64') };
    contents.set(path, record);
    return record;
}

async function mockFetch(input, options = {}) {
    const url = new URL(input);
    if (url.origin === 'https://raw.githubusercontent.com') {
        assert.match(url.pathname, /^\/XiaoCaoLSJ\/TSJ\/a{40}\/assets\/uploads\/[a-f0-9-]{36}\.mp4$/);
        const record = contents.get(url.pathname.split('/').slice(4).join('/'));
        assert.deepEqual(Buffer.from(record.content, 'base64'), mp4);
        if (options.method === 'HEAD') return new Response(null, { headers: { 'Content-Length': mp4.length, 'Accept-Ranges': 'bytes' } });
        assert.equal(options.headers.get('Range'), 'bytes=0-7');
        return new Response(mp4.subarray(0, 8), { status: 206, headers: { 'Content-Range': 'bytes 0-7/' + mp4.length } });
    }
    if (url.origin === 'https://xiaocaolsj.github.io') {
        const record = contents.get(url.pathname.replace('/TSJ/', ''));
        return new Response(published && record ? Buffer.from(record.content, 'base64') : '', { status: published && record ? 200 : 404 });
    }
    assert.equal(url.origin, 'https://api.github.com');
    assert.equal(options.redirect, 'manual');
    const body = options.body && JSON.parse(options.body);
    const path = url.pathname;
    if (path === '/app/installations/456/access_tokens') {
        assert.match(options.headers.Authorization, /^Bearer ey/);
        assert.deepEqual(body.repositories, ['TSJ']);
        if (redirectTokenRequest) return Response.redirect('https://elsewhere.example.test/', 302);
        return Response.json({ token: 'fake-installation-token', expires_at: new Date(Date.now() + 3600000).toISOString() });
    }
    assert.equal(options.headers.Authorization, 'Bearer fake-installation-token');
    const git = repo + '/git';
    if (path === git + '/ref/heads/main') return Response.json({ object: { sha: head } });
    if (path === git + '/commits/' + head) return Response.json({ tree: { sha: head === commit ? baseTree : batchTree } });
    if (path === git + '/trees/' + (head === commit ? baseTree : batchTree)) {
        return Response.json({ tree: Array.from(contents, ([path, entry]) => ({ path, sha: entry.sha })) });
    }
    if (path === git + '/trees') {
        assert.equal(body.base_tree, baseTree);
        staged = body.tree;
        return Response.json({ sha: batchTree }, { status: 201 });
    }
    if (path === git + '/commits') {
        assert.deepEqual(body.parents, [head]);
        assert.equal(body.tree, batchTree);
        assert.match(body.message, /^TSJ-Operator: TSJ_DSG$/m);
        return Response.json({ sha: batchCommit }, { status: 201 });
    }
    if (path === git + '/refs/heads/main') {
        assert.deepEqual(body, { sha: batchCommit, force: false });
        if (rejectRefUpdate) return new Response(null, { status: 422 });
        for (const entry of staged) {
            await stored(entry.path, Buffer.from(entry.content).toString('base64'), true);
        }
        head = batchCommit;
        advances++;
        return Response.json({ object: { sha: head } });
    }
    if (path.startsWith(repo + '/contents/')) {
        const file = path.slice((repo + '/contents/').length);
        if (options.method === 'GET') {
            if (url.searchParams.get('ref') === previousCommit) {
                const before = file === 'data/site.json'
                    ? { ...master, meta: { ...master.meta, title: 'Previous' }, _meta: { generatedAt: 'previous' } }
                    : { ...english, _meta: { generatedAt: 'previous' } };
                return Response.json({ content: Buffer.from(JSON.stringify(before)).toString('base64') });
            }
            const record = contents.get(file);
            return record ? Response.json(record) : new Response(null, { status: 404 });
        }
        const previous = contents.get(file);
        if (previous && previous.sha !== body.sha) return new Response(null, { status: 409 });
        assert.equal(body.branch, 'main');
        if (file.startsWith('data/')) assert.match(body.message, /^TSJ-Operator: TSJ_DSG$/m);
        writes++;
        const record = await stored(file, body.content, true);
        commits.set(file, commit);
        return Response.json({ content: record, commit: { sha: commit } });
    }
    if (path === repo + '/commits') {
        if (url.searchParams.get('path') === 'data') return Response.json([{
            sha: commit, commit: { committer: { date: '2026-12-01T03:04:05Z' }, message: 'content: publish website draft\nDetails' }
        }]);
        return Response.json([{ sha: commits.get(url.searchParams.get('path')) }]);
    }
    if (path === repo + '/commits/' + commit) return Response.json({
        commit: { committer: { date: '2026-12-01T03:04:05Z' } },
        parents: [{ sha: previousCommit }],
        files: [
            { filename: 'data/site.json', additions: 1, deletions: 1, patch: '-  "title": "Previous"\n+  "title": "Updated"' },
            { filename: 'data/i18n/en.json', additions: 1, deletions: 1 },
            { filename: 'index.html', additions: 1, deletions: 0, patch: '+ unrelated' }
        ]
    });
    if (path === repo + '/deployments') return Response.json([{ id: 123 }]);
    if (path === repo + '/deployments/123/statuses') {
        return Response.json([{ state: deployment, created_at: liveAt }]);
    }
    if (path === repo + '/branches/main') return Response.json({ commit: { sha: commit } });
    if (path === repo + '/actions/runs') return Response.json({ workflow_runs: [{
        id: 456, head_sha: commit, head_branch: 'main', name: 'pages build and deployment', status: 'completed', conclusion: 'failure'
    }] });
    if (path === repo + '/actions/runs/456/rerun') { reruns++; return new Response(null, { status: 201 }); }
    assert.fail('Unexpected mock request: ' + path);
}

function call(path, { method = 'GET', session, body, from = origin } = {}) {
    return worker.fetch(new Request(origin + path, {
        method,
        headers: { Origin: from, ...(session ? { Cookie: session } : {}) },
        body: body instanceof Uint8Array ? body : body === undefined ? undefined : JSON.stringify(body)
    }), env);
}

test('enquiry relay serves HTML and restricts who can embed it', async () => {
    const html = '<!doctype html><title>TSJ relay</title>';
    const assets = {
        fetch: async request => new URL(request.url).pathname.endsWith('.html')
            ? new Response(null, { status: 307, headers: { Location: '/enquiry-relay' } })
            : new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    };
    const redirect = await worker.fetch(new Request(origin + '/enquiry-relay.html'), { ASSETS: assets });
    assert.equal(redirect.status, 307);
    assert.equal(redirect.headers.get('Location'), '/enquiry-relay');
    const response = await worker.fetch(new Request(origin + '/enquiry-relay'), { ASSETS: assets });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Content-Type'), /^text\/html/);
    assert.equal(response.headers.get('Content-Security-Policy'), 'frame-ancestors https://xiaocaolsj.github.io https://tsjtaoshuoju.com https://www.tsjtaoshuoju.com');
    assert.equal(await response.text(), html);
});

test('authenticated editor publishes safely and verifies the matching live bytes', async t => {
    t.mock.method(globalThis, 'fetch', mockFetch);
    const insecure = origin.replace('https:', 'http:');
    const redirect = await worker.fetch(new Request(insecure + '/admin/'), env);
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.get('Location'), origin + '/admin/');
    assert.equal((await worker.fetch(new Request(insecure + '/api/login', { method: 'POST' }), env)).status, 426);
    const first = await stored('data/site.json', master);
    const translation = await stored('data/i18n/en.json', english);
    assert.equal((await call('/api/content?file=site')).status, 401);
    assert.equal((await call('/api/history')).status, 401);
    assert.equal((await call('/api/login', { method: 'POST', from: 'https://other.test', body: {} })).status, 403);
    allowed = false;
    assert.equal((await call('/api/login', { method: 'POST', body: {} })).status, 429);
    allowed = true;
    assert.equal((await call('/api/login', { method: 'POST', body: { user: 'TSJ_DSG', password: 'wrong' } })).status, 401);
    const login = await call('/api/login', { method: 'POST', body: { user: 'TSJ_DSG', password } });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('Set-Cookie');
    assert.match(cookie, /HttpOnly; SameSite=Strict.*Secure/);
    assert.doesNotMatch(await login.text(), /token|secret/i);
    const browserLogin = (value, from = origin) => worker.fetch(new Request(origin + '/api/login', {
        method: 'POST',
        headers: { Origin: from, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ user: 'TSJ_DSG', password: value })
    }), env);
    const formLogin = await browserLogin(password);
    assert.equal(formLogin.status, 303);
    assert.equal(formLogin.headers.get('Location'), '/admin/');
    assert.match(formLogin.headers.get('Set-Cookie'), /HttpOnly/);
    const invalidForm = await browserLogin('wrong');
    assert.equal(invalidForm.headers.get('Location'), '/admin/?login=failed');
    assert.equal(invalidForm.headers.get('Set-Cookie'), null);
    assert.equal((await browserLogin(password, 'https://elsewhere.example.test')).status, 403);
    const session = cookie.split(';')[0];
    assert.equal((await call('/api/content?file=../admin', { session })).status, 400);
    redirectTokenRequest = true;
    assert.equal((await call('/api/content?file=site', { session })).status, 502);
    redirectTokenRequest = false;
    const loaded = await call('/api/content?file=site', { session });
    assert.equal(loaded.status, 200);
    assert.deepEqual(await loaded.json(), { config: master, sha: first.sha });
    const history = await call('/api/history', { session });
    assert.deepEqual(await history.json(), [{ label: 'V1.0', version: commit, time: '2026-12-01T03:04:05Z', title: 'content: publish website draft' }]);
    const details = await call('/api/history?version=' + commit, { session });
    assert.deepEqual(await details.json(), { time: '2026-12-01T03:04:05Z', files: [{
        file: 'site', sections: ['meta'], additions: 1, deletions: 1, patch: '-  "title": "Previous"\n+  "title": "Updated"'
    }, { file: 'en', sections: [], additions: 1, deletions: 1, patch: '' }] });
    assert.equal((await call('/api/history?version=invalid', { session })).status, 400);
    const bad = structuredClone(master);
    bad.hero.slides[0].primaryHref = 'java\tscript:alert(1)';
    const put = (file, body) => call('/api/content?file=' + file, { method: 'PUT', session, body });
    assert.equal((await put('site', { expectedSha: first.sha, config: bad })).status, 400);

    const changed = { ...master, meta: { ...master.meta, title: '审核后的中文内容' } };
    const payload = { expectedSha: first.sha, config: changed };
    const response = await put('site', payload);
    assert.equal(response.status, 200);
    const release = await response.json();
    assert.equal(release.commit, commit);
    assert.equal(writes, 1);
    assert.deepEqual(await (await put('site', payload)).json(), release);
    assert.equal(writes, 1);
    assert.equal((await put('site', { ...payload, config: master })).status, 409);
    assert.equal((await put('en', { expectedSha: translation.sha, sourceSha: first.sha, config: english })).status, 409);
    const reviewedEnglish = { ...english, meta: { ...english.meta, title: 'Reviewed English' } };
    assert.equal((await put('en', { expectedSha: translation.sha, sourceSha: release.sha, config: reviewedEnglish })).status, 200);
    assert.equal(writes, 2);
    assert.equal((await call('/api/image', { method: 'POST', session, body: Uint8Array.from([60, 115, 118, 103, 62]) })).status, 400);
    const image = await call('/api/image', { method: 'POST', session, body: Uint8Array.from([137,80,78,71,13,10,26,10]) });
    assert.equal(image.status, 200);
    assert.match((await image.json()).url, /XiaoCaoLSJ\/TSJ\/[a-f0-9]{40}\/assets\/uploads\/[a-f0-9-]+\.png$/);
    const video = options => call('/api/video', { method: 'POST', body: mp4, ...options });
    assert.equal((await video()).status, 401);
    assert.equal((await video({ session, from: 'https://other.test' })).status, 403);
    assert.equal((await video({ session, body: mp4.subarray(0, 16) })).status, 400);
    assert.equal((await video({ session, body: new Uint8Array(12 * 1024 * 1024 + 1) })).status, 413);
    const uploaded = await video({ session });
    assert.equal(uploaded.status, 200);
    const videoUrl = (await uploaded.json()).url;
    const metadata = await worker.fetch(new Request(videoUrl, { method: 'HEAD' }), env);
    assert.equal(metadata.status, 200);
    assert.equal(metadata.headers.get('Content-Type'), 'video/mp4');
    assert.equal(metadata.headers.get('Accept-Ranges'), 'bytes');
    const segment = await worker.fetch(new Request(videoUrl, { headers: { Range: 'bytes=0-7' } }), env);
    assert.equal(segment.status, 206);
    assert.equal(segment.headers.get('Content-Range'), 'bytes 0-7/' + mp4.length);
    assert.deepEqual(Buffer.from(await segment.arrayBuffer()), mp4.subarray(0, 8));
    assert.equal((await call('/media/video/invalid')).status, 404);

    const status = () => call('/api/deployment?' + new URLSearchParams(release), { session });
    assert.deepEqual(await (await status()).json(), { state: 'failed' });
    const retry = await call('/api/deployment/retry', { method: 'POST', session, body: { commit } });
    assert.equal(retry.status, 200);
    assert.equal(reruns, 1);
    deployment = 'in_progress';
    assert.deepEqual(await (await status()).json(), { state: 'pending' });
    published = true;
    assert.deepEqual(await (await status()).json(), { state: 'live' });
    deployment = 'success';
    assert.deepEqual(await (await status()).json(), { state: 'live', liveAt });
    published = false;
    assert.deepEqual(await (await status()).json(), { state: 'pending' });
    published = true;
    deployment = 'in_progress';

    const enFile = 'data/i18n/en.json';
    const frFile = 'data/i18n/fr.json';
    const beforeEnglish = contents.get(enFile);
    const beforeFrench = await stored(frFile, { meta: { title: 'Avant' } });
    const drafts = [
        { file: 'en', expectedSha: beforeEnglish.sha, config: { meta: { title: 'Batch reviewed' } } },
        { file: 'fr', expectedSha: beforeFrench.sha, config: { meta: { title: 'Vérifié' } } }
    ];
    const publishAll = (drafts, sourceSha = release.sha) => call('/api/translations', {
        method: 'PUT', session, body: { sourceSha, drafts }
    });
    assert.equal((await publishAll(drafts, first.sha)).status, 409);
    assert.equal((await publishAll([drafts[0], { ...drafts[1], expectedSha: 'e'.repeat(40) }])).status, 409);
    assert.equal(staged.length, 0);
    rejectRefUpdate = true;
    assert.equal((await publishAll(drafts)).status, 409);
    assert.equal(advances, 0);
    assert.equal(contents.get(enFile), beforeEnglish);
    assert.equal(contents.get(frFile), beforeFrench);
    rejectRefUpdate = false;
    const batch = await publishAll(drafts);
    assert.equal(batch.status, 200);
    const receipts = { releases: [
        { file: 'en', sha: contents.get(enFile).sha, commit: batchCommit },
        { file: 'fr', sha: contents.get(frFile).sha, commit: batchCommit }
    ] };
    assert.deepEqual(await batch.json(), receipts);
    assert.deepEqual(await (await publishAll(drafts)).json(), receipts);
    assert.equal(advances, 1);
    for (const receipt of receipts.releases) {
        const check = await call('/api/deployment?' + new URLSearchParams(receipt), { session });
        assert.deepEqual(await check.json(), { state: 'live' });
    }
    const storefront = JSON.parse(await readFile(new URL('../data/storefront.json', import.meta.url)));
    const storefrontPath = 'data/storefront.json';
    const previousStorefront = await stored(storefrontPath, storefront);
    const editorConfig = await (await call('/api/content?file=storefront&editorial=1', { session })).json();
    assert.equal(editorConfig.config.editorial.brand.name, master.brand.name);
    assert.equal(editorConfig.config.editorial.popup.enabled, undefined);
    assert.equal(editorConfig.sha, previousStorefront.sha);
    const draft = {
        expectedSha: previousStorefront.sha,
        edits: [{ kind: 'company', id: 0, field: 'name', value: '新版公司名称' },
            { kind: 'product', id: storefront.products[0].id, field: 'video', value: videoUrl },
            { kind: 'footer', id: 0, field: 'about', value: 'New shared footer' }],
        translations: [{ key: 'company.name', language: 'en', source: '新版公司名称', text: 'New company name' }]
    };
    const staleTranslation = { ...draft, translations: [{ ...draft.translations[0], source: '旧版' }] };
    assert.equal((await put('storefront', staleTranslation)).status, 400);
    assert.equal(contents.get(storefrontPath), previousStorefront);
    const storefrontResponse = await put('storefront', draft);
    assert.equal(storefrontResponse.status, 200);
    const storefrontRelease = await storefrontResponse.json();
    const publishedStorefront = JSON.parse(Buffer.from(contents.get(storefrontPath).content, 'base64'));
    assert.equal(publishedStorefront.company.name, '新版公司名称');
    assert.equal(publishedStorefront.products[0].video, videoUrl);
    assert.equal(publishedStorefront.editorial.footer.about, 'New shared footer');
    assert.equal(publishedStorefront.translations['company.name'].languages.en, 'New company name');
    assert.deepEqual(await (await call('/api/deployment?' + new URLSearchParams(storefrontRelease), { session })).json(), { state: 'live' });

    const restoredCommit = 'f'.repeat(40);
    const restoreTree = '7'.repeat(40);
    const indexes = (records, parent) => ({ tree: [...records].map(([path, item]) => ({
        path, type: 'blob', mode: '100644', sha: item.sha,
    })), sha: parent });
    const unversioned = 'assets/new.jpg';
    const liveRecords = new Map(contents);
    liveRecords.set(unversioned, { sha: '8'.repeat(40) });
    const previousRecords = new Map(liveRecords);
    previousRecords.set('data/site.json', first);
    previousRecords.set(storefrontPath, previousStorefront);
    previousRecords.delete(frFile);
    previousRecords.delete(unversioned);
    let restored = false;
    globalThis.fetch = async (input, options) => {
        const path = new URL(input).pathname;
        const git = repo + '/git';
        if (path.startsWith(repo + '/compare/')) return Response.json({ status: 'ahead' });
        if (path === git + '/commits/' + previousCommit) return Response.json({ tree: { sha: restoreTree } });
        if (path === git + '/trees/' + restoreTree) return Response.json(indexes(previousRecords, restoreTree));
        if (path === git + '/trees/' + batchTree) return Response.json(indexes(liveRecords, batchTree));
        if (path === git + '/trees' && options.method === 'POST') {
            const body = JSON.parse(options.body);
            assert.equal(body.base_tree, batchTree);
            assert.deepEqual(body.tree.map(({ path, sha }) => [path, sha]), [
                ['data/site.json', first.sha], [frFile, null], [storefrontPath, previousStorefront.sha]
            ]);
            return Response.json({ sha: restoreTree });
        }
        if (path === git + '/commits' && options.method === 'POST') {
            const body = JSON.parse(options.body);
            assert.deepEqual(body.parents, [batchCommit]);
            assert.match(body.message, /TSJ-Operator: TSJ_DSG/);
            assert.match(body.message, new RegExp('TSJ-Restored-Version: ' + previousCommit));
            return Response.json({ sha: restoredCommit });
        }
        if (path === git + '/refs/heads/main') {
            assert.deepEqual(JSON.parse(options.body), { sha: restoredCommit, force: false });
            contents.delete(frFile);
            restored = true;
            return Response.json({ object: { sha: restoredCommit } });
        }
        return mockFetch(input, options);
    };
    const plan = await (await call('/api/history/restore?version=' + previousCommit, { session })).json();
    assert.deepEqual(plan, { head: batchCommit, files: [
        { file: 'site', removed: false }, { file: 'fr', removed: true }, { file: 'storefront', removed: false }
    ] });
    const restore = expectedHead => call('/api/history/restore', {
        method: 'POST', session, body: { version: previousCommit, expectedHead }
    });
    assert.equal((await restore(commit)).status, 409);
    assert.equal(restored, false);
    const result = await (await restore(plan.head)).json();
    assert.equal(restored, true);
    assert.deepEqual(result.releases[1], { file: 'fr', sha: 'removed', commit: restoredCommit, restore: true });
    const statusQuery = new URLSearchParams({ ...result.releases[1], restore: '1' });
    assert.deepEqual(await (await call('/api/deployment?' + statusQuery, { session })).json(), { state: 'pending' });
    deployment = 'success';
    assert.deepEqual(await (await call('/api/deployment?' + statusQuery, { session })).json(), { state: 'live', liveAt });
    assert.match((await call('/api/logout', { method: 'POST', session })).headers.get('Set-Cookie'), /Max-Age=0/);
});
