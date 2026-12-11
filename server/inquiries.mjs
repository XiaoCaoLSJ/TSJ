import { sendFormSubmit } from '../js/enquiry.js';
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

async function sendNotification(lead) {
    const response = await fetch('https://tsjtaoshuoju.com/data/site.json', { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Public contact settings unavailable');
    const config = await response.json();
    const recipient = config.leadSettings?.recipientEmail || config.contact?.email || '';
    if (!emailPattern.test(recipient)) throw new Error('Invalid enquiry recipient');
    await sendFormSubmit(recipient, 'New cabinetry enquiry — ' + lead.name + ' (' + lead.country + ')', lead);
}

export async function notifyInquiry(env, lead, deliver = sendNotification) {
    let status = 'accepted';
    try { await deliver(lead); }
    catch { status = 'failed'; }
    await database(env).prepare('UPDATE inquiries SET notification = ? WHERE id = ?').bind(status, lead.id).run();
}

export async function saveInquiry(request, env, readJson, schedule) {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!(await env.ANALYTICS_LIMIT.limit({ key: 'enquiry:' + ip })).success) {
        throw new ApiError(429, '提交过于频繁，请稍后重试。');
    }
    const lead = normalize(await readJson(request, 16000));
    const result = await database(env).prepare(
        'INSERT INTO inquiries (id, name, phone, email, country, region, interest, message, source, page, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING')
        .bind(lead.id, lead.name, lead.phone, lead.email, lead.country, lead.region, lead.interest,
            lead.message, lead.source, lead.page, lead.submittedAt).run();
    if (result.meta.changes) schedule(lead);
    return { accepted: true };
}

export async function listInquiries(env, params) {
    const status = params.get('status') || '';
    if (status && !statuses.has(status)) throw new ApiError(400, '询盘状态无效。');
    const keyword = (params.get('q') || '').trim().slice(0, 100).toLowerCase();
    const page = Number(params.get('page') || '1');
    if (!Number.isInteger(page) || page < 1 || page > 10000) throw new ApiError(400, '页码无效。');
    const db = database(env);
    const conditions = [];
    const values = [];
    if (status) { conditions.push('status = ?'); values.push(status); }
    if (keyword) {
        conditions.push("instr(lower(name || ' ' || phone || ' ' || email || ' ' || country || ' ' || interest), ?) > 0");
        values.push(keyword);
    }
    const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
    const [list, pending] = await Promise.all([
        db.prepare('SELECT * FROM inquiries' + where + ' ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?')
            .bind(...values, pageSize + 1, (page - 1) * pageSize).all(),
        db.prepare("SELECT count(*) AS total FROM inquiries WHERE status = 'new'").first(),
    ]);
    return { rows: list.results.slice(0, pageSize), next: list.results.length > pageSize, pending: pending.total };
}

export async function updateInquiry(env, body) {
    if (!body || !uuid.test(body.id || '') || !statuses.has(body.status) ||
        !Number.isSafeInteger(body.revision) || body.revision < 0 || typeof body.note !== 'string') {
        throw new ApiError(400, '询盘跟进信息不完整。');
    }
    const note = field(body.note, 3000);
    const result = await database(env).prepare(
        'UPDATE inquiries SET status = ?, note = ?, revision = revision + 1 WHERE id = ? AND revision = ?')
        .bind(body.status, note, body.id, body.revision).run();
    if (!result.meta.changes) throw new ApiError(409, '询盘已被更新，请刷新后再保存。');
    return { ok: true };
}

export async function retryInquiryNotification(env, id, schedule) {
    if (typeof id !== 'string' || !uuid.test(id)) throw new ApiError(400, '询盘编号无效。');
    const db = database(env);
    const lead = await db.prepare(
        "UPDATE inquiries SET notification = 'pending' WHERE id = ? AND notification = 'failed' RETURNING *")
        .bind(id).first();
    if (!lead) throw new ApiError(409, '这条询盘没有可重试的邮件。');
    schedule({ ...lead, submittedAt: lead.created_at });
    return { ok: true };
}
