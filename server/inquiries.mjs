import { parseDay } from './analytics.mjs';
import { sendEnquiryNotification } from '../js/enquiry.js';
import { ApiError } from './github.mjs';

const siteOrigins = new Set([
    'https://tsjtaoshuoju.com',
    'https://www.tsjtaoshuoju.com',
    'https://xiaocaolsj.github.io',
]);
const statuses = new Set(['new', 'contacted', 'quoted', 'won', 'closed']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const pageSize = 25;

function database(env) {
    if (!env.ANALYTICS_DB) throw new ApiError(503, '询盘服务暂不可用，请稍后重试。');
    return env.ANALYTICS_DB;
}

function field(value, length) {
    if (typeof value !== 'string') return '';
    const clean = value.trim();
    if (clean.length > length) throw new ApiError(400, '询盘内容过长。');
    return clean;
}

function cleanPage(value) {
    let page;
    try { page = new URL(field(value, 1200)); }
    catch { throw new ApiError(400, '询盘页面无效。'); }
    if (!siteOrigins.has(page.origin)) throw new ApiError(400, '询盘来源无效。');
    const source = new URL(page.origin);
    source.pathname = page.pathname;
    for (const key of ['view', 'item', 'group']) {
        if (page.searchParams.has(key)) source.searchParams.set(key, page.searchParams.get(key).slice(0, 48));
    }
    return source.href;
}

function normalize(body) {
    if (!body || !uuid.test(body.id || '')) throw new ApiError(400, '询盘编号无效。');
    const lead = {
        id: body.id.toLowerCase(), name: field(body.name, 120), phone: field(body.phone, 64),
        country: field(body.country, 120), email: field(body.email, 254), region: field(body.region, 160),
        interest: field(body.interest, 200), message: field(body.message, 5000),
        source: field(body.source, 32), page: cleanPage(body.page), submittedAt: new Date().toISOString()
    };
    if (lead.name.length < 2 || lead.phone.replace(/\D/g, '').length < 6 || !lead.country ||
        lead.email && !emailPattern.test(lead.email) || !['contact-form', 'popup'].includes(lead.source)) {
        throw new ApiError(400, '请填写有效的姓名、电话和所在地区。');
    }
    return lead;
}

async function notificationConfig() {
    const response = await fetch('https://tsjtaoshuoju.com/data/site.json', { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Public contact settings unavailable');
    const config = await response.json();
    const options = config.leadSettings || {};
    const provider = options.provider || 'formsubmit';
    const recipient = options.recipientEmail || config.contact?.email || '';
    if (provider === 'formsubmit' && !emailPattern.test(recipient)) throw new Error('Invalid enquiry recipient');
    const keys = { formsubmit: [], emailjs: ['emailjsServiceId', 'emailjsTemplateId', 'emailjsPublicKey'],
        web3forms: ['web3formsKey'], webhook: ['webhookUrl'], none: [] };
    if (!Object.hasOwn(keys, provider)) throw new Error('Invalid enquiry provider');
    const settings = { provider, ...Object.fromEntries(keys[provider].map(key => [key, options[key]])) };
    return { recipient, settings };
}

async function sendNotification(lead) {
    const { recipient, settings } = await notificationConfig();
    if (settings.provider === 'none') return 'off';
    await sendEnquiryNotification(settings, recipient, 'New cabinetry enquiry — ' + lead.name + ' (' + lead.country + ')', lead);
}

function browserProof(env, id, attempt) {
    const bytes = new TextEncoder();
    return crypto.subtle.importKey('raw', bytes.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
        .then(async key => ({ key, message: bytes.encode('enquiry-notification:' + id + ':' + attempt) }));
}

async function prepareBrowserMail(env, lead) {
    const attempt = lead.notification_attempt ?? 0;
    try {
        const { recipient, settings } = await notificationConfig();
        if (settings.provider === 'none') {
            await database(env).prepare('UPDATE inquiries SET notification_suppressed = 1 WHERE id = ? AND notification_attempt = ?')
                .bind(lead.id, attempt).run();
            return null;
        }
        const { key, message } = await browserProof(env, lead.id, attempt);
        const proof = Buffer.from(await crypto.subtle.sign('HMAC', key, message)).toString('base64url');
        return { recipient, settings, proof, attempt, lead };
    } catch {
        await database(env).prepare("UPDATE inquiries SET notification = 'failed' WHERE id = ? AND notification = 'pending' AND notification_attempt = ?")
            .bind(lead.id, attempt).run();
        return null;
    }
}

export async function finishBrowserMail(env, body) {
    if (!body || !uuid.test(body.id || '') || !/^[\w-]{43}$/.test(body.proof || '') ||
        !Number.isSafeInteger(body.attempt) || body.attempt < 0 || typeof body.accepted !== 'boolean') {
        throw new ApiError(400, '邮件回执无效。');
    }
    const { key, message } = await browserProof(env, body.id, body.attempt);
    if (!await crypto.subtle.verify('HMAC', key, Buffer.from(body.proof, 'base64url'), message)) {
        throw new ApiError(403, '邮件回执无效。');
    }
    await database(env).prepare("UPDATE inquiries SET notification = ? WHERE id = ? AND notification = 'pending' AND notification_attempt = ?")
        .bind(body.accepted ? 'accepted' : 'failed', body.id, body.attempt).run();
    return { ok: true };
}

export async function notifyInquiry(env, lead, deliver = sendNotification) {
    let status = 'accepted';
    let suppressed = false;
    try { suppressed = await deliver(lead) === 'off'; }
    catch { status = 'failed'; }
    await database(env).prepare('UPDATE inquiries SET notification = ?, notification_suppressed = ? WHERE id = ?')
        .bind(status, Number(suppressed), lead.id).run();
}

export async function saveInquiry(request, env, readJson, schedule) {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!(await env.ANALYTICS_LIMIT.limit({ key: 'enquiry:' + ip })).success) {
        throw new ApiError(429, '提交过于频繁，请稍后重试。');
    }
    const body = await readJson(request, 16000);
    const lead = normalize(body);
    const result = await database(env).prepare(
        'INSERT INTO inquiries (id, name, phone, email, country, region, interest, message, source, page, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING')
        .bind(lead.id, lead.name, lead.phone, lead.email, lead.country, lead.region, lead.interest,
            lead.message, lead.source, lead.page, lead.submittedAt).run();
    if (result.meta.changes && body.browserMail === true) return { accepted: true, mail: await prepareBrowserMail(env, lead) };
    if (result.meta.changes) schedule(lead);
    return { accepted: true };
}

export async function listInquiries(env, params, exporting = false) {
    const status = params.get('status') || '';
    if (status && !statuses.has(status)) throw new ApiError(400, '询盘状态无效。');
    const keyword = (params.get('q') || '').trim().slice(0, 100).toLowerCase();
    const page = Number(params.get('page') || '1');
    const reminder = params.get('reminder') || '';
    if (!['', 'due', 'scheduled'].includes(reminder)) throw new ApiError(400, '提醒筛选无效。');
    if (!Number.isInteger(page) || page < 1 || page > 10000) throw new ApiError(400, '页码无效。');
    const db = database(env);
    const conditions = [];
    const values = [];
    const now = new Date().toISOString();
    const active = "followup_at <> '' AND status NOT IN ('won', 'closed')";
    if (reminder) conditions.push(active);
    if (reminder === 'due') { conditions.push('followup_at <= ?'); values.push(now); }
    if (status) { conditions.push('status = ?'); values.push(status); }
    if (keyword) {
        conditions.push("instr(lower(name || ' ' || phone || ' ' || email || ' ' || country || ' ' || interest), ?) > 0");
        values.push(keyword);
    }
    const start = params.get('start');
    const end = params.get('end');
    let receivedQuery;
    let wonQuery;
    let cohortWins;
    if (start !== null || end !== null) {
        const first = parseDay(start);
        const last = parseDay(end);
        const day = 86_400_000;
        if (!Number.isFinite(first) || !Number.isFinite(last) || last < first || last - first >= 366 * day) {
            throw new ApiError(400, '请选择有效的日期区间。');
        }
        const beijingOffset = 8 * 3_600_000;
        const range = [new Date(first - beijingOffset).toISOString(), new Date(last + day - beijingOffset).toISOString()];
        const period = 'created_at >= ? AND created_at < ?';
        conditions.push(period);
        values.push(...range);
        if (!exporting) {
            receivedQuery = db.prepare('SELECT count(*) AS total FROM inquiries WHERE ' + period).bind(...range).first();
            cohortWins = db.prepare("SELECT count(*) AS total FROM inquiries WHERE status = 'won' AND " + period).bind(...range).first();
            wonQuery = db.prepare(`SELECT count(*) AS total FROM (SELECT MIN(changed_at) AS won_at
                FROM inquiry_history WHERE status = 'won' GROUP BY inquiry_id) WHERE won_at >= ? AND won_at < ?`).bind(...range).first();
        }
    }
    if (params.get('summary') === '1' && !exporting) {
        const [pending, due, received, won, completed] = await Promise.all([
            db.prepare("SELECT count(*) AS total FROM inquiries WHERE status = 'new'").first(),
            db.prepare('SELECT count(*) AS total FROM inquiries WHERE ' + active + ' AND followup_at <= ?').bind(now).first(),
            receivedQuery, wonQuery, cohortWins,
        ]);
        return { pending: pending.total, due: due.total, received: received?.total, won: won?.total, cohortWins: completed?.total,
            closureRate: received?.total ? completed.total / received.total : null };
    }
    const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
    const order = reminder ? 'followup_at ASC, ' : '';
    if (exporting) {
        const result = await db.prepare('SELECT * FROM inquiries' + where + ' ORDER BY ' + order + 'created_at DESC, id DESC LIMIT 5001').bind(...values).all();
        if (result.results.length > 5000) throw new ApiError(400, '超过 5000 条，请缩小日期范围后导出。');
        return result.results;
    }
    const phone = column => `replace(replace(replace(replace(replace(${column}, '+', ''), ' ', ''), '-', ''), '(', ''), ')', '')`;
    const found = `EXISTS (SELECT 1 FROM inquiries AS other WHERE other.id <> inquiries.id
        AND ${phone('other.phone')} = ${phone('inquiries.phone')})
        OR (email <> '' AND EXISTS (SELECT 1 FROM inquiries AS other WHERE other.id <> inquiries.id
        AND other.email <> '' AND lower(other.email) = lower(inquiries.email))) AS duplicate`;
    const [list, pending, due, received, won] = await Promise.all([
        db.prepare('SELECT *, ' + found + ' FROM inquiries' + where + ' ORDER BY ' + order + 'created_at DESC, id DESC LIMIT ? OFFSET ?')
            .bind(...values, pageSize + 1, (page - 1) * pageSize).all(),
        db.prepare("SELECT count(*) AS total FROM inquiries WHERE status = 'new'").first(),
        db.prepare('SELECT count(*) AS total FROM inquiries WHERE ' + active + ' AND followup_at <= ?').bind(now).first(),
        receivedQuery, wonQuery,
    ]);
    return { rows: list.results.slice(0, pageSize), next: list.results.length > pageSize, pending: pending.total, due: due.total,
        received: received?.total, won: won?.total };
}

export async function exportInquiries(env, params) {
    const rows = await listInquiries(env, params, true);
    const fields = { name: '客户', phone: '手机号', email: '邮箱', country: '国家', region: '地区', interest: '产品意向',
        status: '处置状态', created_at: '提交时间（UTC）', followup_at: '下次跟进（UTC）', updated_by: '最后操作人', note: '备注', message: '项目说明' };
    const statuses = { new: '新询盘', contacted: '已联系', quoted: '已报价', won: '已成交', closed: '已关闭' };
    const cell = value => {
        let text = String(value ?? '');
        if (/^\s*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
        return '"' + text.replaceAll('"', '""') + '"';
    };
    const csv = [Object.values(fields), ...rows.map(row => Object.keys(fields).map(key => key === 'status' ? statuses[row[key]] : row[key]))]
        .map(row => row.map(cell).join(',')).join('\r\n');
    return new Response('\uFEFF' + csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Disposition': 'attachment; filename="tsj-inquiries.csv"', 'X-Content-Type-Options': 'nosniff' } });
}

export async function updateInquiry(env, body, actor) {
    if (!body || !uuid.test(body.id || '') || !statuses.has(body.status) ||
        !Number.isSafeInteger(body.revision) || body.revision < 0 || typeof body.note !== 'string') {
        throw new ApiError(400, '询盘跟进信息不完整。');
    }
    const note = field(body.note, 3000);
    const followup = body.followupAt;
    if (followup !== undefined && followup !== '' && (typeof followup !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(followup) ||
        !Number.isFinite(Date.parse(followup)) || new Date(followup).toISOString() !== followup)) {
        throw new ApiError(400, '请选择有效的下次跟进时间。');
    }
    const next = ['won', 'closed'].includes(body.status) ? '' : followup ?? null;
    const result = await database(env).prepare(
        'UPDATE inquiries SET status = ?, note = ?, followup_at = COALESCE(?, followup_at), updated_by = ?, revision = revision + 1 WHERE id = ? AND revision = ?')
        .bind(body.status, note, next, actor, body.id, body.revision).run();
    if (!result.meta.changes) throw new ApiError(409, '询盘已被更新，请刷新后再保存。');
    return { ok: true };
}

export async function inquiryHistory(env, id) {
    if (!uuid.test(id || '')) throw new ApiError(400, '询盘编号无效。');
    const history = await database(env).prepare(`SELECT actor, changed_at, status, note, followup_at
        FROM inquiry_history WHERE inquiry_id = ? ORDER BY revision DESC LIMIT 30`).bind(id).all();
    return history.results;
}

export async function retryInquiryNotification(env, id) {
    if (typeof id !== 'string' || !uuid.test(id)) throw new ApiError(400, '询盘编号无效。');
    const db = database(env);
    const lead = await db.prepare(
        "UPDATE inquiries SET notification = 'pending', notification_attempt = notification_attempt + 1, " +
        "notification_started_at = datetime('now') WHERE id = ? AND notification_suppressed = 0 AND " +
        "(notification = 'failed' OR (notification = 'pending' AND " +
        "datetime(COALESCE(notification_started_at, created_at)) < datetime('now', '-2 minutes'))) RETURNING *")
        .bind(id).first();
    if (!lead) throw new ApiError(409, '这条询盘没有可重试的邮件。');
    const mail = await prepareBrowserMail(env, { ...lead, submittedAt: lead.created_at });
    if (!mail) throw new ApiError(502, '暂时无法读取收件邮箱，请稍后重试。');
    return { mail };
}
