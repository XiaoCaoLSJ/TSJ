import { ApiError } from './github.mjs';

const siteOrigins = new Set([
    'https://xiaocaolsj.github.io',
    'https://tsjtaoshuoju.com',
    'https://www.tsjtaoshuoju.com'
]);
const dayMs = 86_400_000;
const metrics = ['views', 'quoteClicks', 'quoteSubmissions', 'whatsappClicks'];
const pages = new Set(['home', 'products', 'product', 'cases', 'company', 'contact']);
const sources = new Set(['direct', 'search', 'social', 'paid', 'referral', 'email', 'other']);
const dimensions = new Set(['source', 'page', 'product']);
const columns = 'views, quote_clicks, quote_submissions, whatsapp_clicks';
const increments = columns.split(', ').map(column => column + ' = ' + column + ' + excluded.' + column).join(', ');
const selectCounts = `COALESCE(SUM(views), 0) AS views,
    COALESCE(SUM(quote_clicks), 0) AS quoteClicks,
    COALESCE(SUM(quote_submissions), 0) AS quoteSubmissions,
    COALESCE(SUM(whatsapp_clicks), 0) AS whatsappClicks`;

function dateString(ms) {
    return new Date(ms).toISOString().slice(0, 10);
}

export function parseDay(day) {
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
    const body = await readJson(request, 256);
    if (!metrics.includes(body?.event)) throw new ApiError(400, '无法识别此统计类型。');
    const rawCountry = request.cf?.country;
    const region = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : 'XX';
    const db = database(env);
    const day = beijingToday();
    const counts = metrics.map(metric => Number(metric === body.event));
    const rows = [db.prepare(`INSERT INTO analytics_daily (day, region, ${columns}) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(day, region) DO UPDATE SET ${increments}`).bind(day, region, ...counts)];
    const buckets = [];
    if (pages.has(body.page)) buckets.push(['page', body.page]);
    if (sources.has(body.source)) buckets.push(['source', body.source]);
    if (body.page === 'product' && typeof body.product === 'string' && /^[1-9]\d{0,14}$/.test(body.product)) {
        buckets.push(['product', body.product]);
    }
    for (const [dimension, bucket] of buckets) {
        rows.push(db.prepare(`INSERT INTO analytics_breakdown (dimension, day, region, bucket, ${columns})
            VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(dimension, day, region, bucket) DO UPDATE SET ${increments}`)
            .bind(dimension, day, region, bucket, ...counts));
    }
    if (body.event === 'views' && typeof body.visitor === 'string' && /^[a-f0-9]{32}$/.test(body.visitor)) {
        rows.push(db.prepare('INSERT OR IGNORE INTO analytics_unique_visits (day, region, visitor) VALUES (?, ?, ?)')
            .bind(day, region, body.visitor));
    }
    await db.batch(rows);
    return new Response(null, { status: 204, headers });
}

export async function analyticsSummary(env, params) {
    const today = beijingToday();
    const start = params.get('start') ?? dateString(parseDay(today) - 6 * dayMs);
    const end = params.get('end') ?? today;
    const region = params.get('region') ?? '';
    const breakdown = params.get('breakdown') || '';
    const startMs = parseDay(start);
    const endMs = parseDay(end);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs || end > today || endMs - startMs >= 366 * dayMs) {
        throw new ApiError(400, '请选择有效的开始和结束日期，最多查看 366 天。');
    }
    if (region && !/^[A-Z]{2}$/.test(region)) throw new ApiError(400, '请选择有效的国家或地区。');
    if (breakdown && !dimensions.has(breakdown)) throw new ApiError(400, '请选择有效的统计维度。');

    const db = database(env);
    const where = 'FROM analytics_daily WHERE day >= ? AND day <= ?';
    const unique = db.prepare('SELECT count(DISTINCT visitor) AS visitors FROM analytics_unique_visits WHERE day >= ? AND day <= ?' + (region ? ' AND region = ?' : ''));
    const series = db.prepare(`SELECT day, ${selectCounts} ${where}${region ? ' AND region = ?' : ''} GROUP BY day`);
    const statements = [
        db.prepare('SELECT started_on AS startedOn, breakdown_started_on AS breakdownStartedOn, unique_started_on AS uniqueStartedOn FROM analytics_settings WHERE id = 1'),
        db.prepare('SELECT DISTINCT region FROM analytics_daily ORDER BY region'),
        db.prepare(`SELECT region, ${selectCounts} ${where} GROUP BY region ORDER BY views DESC, quoteClicks DESC, quoteSubmissions DESC, region`).bind(start, end),
        series.bind(start, end, ...(region ? [region] : [])),
        unique.bind(start, end, ...(region ? [region] : []))
    ];
    if (breakdown) statements.push(db.prepare(`SELECT bucket, ${selectCounts} FROM analytics_breakdown
        WHERE dimension = ? AND day >= ? AND day <= ?${region ? ' AND region = ?' : ''}
        GROUP BY bucket ORDER BY views DESC, quoteClicks DESC, quoteSubmissions DESC, whatsappClicks DESC, bucket LIMIT 50`)
        .bind(breakdown, start, end, ...(region ? [region] : [])));
    const [settings, available, regions, days, uniqueVisits, detail] = await db.batch(statements);
    const startedOn = settings.results[0]?.startedOn;
    if (!startedOn) throw new ApiError(503, '访问统计暂时不可用。');
    const byDay = new Map(days.results.map(row => [row.day, row]));
    const zero = Object.fromEntries(metrics.map(metric => [metric, 0]));
    const totals = { ...zero };
    const daily = [];
    for (let ms = Math.max(startMs, parseDay(startedOn)); ms <= endMs; ms += dayMs) {
        const day = dateString(ms);
        const row = byDay.get(day) ?? { day, ...zero };
        daily.push(row);
        for (const metric of metrics) totals[metric] += row[metric];
    }
    return { startedOn, totals, daily, regions: regions.results, available: available.results.map(row => row.region),
        breakdown: detail?.results || [], breakdownStartedOn: settings.results[0].breakdownStartedOn,
        uniqueStartedOn: settings.results[0].uniqueStartedOn, uniqueVisitors: uniqueVisits.results[0].visitors,
        quoteConversion: totals.views ? totals.quoteSubmissions / totals.views : null };
}
