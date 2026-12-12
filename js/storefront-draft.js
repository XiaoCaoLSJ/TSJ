import { homeBlockKinds } from './storefront-home.js?v=20261212.9';
import { applyEditorialEdit, editorialModules } from './storefront-editorial.js?v=20261212.7';

const productFields = { title: 240, price: 80, moq: 80, unit: 80 };
const sectionFields = { name: 160, text: 8000 };
const maxMedia = 12;

export function storefrontGroups(groups) {
    return groups.flatMap(group => [group, ...group.children]);
}

export function groupsWithDraft(groups, edits) {
    const tree = structuredClone(groups);
    const all = new Set(storefrontGroups(tree).map(group => group.id));
    for (const { id, field, value } of edits.filter(edit => edit?.kind === 'category-create')) {
        if (!Number.isSafeInteger(id) || id <= 0 || id >= 1e15 || field !== 'create' || typeof value !== 'string' || value.length > 1000) {
            throw new Error('新增分类资料无效。');
        }
        if (all.has(id)) throw new Error('此分类编号已存在，请重新新增。');
        let fields;
        try { fields = JSON.parse(value); }
        catch { throw new Error('新增分类资料无效。'); }
        const name = typeof fields?.name === 'string' ? fields.name.trim() : '';
        if (!name || name.length > 120) throw new Error('请填写分类名称，最多 120 个字符。');
        const parent = fields.parent === 0 ? null : tree.find(group => group.id === fields.parent);
        if (fields.parent !== 0 && !parent) throw new Error('请选择有效的一级分类。');
        const entries = parent ? parent.children : tree;
        entries.push({ id, name, children: [] });
        all.add(id);
    }
    return tree;
}

export function byPriority(entries) {
    return [...entries].sort((first, second) => (second.priority || 0) - (first.priority || 0));
}

export function catalogForDisplay(config) {
    const visible = entries => byPriority(entries.filter(product => product.published !== false));
    return {
        ...config,
        groups: byPriority(config.groups).map(group => ({ ...group, children: byPriority(group.children) })),
        products: visible(config.products),
        featured: visible(config.featured)
    };
}

function mediaAddress(value, optional = false) {
    if (optional && !value) return '';
    const local = /^assets\/[\w./-]+$/i.test(value) && value.split('/').every(part => part && part !== '.' && part !== '..');
    let secure = false;
    try {
        const url = new URL(value);
        secure = url.protocol === 'https:' && !url.username && !url.password;
    } catch { /* Local assets are validated separately. */ }
    if (value.length > 2048 || (!local && !secure)) throw new Error('请填写 HTTPS 链接或站内素材地址。');
    return value;
}

function integer(value, minimum, maximum) {
    const number = Number(value);
    if (!/^-?\d+$/.test(value) || !Number.isSafeInteger(number) || number < minimum || number > maximum) {
        throw new Error('排序或分类编号无效。');
    }
    return number;
}

function records(value, length) {
    let items;
    try { items = JSON.parse(value); }
    catch { throw new Error('图片或规格格式无效。'); }
    if (!Array.isArray(items) || items.length > length) throw new Error('图片或规格数量超过限制。');
    return items;
}

function specs(value) {
    return records(value, 32).map(row => {
        if (!row || typeof row.label !== 'string' || typeof row.value !== 'string' || !row.label.trim() ||
            !row.value.trim() || row.label.length > 120 || row.value.length > 300) throw new Error('规格的名称和内容都需要填写。');
        return { label: row.label.trim(), value: row.value.trim() };
    });
}

function setProductField(product, field, value, groupIds) {
    if (Object.hasOwn(productFields, field) && value.length <= productFields[field] && (value || field === 'unit')) {
        product[field] = value;
    } else if (field === 'image') {
        const prior = product.image;
        product.image = mediaAddress(value);
        if (product.gallery?.length) product.gallery = [...new Set([product.image, ...product.gallery.filter(url => url !== prior)])];
    } else if (field === 'video') {
        product.video = mediaAddress(value, true);
    } else if (field === 'gallery') {
        const images = records(value, maxMedia).map(url => {
            if (typeof url !== 'string') throw new Error('相册图片地址无效。');
            return mediaAddress(url.trim());
        });
        product.gallery = [...new Set([product.image, ...images])];
    } else if (field === 'specifications' || field === 'packaging') {
        product[field] = specs(value);
    } else if (field === 'group' && groupIds.has(Number(value))) {
        product.group = Number(value);
    } else if (field === 'published' && ['true', 'false'].includes(value)) {
        product.published = value === 'true';
    } else if (field === 'priority') {
        product.priority = integer(value, -9999, 9999);
    } else {
        throw new Error('有一项商品资料格式无效，请检查后再试。');
    }
}

export function createStorefrontProduct(id, value, groups) {
    let fields;
    try { fields = JSON.parse(value); }
    catch { throw new Error('新品资料格式无效。'); }
    if (!fields || Array.isArray(fields) || typeof fields !== 'object') throw new Error('新品资料格式无效。');
    const product = { id };
    for (const field of ['title', 'group', 'price', 'moq', 'image']) {
        if (typeof fields[field] !== 'string') throw new Error('请填写新品的名称、分类、参考价格、起订量和封面。');
        setProductField(product, field, fields[field].trim(), groups);
    }
    return product;
}

function setHomeBlock(draft, kind, id, field, value, groups, products) {
    const page = kind === 'case-art' ? 'cases' : 'home';
    const section = draft[page][id];
    if (!Number.isSafeInteger(id) || id < 1 || kind !== (page === 'cases' ? 'case-' : 'home-') + section?.kind) {
        throw new Error('找不到这个首页区块。');
    }
    function target() {
        if (!value || ['products', 'contact', 'company', 'cases'].includes(value) ||
            /^group:[1-9]\d*$/.test(value) && groups.has(Number(value.slice(6)))) return value;
        throw new Error('请选择有效的跳转位置。');
    }
    if (section.kind === 'art') {
        const regionField = /^(regionImage|regionTarget)\.(\d+)$/.exec(field);
        if (field === 'image' || (field === 'strip' && section.strip)) {
            section[field] = mediaAddress(value);
            return;
        }
        if (field === 'action' && !section.regions?.length && !section.strip) {
            section.action = target();
            return;
        }
        const region = regionField && section.regions?.[Number(regionField[2])];
        if (region && (regionField[1] === 'regionTarget' || region.image)) {
            if (regionField[1] === 'regionTarget') region.target = target();
            else region.image = mediaAddress(value);
            return;
        }
    }
    if (section.kind === 'video') {
        if (field === 'image' || field === 'video') {
            section[field] = mediaAddress(value);
            return;
        }
        if (section.introduction && field === 'introTitle' && value.length <= 240) {
            section.introduction.title = value;
            return;
        }
        if (section.introduction && field === 'introParagraphs' && value.length <= 8000) {
            section.introduction.paragraphs = value.split(/\n+/).map(line => line.trim()).filter(Boolean);
            return;
        }
    }
    if (section.kind === 'shelf' && field === 'products') {
        const ids = records(value, 50);
        if (new Set(ids).size !== ids.length || ids.some(id => !products.has(id))) {
            throw new Error('首页推荐商品有重复或找不到的条目。');
        }
        section.products = ids;
        return;
    }
    throw new Error('找不到要编辑的首页字段。');
}

function setCompanyField(company, field, value) {
    if (Object.hasOwn(sectionFields, field) && value && value.length <= sectionFields[field]) {
        company[field] = field === 'text' ? value.split(/\n+/).map(line => line.trim()).filter(Boolean) : value;
    } else if (field === 'album') {
        company.album = records(value, 24).map(image => {
            if (typeof image !== 'string') throw new Error('相册图片格式无效。');
            return mediaAddress(image.trim());
        });
    } else if (['facts', 'trade', 'terms'].includes(field)) {
        company[field] = specs(value);
    } else if (field === 'mainProducts' && value.length <= 4000) {
        company.mainProducts = value.split(/\n+/).map(line => line.trim()).filter(Boolean);
    } else if (field === 'markets') {
        company.markets = records(value, 32).map(row => {
            if (typeof row?.name !== 'string' || !row.name.trim() || row.name.length > 120 ||
                typeof row.share !== 'string' || !/^\d{1,3}(?:\.\d{1,2})?$/.test(row.share) || Number(row.share) > 100) {
                throw new Error('请填写市场名称以及 0 至 100 之间的占比。');
            }
            return { name: row.name.trim(), share: Number(row.share) };
        });
    } else {
        throw new Error('公司资料格式无效。');
    }
}

function addHomeBlock(draft, id, value, groups) {
    const { kind, title, image, width, height, group } = JSON.parse(value);
    if (id !== draft.home.length || id >= 60 || typeof title !== 'string' || !title.trim() || title.length > 80 ||
        !['art', 'video', 'shelf'].includes(kind)) throw new Error('首页区块资料无效或数量已达上限。');
    const block = { kind, editorTitle: title.trim(), displayOrder: Math.max(...draft.home.map((section, index) => section.displayOrder ?? index)) + 1 };
    if (kind === 'shelf') {
        if (!groups.has(Number(group)) || draft.home.some(section => section.kind === 'shelf' && section.group === Number(group))) {
            throw new Error('请选择尚未添加推荐区的商品分类。');
        }
        Object.assign(block, { group: Number(group), products: [] });
    } else {
        if (typeof image !== 'string') throw new Error('请上传区块图片。');
        block.image = mediaAddress(image);
        if (kind === 'art') {
            block.width = integer(width, 1, 12000);
            block.height = integer(height, 1, 12000);
        } else {
            block.introduction = { title: '', paragraphs: [] };
        }
    }
    draft.home.push(block);
}

function setHomeLayout(home, value) {
    const order = records(value, 60);
    if (order.length !== home.length - 1 || new Set(order.map(row => row?.id)).size !== order.length ||
        order.some(row => !Number.isSafeInteger(row?.id) || row.id < 1 || !home[row.id] || typeof row.hidden !== 'boolean')) {
        throw new Error('首页排序与当前区块不一致，请重新载入草稿。');
    }
    for (const [index, row] of order.entries()) {
        home[row.id].displayOrder = index + 1;
        home[row.id].hidden = row.hidden;
    }
}

export function applyStorefrontDraft(config, edits) {
    if (!Array.isArray(edits) || !edits.length || edits.length > 2500) throw new Error('没有可发布的修改，或本次修改太多。');
    const draft = structuredClone(config);
    draft.groups = groupsWithDraft(config.groups, edits);
    const groups = new Map(storefrontGroups(draft.groups).map(group => [group.id, group]));
    for (const edit of edits) {
        if (edit?.kind === 'home-create') {
            if (edit.field !== 'create' || typeof edit.value !== 'string' || edit.value.length > 5000) throw new Error('区块资料无效。');
            addHomeBlock(draft, edit.id, edit.value, groups);
        }
    }
    const shelves = draft.home.filter(section => section.kind === 'shelf');
    const products = new Map();
    const additions = [];
    const galleries = [];
    for (const product of [...draft.products, ...draft.featured]) {
        if (!products.has(product.id)) products.set(product.id, []);
        products.get(product.id).push(product);
    }
    for (const edit of edits) {
        const { kind, id, field, value } = edit || {};
        if (kind === 'category-create' || kind === 'home-create') continue;
        if (typeof value !== 'string' || value.length > 40000) throw new Error('内容格式无效。');
        const clean = value.trim();
        if (kind === 'home-layout' && id === 0 && field === 'order') {
            setHomeLayout(draft.home, clean);
        } else if (Object.hasOwn(homeBlockKinds, kind) && kind !== 'case-banner') {
            setHomeBlock(draft, kind, id, field, clean, groups, products);
        } else if (Object.hasOwn(editorialModules, kind) && id === 0) {
            applyEditorialEdit(draft, kind, field, clean, mediaAddress);
        } else if (kind === 'company' && id === 0) {
            setCompanyField(draft.company, field, clean);
        } else if (['banner', 'case-banner'].includes(kind) && field === 'image' && Number.isInteger(id)) {
            const banner = draft[kind === 'banner' ? 'home' : 'cases'].find(section => section.kind === 'slides')?.items[id];
            if (!banner) throw new Error('找不到轮播图片。');
            const image = mediaAddress(clean);
            if (banner.image !== image) {
                banner.image = image;
                delete banner.smallImage;
            }
        } else if (kind === 'category' && groups.has(id)) {
            const group = groups.get(id);
            if (field === 'name' && clean && clean.length <= 120) group.name = clean;
            else if (field === 'priority') group.priority = integer(clean, -9999, 9999);
            else throw new Error('请填写有效的分类名称或展示顺序。');
        } else if (kind === 'product-create' && Number.isSafeInteger(id) && id > 0 && id < 1e15 && field === 'create') {
            if (products.has(id)) throw new Error('此商品编号已存在，请重新新增。');
            const product = createStorefrontProduct(id, clean, groups);
            additions.push(product);
            products.set(id, [product]);
        } else if (kind === 'product' && products.has(id)) {
            if (field === 'shelf') {
                const group = integer(clean, 0, Number.MAX_SAFE_INTEGER);
                if (group && !shelves.some(section => section.group === group)) throw new Error('找不到选中的首页推荐区。');
                for (const shelf of shelves) {
                    if (shelf.group === group) {
                        if (!shelf.products.includes(id)) shelf.products.push(id);
                    } else {
                        shelf.products = shelf.products.filter(item => item !== id);
                    }
                }
            } else if (field === 'gallery') {
                galleries.push({ entries: products.get(id), value: clean });
            } else {
                for (const product of products.get(id)) setProductField(product, field, clean, groups);
            }
        } else {
            throw new Error('有一项修改找不到对应内容，请检查后再试。');
        }
    }
    for (const { entries, value } of galleries) {
        for (const product of entries) setProductField(product, 'gallery', value, groups);
    }
    draft.products.unshift(...additions);
    return draft;
}
