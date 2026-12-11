import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from './worker.mjs';

test('an enquiry persists before its notification and only authenticated users can read or edit it', async t => {
    const db = new DatabaseSync(':memory:');
    t.after(() => db.close());
    for (const file of ['0002_inquiries.sql', '0003_inquiry_notification_attempts.sql']) {
        db.exec(readFileSync(new URL('../migrations/' + file, import.meta.url), 'utf8'));
    }
    const password = 'local-inquiry-test-password';
    const salt = Buffer.alloc(16, 1);
    const env = {
        ADMIN_PASSWORD_HASH: salt.toString('hex') + '.' + pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex'),
        SESSION_SECRET: 'local-inquiry-test-signing-secret-unused-in-production',
        GITHUB_APP_ID: '1', GITHUB_INSTALLATION_ID: '2', GITHUB_APP_PRIVATE_KEY: 'unused',
        LOGIN_LIMIT: { limit: async () => ({ success: true }) },
        ANALYTICS_LIMIT: { limit: async () => ({ success: true }) },
        ANALYTICS_DB: {
            prepare(sql) {
                const statement = db.prepare(sql);
                const bind = (...values) => ({
                    all: async () => ({ results: statement.all(...values) }),
                    first: async () => statement.get(...values),
                    run: async () => ({ meta: statement.run(...values) })
                });
                return { ...bind(), bind };
            },
        },
    };
    const deferred = [];
    const context = { waitUntil: task => deferred.push(task) };
    const origin = 'https://worker.test';
    const call = (route, method = 'GET', body, cookie = '', source = origin) => worker.fetch(
        new Request(origin + '/api/' + route, {
            method, headers: { Origin: source, Cookie: cookie }, body: body && JSON.stringify(body),
        }), env, context,
    );
    let configAvailable = false;
    t.mock.method(globalThis, 'fetch', async resource => {
        assert.equal(resource, 'https://tsjtaoshuoju.com/data/site.json');
        return configAvailable ? Response.json({ leadSettings: { recipientEmail: 'qa@example.test' } }) : new Response(null, { status: 503 });
    });
    const lead = {
        id: 'abc12345-7890-4567-b012-345678901234', name: 'Test Customer', country: 'Canada',
        phone: '+1 555 123 4567', source: 'contact-form', page: 'https://tsjtaoshuoju.com/?item=12&private=redact',
        interest: 'Kitchen cabinetry', message: 'A small kitchen.',
    };
    assert.equal((await call('inquiries', 'POST', lead, '', 'https://unrelated.test')).status, 403);
    assert.equal((await call('inquiries', 'POST', { ...lead, phone: '123' })).status, 400);
    assert.equal((await call('inquiries')).status, 401);
    const reply = await call('inquiries', 'POST', lead);
    assert.equal(reply.status, 202);
    assert.deepEqual(await reply.json(), { accepted: true });
    assert.equal((await call('inquiries', 'POST', lead)).status, 202);
    assert.equal(deferred.length, 1);
    await Promise.all(deferred);
    assert.equal(db.prepare('SELECT notification FROM inquiries').get().notification, 'failed');
    const login = await call('login', 'POST', { user: 'TSJ_DSG', password });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const list = await (await call('inquiries?q=kitchen&status=new', 'GET', undefined, cookie)).json();
    assert.equal(list.rows.length, 1);
    assert.equal(list.pending, 1);
    assert.equal(list.rows[0].page, 'https://tsjtaoshuoju.com/?item=12');
    const followUp = { id: lead.id, status: 'quoted', note: 'Quote sent', revision: 0 };
    assert.equal((await call('inquiries', 'PATCH', followUp)).status, 401);
    assert.equal((await call('inquiries', 'PATCH', followUp, cookie)).status, 200);
    assert.equal((await call('inquiries', 'PATCH', followUp, cookie)).status, 409);
    const updated = await (await call('inquiries?status=quoted', 'GET', undefined, cookie)).json();
    assert.equal(updated.pending, 0);
    assert.equal(updated.rows[0].note, 'Quote sent');
    configAvailable = true;
    const response = await call('inquiries/notify', 'POST', { id: lead.id }, cookie);
    assert.equal(response.status, 200);
    const { mail } = await response.json();
    assert.equal(mail.attempt, 1);
    assert.equal((await call('inquiries/notify', 'POST', { id: lead.id }, cookie)).status, 409);
    assert.equal((await call('inquiries/notification', 'POST', { id: lead.id, proof: mail.proof, attempt: 0, accepted: true })).status, 403);
    assert.equal((await call('inquiries/notification', 'POST', { id: lead.id, proof: mail.proof, attempt: 1, accepted: true })).status, 200);
    assert.equal(db.prepare('SELECT notification FROM inquiries').get().notification, 'accepted');

});
