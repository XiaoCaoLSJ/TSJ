import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { postDeliveryJson, requireAcceptance, sendFormSubmit } from '../js/enquiry.js';

test('successful HTTP requests need explicit FormSubmit and Web3Forms acceptance', async (t) => {
    const responses = [
        [200, JSON.stringify({ success: true }), true],
        [200, JSON.stringify({ success: 'true' }), true],
        [200, JSON.stringify({ success: false, message: 'Rejected' }), false],
        [200, JSON.stringify({ success: 'false', message: 'Needs Activation' }), false],
        [200, '{}', false],
        [200, '<html>unexpected upstream response</html>', false],
        [202, '', false],
        [429, JSON.stringify({ success: true }), false],
        [502, '<html>upstream error</html>', false]
    ];
    let reply;
    t.mock.method(globalThis, 'fetch', () => Promise.resolve(reply));
    for (const [status, body, accepted] of responses) {
        for (const provider of ['FormSubmit', 'Web3Forms']) {
            reply = new Response(body, { status });
            const result = await postDeliveryJson('https://provider.invalid', {});
            if (accepted) assert.equal(requireAcceptance(result, provider), result);
            else assert.throws(() => requireAcceptance(result, provider));
        }
    }
});

test('FormSubmit receives both forms and uses the optional reply address only when supplied', async (t) => {
    const deliveries = [];
    t.mock.method(globalThis, 'fetch', (url, request) => {
        deliveries.push({ url, body: JSON.parse(request.body), signal: request.signal });
        return Promise.resolve(Response.json({ success: 'true' }));
    });
    const lead = { name: 'QA Visitor', phone: '+1 212 555 0142', country: 'Canada', submittedAt: 'QA', page: 'https://xiaocaolsj.github.io/TSJ/' };
    await sendFormSubmit('business@example.test', 'Popup QA', { ...lead, source: 'popup' });
    await sendFormSubmit('business@example.test', 'Bottom QA', { ...lead, source: 'contact-form', email: 'reply@example.test', region: 'Toronto', interest: 'Cabinetry', message: 'Project details' });
    const [popup, full] = deliveries.map(x => x.body);
    assert.equal(deliveries[0].url, 'https://formsubmit.co/ajax/business%40example.test');
    assert.ok(deliveries.every(x => x.signal instanceof AbortSignal));
    assert.equal(popup.name, lead.name);
    assert.equal(popup.Phone, lead.phone);
    assert.equal(popup.Source, 'popup');
    assert.equal('email' in popup, false);
    assert.equal(full.email, 'reply@example.test');
    assert.equal(full.Source, 'contact-form');
    assert.equal(full['City / State'], 'Toronto');
    assert.equal(full.message, 'Project details');
});

test('all language overlays inherit the collection links from the master', async () => {
    const root = new URL('../data/', import.meta.url);
    const master = JSON.parse(await readFile(new URL('site.json', root), 'utf8'));
    assert.deepEqual(master.collections.cards.map(card => card.link), ['#contact', '#contact', '#contact']);
    for (const { code } of master.i18n.languages) {
        if (code === master.i18n.source) continue;
        const overlay = JSON.parse(await readFile(new URL('i18n/' + code + '.json', root), 'utf8'));
        assert.ok(overlay.collections.cards.every(card => !Object.hasOwn(card, 'link')), code);
        assert.equal(Object.keys(overlay._meta.auto).some(key => /^collections\.cards\.\d+\.link$/.test(key)), false, code);
    }
});
