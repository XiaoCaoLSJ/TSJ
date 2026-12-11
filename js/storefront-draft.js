const productFields = { title: 240, price: 80, moq: 80 };
const sectionFields = { name: 160, text: 8000 };

export function applyStorefrontDraft(config, edits) {
    if (!Array.isArray(edits) || !edits.length || edits.length > 200) throw new Error('没有可发布的修改，或本次修改太多。');
    const draft = structuredClone(config);
    for (const edit of edits) {
        const { kind, id, field, value } = edit || {};
        if (typeof value !== 'string' || !value.trim()) throw new Error('内容不能为空。');
        const clean = value.trim();
        if (kind === 'company' && Object.hasOwn(sectionFields, field) && clean.length <= sectionFields[field]) {
            draft.company[field] = field === 'text' ? clean.split(/\n+/).map(line => line.trim()).filter(Boolean) : clean;
        } else if (kind === 'banner' && field === 'image' && Number.isInteger(id)) {
            const banner = draft.home.find(section => section.kind === 'slides')?.items[id];
            const asset = /^assets\/[\w/.%-]+$/i.test(clean);
            const external = /^https:\/\//i.test(clean);
            if (!banner || clean.length > 2048 || (!asset && !external) ||
                asset && clean.split('/').includes('..')) throw new Error('轮播图片地址无效。');
            if (banner.image !== clean) {
                banner.image = clean;
                delete banner.smallImage;
            }
        } else if (kind === 'product' && Number.isSafeInteger(id) && Object.hasOwn(productFields, field) && clean.length <= productFields[field]) {
            const entries = [...draft.products, ...draft.featured].filter(product => product.id === id);
            if (!entries.length) throw new Error('找不到要修改的商品。');
            for (const product of entries) product[field] = clean;
        } else {
            throw new Error('有一项修改格式无效，请检查后再试。');
        }
    }
    return draft;
}
