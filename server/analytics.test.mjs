import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from './worker.mjs';

const admin = 'https://editor.example.test';
const officialSite = 'https://xiaocaolsj.github.io';
const password = 'analytics-isolated-test';
const salt = '44194b33b109423087b6dba45dad1839';

test('visitor events count separately and the editor can filter Beijing days and regions', async () => {
    const sqlite = new DatabaseSync(':memory:');
    try {
        sqlite.exec(readFileSync(new URL('../migrations/0001_analytics.sql', import.meta.url), 'utf8'));
        sqlite.exec(readFileSync(new URL('../migrations/0005_analytics_breakdown.sql', import.meta.url), 'utf8'));
        sqlite.exec(readFileSync(new URL('../migrations/0002_inquiries.sql', import.meta.url), 'utf8'));
        sqlite.exec(readFileSync(new URL('../migrations/0004_staff_and_followup.sql', import.meta.url), 'utf8'));
        sqlite.exec(readFileSync(new URL('../migrations/0006_admin_accounts.sql', import.meta.url), 'utf8'));
        sqlite.exec(readFileSync(new URL('../migrations/0008_unique_visits.sql', import.meta.url), 'utf8'));
        const today = sqlite.prepare("SELECT date('now', '+8 hours') AS day").get().day;
        const yesterday = sqlite.prepare("SELECT date('now', '+8 hours', '-1 day') AS day").get().day;
        const start = sqlite.prepare("SELECT date('now', '+8 hours', '-2 days') AS day").get().day;
        sqlite.prepare('UPDATE analytics_settings SET started_on = ?').run(start);
        sqlite.prepare('INSERT INTO analytics_daily (day, region, views) VALUES (?, ?, 4)').run(start, 'CN');
        let permitted = true;
        const env = {
            ADMIN_PASSWORD_HASH: salt + '.' + pbkdf2Sync(password, Buffer.from(salt, 'hex'), 100000, 32, 'sha256').toString('hex'),
            SESSION_SECRET: 'isolated-analytics-session-signing-secret',
            GITHUB_APP_ID: '123',
            GITHUB_INSTALLATION_ID: '456',
            GITHUB_APP_PRIVATE_KEY: 'unused',
            LOGIN_LIMIT: { limit: async () => ({ success: true }) },
            ANALYTICS_LIMIT: { limit: async () => ({ success: permitted }) },
            ANALYTICS_DB: {
                prepare(sql) {
                    const statement = sqlite.prepare(sql);
                    const bind = (...values) => ({
                        all: () => ({ results: statement.all(...values).map(row => ({ ...row })) }),
                        first: () => statement.get(...values),
                        run: () => statement.run(...values),
                        query: () => (/^SELECT/.test(sql) ? { results: statement.all(...values).map(row => ({ ...row })) } : statement.run(...values))
                    });
                    return { ...bind(), bind };
                },
                async batch(statements) {
                    return statements.map(statement => statement.query());
                }
            }
        };

        const call = (path, options) => worker.fetch(new Request(admin + '/api/' + path, options), env);
        const event = async (name, country, origin = officialSite, context = {}) => {
            const request = new Request(admin + '/api/analytics/event', {
                method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ event: name, ...context })
            });
            request.cf = { country };
            return worker.fetch(request, env);
        };

        assert.equal((await call('analytics')).status, 401);
        assert.equal((await event('views', 'CN', admin)).status, 403);
        assert.equal((await event('unknown', 'CN')).status, 400);
        permitted = false;
        assert.equal((await event('views', 'CN')).status, 429);
        permitted = true;
        const view = await event('views', 'CN', officialSite, { visitor: 'a'.repeat(32) });
        assert.equal(view.status, 204);
        assert.equal(view.headers.get('Access-Control-Allow-Origin'), officialSite);
        assert.equal((await event('quoteClicks', 'CN')).status, 204);
        assert.equal((await event('quoteSubmissions', 'CN')).status, 204);
        assert.equal((await event('views', null, officialSite, { visitor: 'a'.repeat(32) })).status, 204);
        const socialProduct = { source: 'social', page: 'product', product: '1200' };
        assert.equal((await event('whatsappClicks', 'CN', officialSite, socialProduct)).status, 204);
        assert.equal((await event('whatsappClicks', 'XX', officialSite, { ...socialProduct, product: 'email@example.test' })).status, 204);

        const login = await call('login', {
            method: 'POST', headers: { Origin: admin }, body: JSON.stringify({ user: 'TSJ_DSG', password })
        });
        assert.equal(login.status, 200);
        const headers = { Cookie: login.headers.get('Set-Cookie').split(';')[0] };
        const data = await (await call('analytics', { headers })).json();
        assert.equal(data.uniqueVisitors, 1);
        assert.equal(data.quoteConversion, 1 / 6);
        assert.deepEqual(data.totals, { views: 6, quoteClicks: 1, quoteSubmissions: 1, whatsappClicks: 2 });
        assert.deepEqual(data.daily, [
            { day: start, views: 4, quoteClicks: 0, quoteSubmissions: 0, whatsappClicks: 0 },
            { day: yesterday, views: 0, quoteClicks: 0, quoteSubmissions: 0, whatsappClicks: 0 },
            { day: today, views: 2, quoteClicks: 1, quoteSubmissions: 1, whatsappClicks: 2 }
        ]);
        assert.deepEqual(data.available, ['CN', 'XX']);
        const regional = await (await call('analytics?start=' + today + '&end=' + today + '&region=XX', { headers })).json();
        assert.deepEqual(regional.totals, { views: 1, quoteClicks: 0, quoteSubmissions: 0, whatsappClicks: 1 });
        assert.equal(regional.regions.length, 2);
        for (const [dimension, bucket, count] of [['source', 'social', 2], ['page', 'product', 2], ['product', '1200', 1]]) {
            const detail = await (await call('analytics?breakdown=' + dimension, { headers })).json();
            assert.deepEqual(detail.breakdown, [{ bucket, views: 0, quoteClicks: 0, quoteSubmissions: 0, whatsappClicks: count }]);
            assert.equal(detail.breakdownStartedOn, today);
        }
        assert.deepEqual((await (await call('analytics?breakdown=product&region=XX', { headers })).json()).breakdown, []);
        assert.equal((await call('analytics?start=2026-02-30', { headers })).status, 400);
        assert.equal((await call('analytics?region=china', { headers })).status, 400);
    } finally {
        sqlite.close();
    }
});
