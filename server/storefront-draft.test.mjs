import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyStorefrontDraft } from '../js/storefront-draft.js';

const current = JSON.parse(readFileSync(new URL('../data/storefront.json', import.meta.url)));

test('storefront changes apply to deployed sections and leave unedited source data intact', () => {
    const product = current.products[0];
    const initialSlide = current.home[0].items[0];
    const draft = applyStorefrontDraft(current, [
        { kind: 'banner', id: 0, field: 'image', value: 'assets/store/new-banner.webp' },
        { kind: 'company', id: 0, field: 'text', value: 'A new introduction.\n\nSecond paragraph.' },
        { kind: 'product', id: product.id, field: 'title', value: 'Revised name' },
    ]);
    assert.notEqual(initialSlide.image, draft.home[0].items[0].image);
    assert.ok(initialSlide.smallImage);
    assert.equal(draft.home[0].items[0].smallImage, undefined);
    assert.deepEqual(draft.company.text, ['A new introduction.', 'Second paragraph.']);
    assert.notEqual(product.title, draft.products[0].title);
    assert.deepEqual(current.products[1], draft.products[1]);
    assert.throws(() => applyStorefrontDraft(current, [{ kind: 'banner', id: 0, field: 'image', value: 'javascript:alert(1)' }]));
    assert.throws(() => applyStorefrontDraft(current, [{ kind: 'product', id: product.id, field: 'id', value: '5' }]));
});
