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

test('商品下架从公开目录移除，排序与首页推荐按草稿生效', async () => {
    const { catalogForDisplay } = await import('../js/storefront-draft.js');
    const promoted = current.products.find(product => !current.featured.some(item => item.id === product.id));
    const removed = current.featured[0];
    const originalCategory = current.groups[0];
    const target = current.home.find(section => section.kind === 'shelf');
    const edit = (kind, id, field, value) => ({ kind, id, field, value });
    const draft = applyStorefrontDraft(current, [
        edit('product', promoted.id, 'shelf', String(target.group)),
        edit('product', promoted.id, 'priority', '82'),
        edit('product', promoted.id, 'group', String(originalCategory.id)),
        edit('product', promoted.id, 'gallery', '["assets/store/second.webp"]'),
        edit('product', promoted.id, 'image', 'assets/store/new-cover.webp'),
        edit('product', promoted.id, 'video', 'https://example.test/showcase.mp4'),
        edit('product', promoted.id, 'specifications', '[{"label":"Width","value":"600 mm"}]'),
        edit('product', removed.id, 'published', 'false'),
        edit('category', originalCategory.id, 'name', 'New category name'),
        edit('category', originalCategory.id, 'priority', '60'),
    ]);
    const visible = catalogForDisplay(draft);
    assert.equal(visible.products[0].id, promoted.id);
    assert.deepEqual(visible.products[0].gallery, ['assets/store/new-cover.webp', 'assets/store/second.webp']);
    assert.equal(visible.products[0].specifications[0].value, '600 mm');
    assert.equal(visible.products[0].group, originalCategory.id);
    assert.equal(visible.groups[0].name, 'New category name');
    assert.ok(draft.home.find(section => section.group === target.group && section.kind === 'shelf').products.includes(promoted.id));
    assert.ok(!visible.products.some(product => product.id === removed.id));
    assert.ok(!visible.featured.some(product => product.id === removed.id));
    assert.ok(draft.products.some(product => product.id === removed.id && !product.published));
    assert.throws(() => applyStorefrontDraft(current, [edit('product', promoted.id, 'image', 'assets/../../README.md')]));
    assert.throws(() => applyStorefrontDraft(current, [edit('product', promoted.id, 'video', 'https://user:secret@example.test/video')]));
});

test('CSV 批量更新正确读取引号、逗号和空单元格并拒绝重复商品', async () => {
    const { parseProductImport, productImportTemplate } = await import('../admin-worker/storefront-csv.js');
    const [first, second] = current.products;
    const text = '\uFEFF商品编号,新商品名称,参考价格,展示状态\r\n' +
        first.id + ',"Cabinet, with ""glass""",,下架\r\n' +
        second.id + ',,$100,\r\n';
    const batch = parseProductImport(text, current.products);
    assert.equal(batch.changed, 2);
    const draft = applyStorefrontDraft(current, batch.edits);
    assert.equal(draft.products[0].title, 'Cabinet, with "glass"');
    assert.equal(draft.products[0].price, first.price);
    assert.equal(draft.products[0].published, false);
    assert.equal(draft.products[1].price, '$100');
    assert.throws(() => parseProductImport(text + first.id + ',Duplicate,,上架', current.products));
    assert.throws(() => parseProductImport(productImportTemplate(current.products), current.products), /没有读到/);
});

test('创建商品草稿后允许继续编辑新品并防止重复编号', () => {
    const item = { id: 17655001234560, kind: 'product-create', field: 'create', value: JSON.stringify({
        title: '橡木展示柜', group: String(current.groups[0].id), price: '$80', moq: '1 cabinet',
        image: 'assets/store/new-cover.webp'
    }) };
    const edited = applyStorefrontDraft(current, [item, {
        kind: 'product', id: item.id, field: 'specifications', value: '[{"label":"材质","value":"橡木"}]'
    }]);
    assert.equal(edited.products[0].title, '橡木展示柜');
    assert.equal(edited.products[0].specifications[0].value, '橡木');
    assert.equal(current.products.length + 1, edited.products.length);
    assert.throws(() => applyStorefrontDraft(current, [item, item]), /已存在/);
    assert.throws(() => applyStorefrontDraft(current, [{ ...item, value: '{}' }]), /请填写/);
});

test('新建两级分类与批量导入的新品可以一次预览、翻译和发布', async () => {
    const { changedStorefrontText } = await import('../js/storefront-i18n.js');
    const { newProductImportTemplate, parseNewProductImport } = await import('../admin-worker/storefront-csv.js');
    const category = (id, name, parent) => ({ kind: 'category-create', id, field: 'create', value: JSON.stringify({ name, parent }) });
    const root = category(17655001234570, '展厅系列', 0);
    const child = category(root.id + 1, '橡木', root.id);
    const template = newProductImportTemplate();
    const groupIds = new Set([child.id]);
    let next = 17655001234580;
    const parse = text => parseNewProductImport(text, groupIds, () => next++);
    const csv = template + '"橡木柜, 玻璃门",' + child.id + ',$80,1,assets/store/cover.webp\r\n';
    const batch = parse(csv + '橡木桌,' + child.id + ',$90,2,https://example.test/table.webp\r\n');
    assert.equal(batch.changed, 2);
    const draft = applyStorefrontDraft(current, [...batch.edits, root, child]);
    assert.equal(draft.groups.at(-1).children[0].name, '橡木');
    assert.equal(draft.products[0].group, child.id);
    assert.deepEqual(draft.products.slice(0, 2).map(item => item.title), ['橡木柜, 玻璃门', '橡木桌']);
    assert.ok(changedStorefrontText(current, draft).some(item => item.key === 'category.' + child.id && item.source === '橡木'));
    assert.ok(changedStorefrontText(current, draft).some(item => item.source === '橡木柜, 玻璃门'));
    assert.throws(() => applyStorefrontDraft(current, [root, child, category(child.id + 1, '第三级', child.id)]), /一级分类/);
    assert.throws(() => applyStorefrontDraft(current, [root, root]), /已存在/);
    assert.throws(() => parse(template), /1 至 200/);
    assert.throws(() => parse(csv + '少封面,' + child.id + ',$90,2,\r\n'), /第 3 条/);
    assert.throws(() => parse(csv.replace(String(child.id), '9')), /分类编号无效/);
    assert.throws(() => parse(csv.replace('assets/store/cover.webp', 'http://example.test/cover.webp')), /第 2 条记录.*HTTPS/);
});

test('新版译文只匹配已审核的原文，并在更改后回退到原文', async () => {
    const { changedStorefrontText, currentStorefrontLanguage, localizeStorefront, mergeStorefrontTranslations } =
        await import('../js/storefront-i18n.js');
    const updated = applyStorefrontDraft(current, [
        { kind: 'company', id: 0, field: 'name', value: '陶舒居' },
        { kind: 'banner', id: 0, field: 'image', value: 'assets/store/new-banner.webp' }
    ]);
    assert.deepEqual(changedStorefrontText(current, updated), [{ key: 'company.name', source: '陶舒居' }]);
    const french = { key: 'company.name', source: '陶舒居', language: 'fr', text: 'Meubles TSJ' };
    const translated = mergeStorefrontTranslations(updated, [french]);
    assert.equal(localizeStorefront(translated, 'fr').company.name, 'Meubles TSJ');
    assert.equal(localizeStorefront(translated, 'en').company.name, '陶舒居');
    assert.equal(updated.company.name, '陶舒居');
    assert.equal(currentStorefrontLanguage(new URL('https://example.test/?lang=fr'), 'zh'), 'fr');
    assert.equal(currentStorefrontLanguage(new URL('https://example.test/')), 'en');
    const newer = applyStorefrontDraft(translated, [{ kind: 'company', id: 0, field: 'name', value: '陶舒居家居' }]);
    assert.equal(localizeStorefront(newer, 'fr').company.name, '陶舒居家居');
    assert.deepEqual(mergeStorefrontTranslations(newer, []).translations, {});
    assert.throws(() => mergeStorefrontTranslations(newer, [french]), /不一致/);
});

test('shared page and module copy follows the storefront draft without overriding popup rules', async () => {
    const { withEditorialDefaults, mergeEditorialSite } = await import('../js/storefront-editorial.js');
    const { changedStorefrontText, mergeStorefrontTranslations } = await import('../js/storefront-i18n.js');
    const site = {
        brand: { name: 'TSJ', tagline: 'Original' },
        popup: { title: 'Ask for a quote', enabled: true },
        craft: { details: [{ title: 'Cutting', desc: 'Accurate' }] },
    };
    const source = withEditorialDefaults(current, site);
    const edits = [
        { kind: 'brand', id: 0, field: 'tagline', value: 'Built to order' },
        { kind: 'craft', id: 0, field: 'details', value: JSON.stringify([{ title: 'Cutting', desc: 'CNC precision' }]) },
    ];
    const edited = applyStorefrontDraft(source, edits);
    const task = { key: 'editorial.brand.tagline', source: 'Built to order' };
    assert.ok(changedStorefrontText(source, edited).some(entry => entry.key === task.key && entry.source === task.source));
    const published = mergeStorefrontTranslations(edited, [{ ...task, language: 'en', text: 'Made to order' }]);
    const legacy = { ...site, popup: { ...site.popup, title: 'Existing popup translation', enabled: false } };
    const shown = mergeEditorialSite(legacy, site, published, 'en');
    assert.equal(shown.brand.tagline, 'Made to order');
    assert.equal(shown.popup.title, 'Existing popup translation');
    assert.equal(shown.popup.enabled, false);
    assert.equal(shown.craft.details[0].desc, 'CNC precision');
    assert.throws(() => applyStorefrontDraft(source, [{ kind: 'popup', id: 0, field: 'enabled', value: 'false' }]));
    assert.throws(() => applyStorefrontDraft(source, [{ kind: 'craft', id: 0, field: 'image', value: 'javascript:alert(1)' }]));
});

test('homepage artwork, video and recommendation sections accept the same draft operations', async () => {
    const { changedStorefrontText } = await import('../js/storefront-i18n.js');
    const { homeBlockEntry } = await import('../js/storefront-home.js');
    const item = current.products[0].id;
    const drafts = [
        { kind: 'home-art', id: 1, field: 'image', value: 'assets/store/replacement.webp' },
        { kind: 'home-art', id: 1, field: 'regionTarget.0', value: 'contact' },
        { kind: 'home-video', id: 6, field: 'video', value: 'https://example.com/replacement.mp4' },
        { kind: 'home-video', id: 6, field: 'introParagraphs', value: 'Workshop tour.\nMade to order.' },
        { kind: 'home-shelf', id: 8, field: 'products', value: JSON.stringify([item]) },
    ];
    const draft = applyStorefrontDraft(current, drafts);
    assert.equal(draft.home[1].image, 'assets/store/replacement.webp');
    assert.equal(draft.home[1].regions[0].target, 'contact');
    assert.equal(homeBlockEntry(draft, 6).video, 'https://example.com/replacement.mp4');
    assert.equal(homeBlockEntry(draft, 3).video, current.video);
    assert.deepEqual(draft.home[8].products, [item]);
    assert.deepEqual(draft.home[10], current.home[10]);
    assert.ok(changedStorefrontText(current, draft).some(entry => entry.key === 'home-video.6.paragraphs.1'));
    assert.throws(() => applyStorefrontDraft(current, [{ ...drafts[1], value: 'javascript:alert(1)' }]));
    assert.throws(() => applyStorefrontDraft(current, [{ ...drafts[4], value: '[123]' }]));
});

test('case editing, company materials, and homepage arrangement keep existing indexes stable', async () => {
    const { orderedHome } = await import('../js/storefront-home.js');
    const newId = current.home.length;
    const order = [{ id: newId, hidden: false }, ...current.home.slice(1).map((_, index) => ({ id: index + 1, hidden: index === 0 }))];
    const draft = applyStorefrontDraft(current, [
        { kind: 'case-banner', id: 0, field: 'image', value: 'assets/store/new-case.webp' },
        { kind: 'case-art', id: 1, field: 'image', value: 'assets/store/gallery.webp' },
        { kind: 'company', id: 0, field: 'album', value: '["assets/store/album.webp"]' },
        { kind: 'company', id: 0, field: 'markets', value: '[{"name":"Canada","share":"33.5"}]' },
        { kind: 'home-layout', id: 0, field: 'order', value: JSON.stringify(order) },
        { kind: 'home-create', id: newId, field: 'create',
            value: '{"kind":"art","title":"New promotion","image":"assets/store/hero.webp","width":"1000","height":"300"}' },
        { kind: 'home-art', id: 1, field: 'image', value: 'assets/store/preserved-index.webp' },
    ]);
    assert.equal(draft.cases[0].items[0].image, 'assets/store/new-case.webp');
    assert.equal(draft.cases[1].image, 'assets/store/gallery.webp');
    assert.deepEqual(draft.company.album, ['assets/store/album.webp']);
    assert.deepEqual(draft.company.markets, [{ name: 'Canada', share: 33.5 }]);
    assert.deepEqual(orderedHome(draft.home).slice(0, 3).map(({ id }) => id), [0, newId, 1]);
    assert.equal(draft.home[1].hidden, true);
    assert.equal(draft.home[1].image, 'assets/store/preserved-index.webp');
    assert.throws(() => applyStorefrontDraft(current, [{ kind: 'home-layout', id: 0, field: 'order', value: '[]' }]));
});
