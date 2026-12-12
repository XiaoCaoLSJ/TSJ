import { createPrivateKey, sign } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

const repository = 'XiaoCaoLSJ/TSJ';
const branch = 'main';
const api = 'https://api.github.com';
/* Public origins in order of preference; the custom domain wins once it is live. */
const pagesOrigins = [
    'https://tsjtaoshuoju.com/',
    'https://xiaocaolsj.github.io/TSJ/'
];
let cachedToken;

export class ApiError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

async function request(path, options = {}, token) {
    const stage = path.endsWith('/access_tokens') ? 'installation-token' : 'repository-api';
    let response;
    try {
        response = await fetch(api + path, {
            method: options.method || 'GET',
            headers: {
                'User-Agent': 'TSJ-Website-Editor',
                Accept: 'application/vnd.github+json',
                Authorization: 'Bearer ' + token,
                ...(options.body ? { 'Content-Type': 'application/json' } : {})
            },
            body: options.body ? JSON.stringify(options.body) : undefined,
            redirect: 'manual',
            signal: AbortSignal.timeout(15000)
        });
    } catch (error) {
        console.error('TSJ request failed', stage, error?.name, error?.code);
        throw new ApiError(502, '暂时无法连接 GitHub，请稍后重试。');
    }
    if (response.status === 404 && options.optional) return null;
    if (!response.ok) {
        if (options.write && (response.status === 409 || options.refUpdate && response.status === 422)) throw new ApiError(409, '仓库内容已变化，请保留草稿并重新核对。');
        throw new ApiError(502, 'GitHub 暂时未能完成操作（' + response.status + '），请稍后重试。');
    }
    if (options.pagination) return { data: await response.json(), links: response.headers.get('Link') || '' };
    return [201, 204].includes(response.status) && !response.headers.get('Content-Type')?.includes('json') ? null : response.json();
}

async function getToken(env) {
    if (cachedToken?.expiresAt > Date.now() + 60000) return cachedToken.token;
    const now = Math.floor(Date.now() / 1000);
    const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
    const message = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iat: now - 60, exp: now + 540, iss: env.GITHUB_APP_ID });
    let jwt;
    try {
        const key = createPrivateKey(env.GITHUB_APP_PRIVATE_KEY);
        jwt = message + '.' + sign('RSA-SHA256', Buffer.from(message), key).toString('base64url');
    } catch (error) {
        console.error('TSJ request failed', 'app-signing', error?.name, error?.code);
        throw new ApiError(502, 'GitHub 发布应用签名失败，请联系网站维护人员。');
    }
    const result = await request('/app/installations/' + env.GITHUB_INSTALLATION_ID + '/access_tokens', {
        method: 'POST', body: { repositories: ['TSJ'], permissions: { contents: 'write', deployments: 'read', actions: 'write' } }
    }, jwt);
    cachedToken = { token: result.token, expiresAt: Date.parse(result.expires_at) };
    return cachedToken.token;
}

function encodedPath(path) {
    return path.split('/').map(encodeURIComponent).join('/');
}

const contentFile = /^(?:data\/(site|storefront)|data\/i18n\/([a-z]{2,3}(?:-[a-z0-9]{2,8})?))\.json$/i;
const commitId = /^[a-f0-9]{40}$/;

function actorMessage(message, actor) {
    return actor ? message + '\n\nTSJ-Operator: ' + actor : message;
}

export function contentPath(file) {
    if (file === 'site') return 'data/site.json';
    if (file === 'storefront') return 'data/storefront.json';
    if (/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(file || '')) return 'data/i18n/' + file + '.json';
    throw new ApiError(400, '无法识别要编辑的内容。');
}

async function content(path, token, ref = branch) {
    return request('/repos/' + repository + '/contents/' + encodedPath(path) + '?ref=' + ref, { optional: true }, token);
}

export async function readContent(file, env) {
    const path = contentPath(file);
    const result = await content(path, await getToken(env));
    if (!result && ['site', 'storefront'].includes(file)) throw new ApiError(502, '仓库中找不到网站内容。');
    return { config: result ? JSON.parse(Buffer.from(result.content, 'base64').toString('utf8')) : {}, sha: result?.sha || null };
}

export async function contentHistory(version, env) {
    const repo = '/repos/' + repository;
    const token = await getToken(env);
    if (!version) {
        const pageSize = 30;
        const path = repo + '/commits?sha=' + branch + '&path=data&per_page=' + pageSize;
        const { data: commits, links } = await request(path, { pagination: true }, token);
        const lastPage = links.match(/<[^>]*[?&]page=(\d+)[^>]*>;\s*rel="last"/)?.[1];
        let total = commits.length;
        if (lastPage && Number(lastPage) > 1) {
            const oldest = await request(path + '&page=' + lastPage, {}, token);
            total = (Number(lastPage) - 1) * pageSize + oldest.length;
        }
        return commits.map((item, index) => ({
            label: 'V1.' + (total - index - 1),
            version: item.sha,
            time: item.commit.committer.date,
            title: item.commit.message.split('\n')[0],
            actor: item.commit.message.match(/^TSJ-Operator: (TSJ_DSG(?:_2)?)$/m)?.[1]
        }));
    }
    if (!/^[0-9a-f]{40}$/.test(version)) throw new ApiError(400, '版本编号无效。');
    const entry = await request(repo + '/commits/' + version, {}, token);
    const parent = entry.parents?.[0]?.sha;
    const files = (entry.files || []).filter(item => /^data\/(?:site|storefront|i18n\/[\w-]+)\.json$/.test(item.filename));
    const readVersion = async (filename, ref) => {
        if (!ref) return {};
        const result = await content(filename, token, ref);
        return result ? JSON.parse(Buffer.from(result.content, 'base64').toString('utf8')) : {};
    };
    return {
        time: entry.commit.committer.date,
        files: await Promise.all(files.map(async item => {
            const [before, after] = await Promise.all([
                readVersion(item.previous_filename || item.filename, parent),
                readVersion(item.filename, version)
            ]);
            const sections = [...new Set([...Object.keys(before), ...Object.keys(after)])]
                .filter(key => !key.startsWith('_') && !isDeepStrictEqual(before[key], after[key]));
            return {
                file: item.filename === 'data/site.json' ? 'site' : item.filename.split('/').pop().slice(0, -5),
                sections,
                additions: item.additions,
                deletions: item.deletions,
                patch: (item.patch || '').slice(0, 12000)
            };
        }))
    };
}

export async function blobSha(bytes) {
    const prefix = new TextEncoder().encode('blob ' + bytes.length + '\0');
    const blob = new Uint8Array(prefix.length + bytes.length);
    blob.set(prefix);
    blob.set(bytes, prefix.length);
    return Buffer.from(await crypto.subtle.digest('SHA-1', blob)).toString('hex');
}

export async function publishContent(file, config, expectedSha, sourceSha, env, actor) {
    const path = contentPath(file);
    if (file !== 'site' && file !== 'storefront') {
        const { config: site, sha } = await readContent('site', env);
        if (sha !== sourceSha) throw new ApiError(409, '中文母版已有更新，请备份译文后再按最新版核对。');
        if (file === site.i18n?.source || !site.i18n?.languages?.some(item => item.code === file)) {
            throw new ApiError(400, '该语言没有配置译文。');
        }
    }
    const token = await getToken(env);
    const bytes = Buffer.from(JSON.stringify(config, null, 2) + '\n');
    if (bytes.length > (file === 'storefront' ? 850000 : 400000)) throw new ApiError(413, '内容文件超过大小限制。');
    const hash = await blobSha(bytes);
    const current = await content(path, token);
    if (current?.sha === hash) {
        const [commit] = await request('/repos/' + repository + '/commits?sha=' + branch + '&per_page=1&path=' + encodedPath(path), {}, token);
        if (!commit?.sha) throw new ApiError(502, '无法确认本次提交，请重试。');
        return { file, sha: hash, commit: commit.sha };
    }
    if ((current?.sha || null) !== expectedSha) throw new ApiError(409, '已有更新版本。请先备份草稿，再读取最新版并合并修改。');
    const result = await request('/repos/' + repository + '/contents/' + encodedPath(path), {
        method: 'PUT', write: true,
        body: {
            branch, content: bytes.toString('base64'), ...(expectedSha ? { sha: expectedSha } : {}),
            message: actorMessage(file === 'site' ? 'content: publish website draft' :
                file === 'storefront' ? 'content: 更新新版官网展示' : 'content: publish ' + file + ' translation', actor)
        }
    }, token);
    return { file, sha: result.content.sha, commit: result.commit.sha };
}

export async function publishTranslations(drafts, sourceSha, env, actor) {
    const token = await getToken(env);
    const git = '/repos/' + repository + '/git';
    const ref = await request(git + '/ref/heads/' + branch, {}, token);
    const head = ref.object.sha;
    const master = await content('data/site.json', token, head);
    if (master?.sha !== sourceSha) throw new ApiError(409, '中文母版已有更新，请核对后重新生成译文。');

    const site = JSON.parse(Buffer.from(master.content, 'base64').toString('utf8'));
    const languages = site.i18n.languages.filter(item => item.code !== site.i18n.source);
    if (drafts.some(draft => !languages.some(lang => lang.code === draft.file))) {
        throw new ApiError(400, '包含尚未配置的语言。');
    }

    const parent = await request(git + '/commits/' + head, {}, token);
    const tree = await request(git + '/trees/' + parent.tree.sha + '?recursive=1', {}, token);
    if (tree.truncated) throw new ApiError(502, '暂时无法核对所有译文版本，请重试。');
    const entries = new Map(tree.tree.map(item => [item.path, item.sha]));
    const updates = await Promise.all(drafts.map(async draft => {
        const path = contentPath(draft.file);
        const text = JSON.stringify(draft.config, null, 2) + '\n';
        const bytes = Buffer.from(text);
        if (bytes.length > 400000) throw new ApiError(413, '有译文文件超过大小限制。');
        const sha = await blobSha(bytes);
        const current = entries.get(path) || null;
        if (current !== sha && current !== draft.expectedSha) {
            throw new ApiError(409, '已有译文被更新，请备份草稿，再读取最新版并核对。');
        }
        return { file: draft.file, path, sha, text, changed: sha !== current };
    }));

    const changes = updates.filter(item => item.changed);
    let commit = head;
    if (changes.length) {
        const next = await request(git + '/trees', {
            method: 'POST',
            body: {
                base_tree: parent.tree.sha,
                tree: changes.map(item => ({ path: item.path, mode: '100644', type: 'blob', content: item.text }))
            }
        }, token);
        const result = await request(git + '/commits', {
            method: 'POST', body: { message: actorMessage('content: publish reviewed translations', actor), tree: next.sha, parents: [head] }
        }, token);
        await request(git + '/refs/heads/' + branch, {
            method: 'PATCH', write: true, refUpdate: true, body: { sha: result.sha, force: false }
        }, token);
        commit = result.sha;
    }
    return { releases: updates.map(item => ({ file: item.file, sha: item.sha, commit })) };
}

export async function restoreContent(version, env, expectedHead, actor) {
    if (!commitId.test(version || '') || (expectedHead !== undefined && !commitId.test(expectedHead || ''))) {
        throw new ApiError(400, '版本编号无效。');
    }
    const token = await getToken(env);
    const repo = '/repos/' + repository;
    const git = repo + '/git';
    const ref = await request(git + '/ref/heads/' + branch, {}, token);
    const head = ref.object.sha;
    if (expectedHead !== undefined && head !== expectedHead) throw new ApiError(409, '已有新版本，请重新核对后再恢复。');
    if (version === head) return { head, files: [] };
    const comparison = await request(repo + '/compare/' + version + '...' + head + '?per_page=1', { optional: true }, token);
    if (comparison?.status !== 'ahead') throw new ApiError(400, '只能恢复官网的历史版本。');

    async function versionFiles(commit) {
        const entry = await request(git + '/commits/' + commit, {}, token);
        const tree = await request(git + '/trees/' + entry.tree.sha + '?recursive=1', {}, token);
        if (tree.truncated) throw new ApiError(502, '暂时无法核对历史文件，请重试。');
        return { tree: entry.tree.sha, files: new Map(tree.tree.filter(item => item.type === 'blob' && item.mode === '100644' && contentFile.test(item.path))
            .map(item => [item.path, item.sha])) };
    }

    const [current, selected] = await Promise.all([versionFiles(head), versionFiles(version)]);
    if (!['data/site.json', 'data/storefront.json'].every(path => selected.files.has(path))) {
        throw new ApiError(400, '该版本早于新版官网，无法完整恢复网站内容。');
    }
    const paths = [...new Set([...current.files.keys(), ...selected.files.keys()])];
    const changes = paths.filter(path => current.files.get(path) !== selected.files.get(path)).map(path => ({
        path, file: path.match(contentFile).slice(1).find(Boolean), sha: selected.files.get(path) ?? null,
    }));
    if (expectedHead === undefined || !changes.length) {
        return { head, files: changes.map(({ file, sha }) => ({ file, removed: sha === null })) };
    }

    const next = await request(git + '/trees', { method: 'POST', body: {
        base_tree: current.tree, tree: changes.map(({ path, sha }) => ({ path, mode: '100644', type: 'blob', sha })),
    } }, token);
    const result = await request(git + '/commits', { method: 'POST', body: {
        message: actorMessage('content: 恢复历史版本\n\nTSJ-Restored-Version: ' + version, actor),
        tree: next.sha, parents: [head],
    } }, token);
    await request(git + '/refs/heads/' + branch, {
        method: 'PATCH', write: true, refUpdate: true, body: { sha: result.sha, force: false },
    }, token);
    return { releases: changes.map(({ file, sha }) => ({ file, sha: sha ?? 'removed', commit: result.sha, restore: true })) };
}

export async function uploadImage(bytes, env, actor) {
    const ascii = (start, stop) => String.fromCharCode(...bytes.subarray(start, stop));
    const type = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'jpg' :
        bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((n, i) => bytes[i] === n) ? 'png' :
        ['GIF87a', 'GIF89a'].includes(ascii(0, 6)) ? 'gif' :
        ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP' ? 'webp' : '';
    if (!type) throw new ApiError(400, '请选择 JPG、PNG、GIF 或 WebP 图片。');
    const { commit, path } = await uploadMedia(bytes, type, 'image', env, actor);
    return { url: 'https://raw.githubusercontent.com/' + repository + '/' + commit + '/' + path };
}

async function uploadMedia(bytes, extension, kind, env, actor) {
    const path = 'assets/uploads/' + crypto.randomUUID() + '.' + extension;
    const result = await request('/repos/' + repository + '/contents/' + path, {
        method: 'PUT', write: true,
        body: { branch, content: Buffer.from(bytes).toString('base64'), message: actorMessage('assets: upload editor ' + kind, actor) }
    }, await getToken(env));
    return { commit: result.commit.sha, path };
}

function isMp4(bytes) {
    if (bytes.length < 16) return false;
    const box = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const ascii = (start, stop) => String.fromCharCode(...bytes.subarray(start, stop));
    const firstSize = box.getUint32(0);
    if (firstSize < 16 || firstSize % 4 || ascii(4, 8) !== 'ftyp' || ascii(8, 12) === 'qt  ') return false;
    let hasMetadata = false;
    let hasMedia = false;
    let offset = firstSize;
    while (offset + 8 <= bytes.length) {
        const size = box.getUint32(offset);
        const kind = ascii(offset + 4, offset + 8);
        const headerSize = size === 1 ? 16 : 8;
        if (offset + headerSize > bytes.length) return false;
        const length = size === 1 ? Number(box.getBigUint64(offset + 8)) : size || bytes.length - offset;
        if (length < headerSize || length > bytes.length - offset) return false;
        if (length > headerSize && kind === 'moov') hasMetadata = true;
        if (length > headerSize && kind === 'mdat') hasMedia = true;
        offset += length;
    }
    return offset === bytes.length && hasMetadata && hasMedia;
}

export async function uploadVideo(bytes, env, origin, actor) {
    if (!isMp4(bytes)) throw new ApiError(400, '请选择完整的 MP4 视频文件。');
    const { commit, path } = await uploadMedia(bytes, 'mp4', 'video', env, actor);
    return { url: origin + '/media/video/' + commit + '/' + path.split('/').pop() };
}

export async function streamVideo(request, commit, filename) {
    const headers = new Headers();
    const range = request.headers.get('Range');
    if (range && /^bytes=(?:\d+-\d*|-\d+)$/.test(range)) headers.set('Range', range);
    const source = 'https://raw.githubusercontent.com/' + repository + '/' + commit + '/assets/uploads/' + filename;
    const upstream = await fetch(source, { method: request.method, headers, redirect: 'error', signal: AbortSignal.timeout(20000) });
    if (![200, 206, 416].includes(upstream.status)) {
        await upstream.body?.cancel();
        return new Response(null, { status: upstream.status === 404 ? 404 : 502 });
    }
    const videoHeaders = new Headers({ 'Content-Type': 'video/mp4', 'X-Content-Type-Options': 'nosniff' });
    for (const name of ['Accept-Ranges', 'Content-Range', 'Content-Length']) {
        if (upstream.headers.has(name)) videoHeaders.set(name, upstream.headers.get(name));
    }
    if (upstream.ok) videoHeaders.set('Cache-Control', 'public, max-age=31536000, immutable');
    return new Response(upstream.body, { status: upstream.status, headers: videoHeaders });
}

export async function deploymentStatus(file, sha, commit, env, restored = false) {
    const path = contentPath(file);
    const removed = restored && sha === 'removed' && !['site', 'storefront'].includes(file);
    if (!commitId.test(commit || '') || !removed && !commitId.test(sha || '')) throw new ApiError(400, '发布记录格式不正确。');
    let matchesPublishedFile = false;
    for (const base of pagesOrigins) {
        const verification = new URL(path, base);
        verification.searchParams.set('revision', sha);
        try {
            const response = await fetch(verification, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
            if (removed ? response.status === 404 : response.ok && await blobSha(new Uint8Array(await response.arrayBuffer())) === sha) {
                matchesPublishedFile = true;
                break;
            }
        } catch { /* try the next public origin */ }
    }
    try {
        const token = await getToken(env);
        const [deployment] = await request('/repos/' + repository + '/deployments?environment=github-pages&per_page=1&sha=' + commit, {}, token);
        const statuses = deployment
            ? await request('/repos/' + repository + '/deployments/' + deployment.id + '/statuses?per_page=10', {}, token) : [];
        const [status] = statuses;
        const success = statuses.find(item => item.state === 'success' && Number.isFinite(Date.parse(item.created_at)));
        if (matchesPublishedFile && (!restored || success)) {
            return success ? { state: 'live', liveAt: success.created_at } : { state: 'live' };
        }
        if (['error', 'failure'].includes(status?.state)) return { state: 'failed' };
        if (status?.state === 'inactive') return success ? { state: 'superseded', liveAt: success.created_at } : { state: 'superseded' };
        return { state: 'pending' };
    } catch (error) {
        if (matchesPublishedFile && !restored) return { state: 'live' };
        throw error;
    }
}


export async function retryDeployment(commit, env) {
    if (!/^[0-9a-f]{40}$/.test(commit || '')) throw new ApiError(400, '发布记录格式不正确。');
    const token = await getToken(env);
    const base = '/repos/' + repository;
    const head = await request(base + '/branches/' + branch, {}, token);
    if (head.commit.sha !== commit) {
        throw new ApiError(409, '仓库已提交更新版本，请检查较新的发布记录。');
    }
    const { workflow_runs: runs } = await request(base + '/actions/runs?per_page=20&head_sha=' + commit, {}, token);
    const run = runs.find(item => item.head_sha === commit && item.head_branch === branch &&
        item.name === 'pages build and deployment' && item.status === 'completed' &&
        ['failure', 'timed_out', 'cancelled'].includes(item.conclusion));
    if (!run) throw new ApiError(409, '未找到可重试的部署，请检查上线状态。');
    await request(base + '/actions/runs/' + run.id + '/rerun', { method: 'POST' }, token);
    return { state: 'pending' };
}
