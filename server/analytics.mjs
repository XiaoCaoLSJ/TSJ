import { ApiError } from './github.mjs';

const siteOrigins = new Set([
    'https://xiaocaolsj.github.io',
    'https://tsjtaoshuoju.com',
    'https://www.tsjtaoshuoju.com'
]);
const dayMs = 86_400_000;
const metrics = ['views', 'quoteClicks', 'quoteSubmissions'];
const selectCounts = `COALESCE(SUM(views), 0) AS views,
    COALESCE(SUM(quote_clicks), 0) AS quoteClicks,
    COALESCE(SUM(quote_submissions), 0) AS quoteSubmissions`;

function dateString(ms) {
    return new Date(ms).toISOString().slice(0, 10);
}

function parseDay(day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN;
    const ms = Date.parse(day + 'T00:00:00Z');
    return Number.isFinite(ms) && dateString(ms) === day ? ms : NaN;
}

function beijingToday() {
    return dateString(Date.now() + 8 * 3_600_000);
}

function database(env) {
    if (!env.ANALYTICS_DB) throw new ApiError(503, '访问统计暂时不可用。');
    return env.ANALYTICS_DB;
}

export async function recordAnalytics(request, env, readJson) {
    const origin = request.headers.get('Origin');
    if (request.method !== 'POST' || !siteOrigins.has(origin)) {
        return new Response(null, { status: 403 });
    }
    const headers = { 'Access-Control-Allow-Origin': origin, 'Cache-Control': 'no-store' };
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!(await env.ANALYTICS_LIMIT.limit({ key: ip })).success) {
        return new Response(null, { status: 429, headers });
    }
    const body = await readJson(request, 128);
    if (!metrics.includes(body?.event)) throw new ApiError(400, '无法识别此统计类型。');
    const rawCountry = request.cf?.country;
    const region = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : 'XX';
    await database(env).prepare(`INSERT INTO analytics_daily (day, region, views, quote_clicks, quote_submissions)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(day, region) DO UPDATE SET views = views + excluded.views,
        quote_clicks = quote_clicks + excluded.quote_clicks,
        quote_submissions = quote_submissions + excluded.quote_submissions`)
        .bind(beijingToday(), region, ...metrics.map(metric => Number(metric === body.event))).run();
    return new Response(null, { status: 204, headers });
}

export async function analyticsSummary(env, params) {
    const today = beijingToday();
    const start = params.get('start') ?? dateString(parseDay(today) - 6 * dayMs);
    const end = params.get('end') ?? today;
    const region = params.get('region') ?? '';
    const startMs = parseDay(start);
    const endMs = parseDay(end);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs || end > today || endMs - startMs >= 366 * dayMs) {
        throw new ApiError(400, '请选择有效的开始和结束日期，最多查看 366 天。');
    }
    if (region && !/^[A-Z]{2}$/.test(region)) throw new ApiError(400, '请选择有效的国家或地区。');

    const db = database(env);
    const where = 'FROM analytics_daily WHERE day >= ? AND day <= ?';
    const series = db.prepare(`SELECT day, ${selectCounts} ${where}${region ? ' AND region = ?' : ''} GROUP BY day`);
    const [settings, available, regions, days] = await db.batch([
        db.prepare('SELECT started_on AS startedOn FROM analytics_settings WHERE id = 1'),
        db.prepare('SELECT DISTINCT region FROM analytics_daily ORDER BY region'),
        db.prepare(`SELECT region, ${selectCounts} ${where} GROUP BY region ORDER BY views DESC, quoteClicks DESC, quoteSubmissions DESC, region`).bind(start, end),
        series.bind(start, end, ...(region ? [region] : []))
    ]);
    const startedOn = settings.results[0]?.startedOn;
    if (!startedOn) throw new ApiError(503, '访问统计暂时不可用。');
    const byDay = new Map(days.results.map(row => [row.day, row]));
    const zero = { views: 0, quoteClicks: 0, quoteSubmissions: 0 };
    const totals = { ...zero };
    const daily = [];
    for (let ms = Math.max(startMs, parseDay(startedOn)); ms <= endMs; ms += dayMs) {
        const day = dateString(ms);
        const row = byDay.get(day) ?? { day, ...zero };
        daily.push(row);
        for (const metric of metrics) totals[metric] += row[metric];
    }
    return { startedOn, totals, daily, regions: regions.results, available: available.results.map(row => row.region) };
}
