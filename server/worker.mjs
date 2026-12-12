import { editorialModules, withEditorialDefaults } from '../js/storefront-editorial.js';
import { ApiError, readContent, publishContent, publishTranslations, uploadImage, uploadVideo, streamVideo, deploymentStatus, retryDeployment, contentHistory, restoreContent } from './github.mjs';
import { analyticsSummary, recordAnalytics } from './analytics.mjs';
import { exportInquiries, finishBrowserMail, inquiryHistory, listInquiries, notifyInquiry, retryInquiryNotification, saveInquiry, updateInquiry } from './inquiries.mjs';
import { applyStorefrontDraft } from '../js/storefront-draft.js';
import { mergeStorefrontTranslations } from '../js/storefront-i18n.js';

const user = 'TSJ_DSG';
const colleague = 'TSJ_DSG_2';
const cookieName = 'tsj_session';
const lifetime = 12 * 3600;
const text = new TextEncoder();

function json(data, status = 200, headers = {}) {
    return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
}

async function limitedBytes(request, max) {
    if (Number(request.headers.get('Content-Length')) > max) throw new ApiError(413, '上传内容超过大小限制。');
    if (!request.body) throw new ApiError(400, '缺少请求内容。');
    const reader = request.body.getReader();
    const chunks = [];
    let length = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > max) {
            await reader.cancel();
            throw new ApiError(413, '上传内容超过大小限制。');
        }
        chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return bytes;
}

async function readJson(request, max) {
    const bytes = await limitedBytes(request, max);
    try { return JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new ApiError(400, '内容格式不正确。'); }
}

function object(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cookie(value, maxAge, request) {
    const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
    return cookieName + '=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + secure;
}

async function sessionKey(env) {
    return crypto.subtle.importKey('raw', text.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signedSession(env, account, revision) {
    const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + lifetime, id: crypto.randomUUID(), account, revision })).toString('base64url');
    const signature = await crypto.subtle.sign('HMAC', await sessionKey(env), text.encode(payload));
    return payload + '.' + Buffer.from(signature).toString('base64url');
}

async function authenticated(request, env) {
    const entry = request.headers.get('Cookie')?.split(/;\s*/).find(value => value.startsWith(cookieName + '='));
    const value = entry?.slice(cookieName.length + 1);
    if (!value || value.length > 512 || !/^[\w-]+\.[\w-]+$/.test(value)) return false;
    const [payload, signature] = value.split('.');
    if (!await crypto.subtle.verify('HMAC', await sessionKey(env), Buffer.from(signature, 'base64url'), text.encode(payload))) return false;
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const account = session.account ?? user;
    if (session.exp <= Math.floor(Date.now() / 1000) || ![user, colleague].includes(account)) return false;
    const record = await accountRecord(env, account);
    return record?.enabled && record.revision === (session.revision ?? 0) ? account : false;
}

async function derivePassword(password, salt) {
    const base = await crypto.subtle.importKey('raw', text.encode(password), 'PBKDF2', false, ['deriveBits']);
    return Buffer.from(await crypto.subtle.deriveBits({
        name: 'PBKDF2', hash: 'SHA-256', iterations: 100000, salt: Buffer.from(salt, 'hex')
    }, base, 256));
}

async function verifyPassword(password, stored) {
    const [salt, digest] = stored.split('.');
    const derived = await derivePassword(password, salt);
    const expected = Buffer.from(digest, 'hex');
    let diff = derived.length ^ expected.length;
    for (let i = 0; i < derived.length; i++) diff |= derived[i] ^ expected[i];
    return diff === 0;
}

async function accountRecord(env, account) {
    const stored = await env.ANALYTICS_DB?.prepare('SELECT * FROM admin_accounts WHERE username = ?').bind(account).first();
    return stored || (account === user ? { password_hash: env.ADMIN_PASSWORD_HASH, enabled: 1, revision: 0 } : null);
}

async function updateAccount(env, account, body) {
    const action = body?.action || 'enable';
    if (!['enable', 'password', 'reset', 'disable'].includes(action)) throw new ApiError(400, '账号操作无效。');
    const self = action === 'password';
    if (!self && account !== user) throw new ApiError(403, '请用主账号管理第二个员工账号。');
    const operator = await accountRecord(env, account);
    if (typeof body?.current !== 'string' || body.current.length > 200 || !await verifyPassword(body.current, operator.password_hash)) {
        throw new ApiError(400, '当前账号密码不正确。');
    }
    const target = self ? account : colleague;
    const record = self ? operator : await accountRecord(env, target);
    if (action === 'enable' && record?.enabled) throw new ApiError(409, '第二个员工账号已启用。');
    if (['reset', 'disable'].includes(action) && !record?.enabled) throw new ApiError(409, '第二个员工账号尚未启用。');
    const enabled = action !== 'disable';
    let hash = record?.password_hash;
    if (enabled) {
        if (typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 200 ||
            body.password === body.current || record?.password_hash && await verifyPassword(body.password, record.password_hash)) {
            throw new ApiError(400, '请设置至少 12 个字符的新密码，且与旧密码不同。');
        }
        const salt = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex');
        hash = salt + '.' + (await derivePassword(body.password, salt)).toString('hex');
    }
    if (!env.ANALYTICS_DB) throw new ApiError(503, '暂时无法保存账号。');
    const revision = record?.revision ?? 0;
    const result = await env.ANALYTICS_DB.prepare(`INSERT INTO admin_accounts (username, password_hash, enabled, revision)
        VALUES (?, ?, ?, ?) ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash,
        enabled = excluded.enabled, revision = excluded.revision WHERE admin_accounts.revision = ?`)
        .bind(target, hash, Number(enabled), revision + 1, revision).run();
    if (!result.meta.changes) throw new ApiError(409, '账号已由其他会话更新，请刷新后再操作。');
    return { enabled, relogin: self };
}

function configured(env) {
    return /^[0-9a-f]{32}\.[0-9a-f]{64}$/i.test(env.ADMIN_PASSWORD_HASH || '') &&
        env.SESSION_SECRET?.length >= 32 && /^\d+$/.test(env.GITHUB_APP_ID || '') &&
        /^\d+$/.test(env.GITHUB_INSTALLATION_ID || '') && env.GITHUB_APP_PRIVATE_KEY;
}

function validateConfig(file, config) {
    if (!object(config) || (file === 'site' && (
        !object(config.meta) || !object(config.hero) || !Array.isArray(config.hero.slides) ||
        !object(config.contact) || !Array.isArray(config.i18n?.languages)
    ))) throw new ApiError(400, '网站内容格式不完整。');
    function check(value) {
        if (!value || typeof value !== 'object') return;
        for (const key of Object.keys(value)) {
            if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new ApiError(400, '内容包含系统保留字段。');
            const field = value[key];
            if (typeof field === 'string' && /(?:href|url|image|link)$/i.test(key)) {
                const clean = field.trim();
                const protocol = new URL(clean, 'https://example.invalid/').protocol;
                if (!['https:', 'http:', 'mailto:', 'tel:'].includes(protocol)) {
                    throw new ApiError(400, '链接和图片必须使用常规网址、邮箱或电话。');
                }
            }
            check(field);
        }
    }
    try { check(config); }
    catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(400, '网站内容中的链接格式不正确。');
    }
}

async function handleApi(request, env, url) {
    if (!configured(env)) throw new ApiError(503, '发布服务尚未配置，请联系网站维护人员。');
    const route = url.pathname.slice('/api/'.length);
    const method = request.method;
    if (method !== 'GET' && request.headers.get('Origin') !== url.origin) throw new ApiError(403, '请在后台页面内操作。');

    if (route === 'session' && method === 'GET') {
        const account = await authenticated(request, env);
        return json(account ? { loggedIn: true, account } : { loggedIn: false });
    }
    if (route === 'login' && method === 'POST') {
        const webForm = request.headers.get('Content-Type')?.split(';')[0] === 'application/x-www-form-urlencoded';
        const loginRedirect = (path, headers = {}) => new Response(null, {
            status: 303, headers: { Location: path, 'Cache-Control': 'no-store', ...headers }
        });
        const ip = request.headers.get('CF-Connecting-IP') || 'local';
        if (!(await env.LOGIN_LIMIT.limit({ key: ip })).success) {
            if (webForm) return loginRedirect('/admin/?login=rate-limit');
            throw new ApiError(429, '尝试次数过多，请一分钟后重试。');
        }
        const body = webForm
            ? Object.fromEntries(new URLSearchParams(new TextDecoder().decode(await limitedBytes(request, 2048))))
            : await readJson(request, 2048);
        const record = [user, colleague].includes(body?.user) ? await accountRecord(env, body.user) : null;
        if (!record?.enabled || typeof body.password !== 'string' || body.password.length > 200 || !await verifyPassword(body.password, record.password_hash)) {
            if (webForm) return loginRedirect('/admin/?login=failed');
            throw new ApiError(401, '账号或密码错误。');
        }
        const headers = { 'Set-Cookie': cookie(await signedSession(env, body.user, record.revision), lifetime, request) };
        return webForm ? loginRedirect('/admin/', headers) : json({ loggedIn: true, account: body.user }, 200, headers);
    }
    if (route === 'logout' && method === 'POST') return json({ loggedIn: false }, 200, { 'Set-Cookie': cookie('', 0, request) });
    const account = await authenticated(request, env);
    if (!account) throw new ApiError(401, '登录已过期，请重新登录。');

    if (route === 'staff' && method === 'GET') return json({ account, colleague, enabled: Boolean((await accountRecord(env, colleague))?.enabled) });
    if (route === 'staff' && method === 'POST') {
        const ip = request.headers.get('CF-Connecting-IP') || 'local';
        if (!(await env.LOGIN_LIMIT.limit({ key: 'staff:' + ip })).success) throw new ApiError(429, '尝试次数过多，请一分钟后重试。');
        return json(await updateAccount(env, account, await readJson(request, 2048)));
    }
    if (route === 'analytics' && method === 'GET') return json(await analyticsSummary(env, url.searchParams));
    if (route === 'inquiries' && method === 'GET') return json(await listInquiries(env, url.searchParams));
    if (route === 'inquiries/export' && method === 'GET') return await exportInquiries(env, url.searchParams);
    if (route === 'inquiries/history' && method === 'GET') return json(await inquiryHistory(env, url.searchParams.get('id')));
    if (route === 'inquiries' && method === 'PATCH') return json(await updateInquiry(env, await readJson(request, 12000), account));
    if (route === 'inquiries/notify' && method === 'POST') {
        const body = await readJson(request, 2048);
        return json(await retryInquiryNotification(env, body?.id));
    }
    const file = url.searchParams.get('file');
    if (route === 'history' && method === 'GET') return json(await contentHistory(url.searchParams.get('version'), env));
    if (route === 'history/restore' && method === 'GET') return json(await restoreContent(url.searchParams.get('version'), env));
    if (route === 'history/restore' && method === 'POST') {
        const body = await readJson(request, 2048);
        return json(await restoreContent(body?.version, env, body?.expectedHead ?? null, account));
    }
    if (route === 'content' && method === 'GET') {
        if (file === 'storefront' && url.searchParams.get('editorial') === '1') {
            const [storefront, site] = await Promise.all([readContent(file, env), readContent('site', env)]);
            return json({ ...storefront, config: withEditorialDefaults(storefront.config, site.config) });
        }
        return json(await readContent(file, env));
    }
    if (route === 'content' && method === 'PUT') {
        const body = await readJson(request, file === 'storefront' ? 850000 : 450000);
        if (!(body?.expectedSha === null || typeof body?.expectedSha === 'string' && /^[0-9a-f]{40}$/.test(body.expectedSha))) {
            throw new ApiError(400, '缺少编辑时的版本信息。');
        }
        if (file === 'storefront') {
            const current = await readContent(file, env);
            if (current.sha !== body.expectedSha) throw new ApiError(409, '官网内容已有更新，请保留草稿并核对最新版。');
            let draft;
            try {
                if (!Array.isArray(body.edits) || !body.edits.length && !body.translations?.length) throw new Error('没有可发布的草稿。');
                const editorial = current.config.editorial || body.edits.some(edit => Object.hasOwn(editorialModules, edit?.kind)) ||
                    body.translations?.some?.(entry => typeof entry?.key === 'string' && entry.key.startsWith('editorial.'));
                const source = editorial ? withEditorialDefaults(current.config, (await readContent('site', env)).config) : current.config;
                const contentDraft = body.edits.length ? applyStorefrontDraft(source, body.edits) : source;
                draft = mergeStorefrontTranslations(contentDraft, body.translations ?? []);
            }
            catch (error) { throw new ApiError(400, error.message); }
            return json(await publishContent(file, draft, body.expectedSha, undefined, env, account));
        }
        validateConfig(file, body.config);
        return json(await publishContent(file, body.config, body.expectedSha, body.sourceSha, env, account));
    }
    if (route === 'translations' && method === 'PUT') {
        const body = await readJson(request, 2000000);
        const drafts = body?.drafts;
        const validSha = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
        if (!validSha(body?.sourceSha) || !Array.isArray(drafts) || !drafts.length || drafts.length > 20 ||
            drafts.some(draft => !object(draft) || typeof draft.file !== 'string' || ['site', 'storefront'].includes(draft.file) ||
                !(draft.expectedSha === null || validSha(draft.expectedSha))) ||
            new Set(drafts.map(draft => draft.file)).size !== drafts.length) {
            throw new ApiError(400, '译文草稿或版本信息不完整。');
        }
        drafts.forEach(draft => validateConfig(draft.file, draft.config));
        return json(await publishTranslations(drafts, body.sourceSha, env, account));
    }
    if (route === 'image' && method === 'POST') {
        return json(await uploadImage(await limitedBytes(request, 5 * 1024 * 1024), env, account));
    }
    if (route === 'video' && method === 'POST') {
        return json(await uploadVideo(await limitedBytes(request, 12 * 1024 * 1024), env, url.origin, account));
    }
    if (route === 'deployment/retry' && method === 'POST') {
        const body = await readJson(request, 2048);
        return json(await retryDeployment(body?.commit, env));
    }
    if (route === 'deployment' && method === 'GET') {
        return json(await deploymentStatus(file, url.searchParams.get('sha'), url.searchParams.get('commit'), env, url.searchParams.get('restore') === '1'));
    }
    throw new ApiError(404, '找不到该操作。');
}

export default {
    async fetch(request, env, context) {
        const url = new URL(request.url);
        if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
            if (request.method !== 'GET' && request.method !== 'HEAD') return json({ message: '请通过 HTTPS 打开后台。' }, 426);
            url.protocol = 'https:';
            return Response.redirect(url, 308);
        }
        if (['/enquiry-relay', '/enquiry-relay.html'].includes(url.pathname)) {
            const asset = await env.ASSETS.fetch(request);
            const response = new Response(asset.body, asset);
            response.headers.set('Content-Security-Policy', "frame-ancestors https://xiaocaolsj.github.io https://tsjtaoshuoju.com https://www.tsjtaoshuoju.com");
            return response;
        }
        if (url.pathname.startsWith('/media/video/')) {
            const video = /^\/media\/video\/([a-f0-9]{40})\/([a-f0-9-]{36}\.mp4)$/.exec(url.pathname);
            if (!video) return new Response(null, { status: 404 });
            if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
            try { return await streamVideo(request, video[1], video[2]); }
            catch { return new Response(null, { status: 502 }); }
        }
        if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
        const stats = url.pathname === '/api/analytics' || url.pathname === '/api/analytics/event';
        try {
            const scheduleNotification = lead => {
                context.waitUntil(notifyInquiry(env, lead).catch(() => console.error('TSJ enquiry notification status update failed')));
            };
            if (url.pathname === '/api/analytics/event') return await recordAnalytics(request, env, readJson);
            if (url.pathname === '/api/inquiries' && request.method === 'POST') {
                if (request.headers.get('Origin') !== url.origin) throw new ApiError(403, '请从官网提交询盘。');
                return json(await saveInquiry(request, env, readJson, scheduleNotification), 202);
            }
            if (url.pathname === '/api/inquiries/notification' && request.method === 'POST') {
                if (request.headers.get('Origin') !== url.origin) throw new ApiError(403, '邮件回执来源无效。');
                return json(await finishBrowserMail(env, await readJson(request, 1024)));
            }
            return await handleApi(request, env, url);
        }
        catch (error) {
            if (error instanceof ApiError) return json({ message: error.message }, error.status);
            console.error('TSJ request failed', 'worker', request.method, url.pathname, error?.name, error?.code);
            return json({ message: stats ? '暂时无法读取访问统计，请稍后重试。' : '发布服务暂时无法完成操作，请稍后重试。' }, 502);
        }
    }
};
