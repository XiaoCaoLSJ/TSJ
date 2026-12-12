const text = (key, title, multiline = false) => ({ key, title, multiline, max: multiline ? 4000 : 240, optional: true });
const image = { key: 'image', title: '图片', upload: 'image', max: 2048, optional: true };
const intro = [text('eyebrow', '小标题'), text('title', '标题'), text('titleAccent', '标题强调文字'), text('desc', '说明', true)];
const rows = (key, title, columns) => ({ key, title, list: 'editorial', limit: 32, columns });

export const editorialModules = {
    brand: { title: '品牌标识', fields: [text('name', '品牌名称'), text('mark', '页脚品牌字母'), text('tagline', '品牌标语')] },
    craft: { title: '做工细节', view: 'company', fields: [
        ...intro, image, rows('points', '工艺数据', [['label', '名称'], ['value', '数值']]),
        rows('details', '工艺说明', [['title', '标题'], ['desc', '说明']]),
    ] },
    pricing: { title: '价格优势', view: 'company', fields: [
        ...intro, text('columnA', '对比列一'), text('columnB', '对比列二'),
        rows('rows', '价格对比', [['item', '项目'], ['retail', '零售价'], ['tsj', '工厂价'], ['save', '节省']]),
        text('bullets', '补充说明（每行一项）', true), text('note', '价格备注', true),
    ] },
    contactSection: { title: '联系区与表单文案', view: 'contact', fields: [
        ...intro, text('formTitle', '表单标题'), text('formDesc', '表单说明', true),
    ] },
    popup: { title: '询盘弹窗', fields: [
        text('badge', '角标'), text('title', '弹窗标题'), text('desc', '弹窗说明', true), image,
        text('submitText', '提交按钮'), text('note', '提交前提示', true), text('successTitle', '成功标题'),
        text('successDesc', '成功说明', true),
    ] },
    footer: { title: '页脚', fields: [text('about', '公司简介', true), text('copyright', '版权文字')] },
    meta: { title: '网站标题与简介', fields: [text('title', '浏览器标签页标题'), text('description', '搜索结果简介', true)] },
};

export function withEditorialDefaults(config, site) {
    const editorial = {};
    for (const [kind, { fields }] of Object.entries(editorialModules)) {
        editorial[kind] = Object.fromEntries(fields.map(({ key, list }) => [
            key, config.editorial?.[kind]?.[key] ?? site?.[kind]?.[key] ?? (list || key === 'bullets' ? [] : ''),
        ]));
    }
    return { ...config, editorial };
}

export function applyEditorialEdit(draft, kind, field, value, mediaAddress) {
    const definition = editorialModules[kind].fields.find(item => item.key === field);
    if (!draft.editorial || !definition) throw new Error('找不到要编辑的官网字段。');
    let result = value;
    if (definition.list) {
        const items = JSON.parse(value);
        if (!Array.isArray(items) || items.length > definition.limit) throw new Error('请检查列表格式和条目数量。');
        result = items.map(item => Object.fromEntries(definition.columns.map(([key]) => {
            if (typeof item?.[key] !== 'string' || item[key].length > 1000) throw new Error('列表文字格式不正确或过长。');
            return [key, item[key].trim()];
        })));
    } else {
        if (value.length > definition.max) throw new Error('文字或链接过长。');
        if (definition.upload) result = mediaAddress(value, true);
        if (field === 'bullets') result = value.split(/\n+/).map(line => line.trim()).filter(Boolean);
    }
    draft.editorial[kind][field] = result;
}

export function* editorialText(config) {
    for (const [kind, { fields }] of Object.entries(editorialModules)) {
        const section = config.editorial?.[kind];
        if (!section) continue;
        for (const { key, upload, columns } of fields) {
            if (upload || key === 'mark') continue;
            const path = 'editorial.' + kind + '.' + key;
            if (columns) {
                for (const [index, row] of (section[key] || []).entries()) {
                    for (const [column] of columns) {
                        if (!['retail', 'tsj', 'save'].includes(column)) yield [path + '.' + index + '.' + column, row, column];
                    }
                }
            } else if (Array.isArray(section[key])) {
                for (const [index] of section[key].entries()) yield [path + '.' + index, section[key], index];
            } else {
                yield [path, section, key];
            }
        }
    }
}

export function mergeEditorialSite(site, source, storefront, language) {
    if (!storefront.editorial) return site;
    const editorial = structuredClone(storefront.editorial);
    for (const [key, object, field] of editorialText({ editorial })) {
        const path = key.split('.').slice(1);
        const lookup = config => path.reduce((value, part) => value?.[part], config);
        const entry = storefront.translations?.[key];
        const text = entry?.source === object[field] ? entry.languages?.[language] : undefined;
        if (text) object[field] = text;
        else if (lookup(source) === object[field]) object[field] = lookup(site) ?? object[field];
    }
    const merged = { ...site };
    for (const [kind, section] of Object.entries(editorial)) merged[kind] = { ...site[kind], ...section };
    return merged;
}
