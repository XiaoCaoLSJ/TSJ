import { editorialModules } from '../js/storefront-editorial.js?v=20261212.7';

export const editKinds = {
    banner: '首页轮播', company: '公司介绍', product: '商品管理', category: '商品分类',
    ...Object.fromEntries(Object.entries(editorialModules).map(([key, module]) => [key, module.title])),
};

const definitions = {
    banner: [{ key: 'image', title: '轮播图片', max: 2048, upload: 'image', hint: '建议接近 1920 × 649，避免裁掉重要内容。' }],
    company: [{ key: 'name', title: '公司名称', max: 160 }, { key: 'text', title: '公司简介（每行一段）', max: 8000, multiline: true }],
    product: [
        { key: 'title', title: '商品名称', max: 240 },
        { key: 'group', title: '商品分类' },
        { key: 'price', title: '参考价格', max: 80 },
        { key: 'moq', title: '最小起订量', max: 80 },
        { key: 'unit', title: '计价单位', max: 80, optional: true },
        { key: 'published', title: '官网展示', hint: '下架后会从商品列表、推荐区和详情页隐藏。' },
        { key: 'priority', title: '排序值', number: true, hint: '数字越大越靠前。相同数字保留原有顺序。' },
        { key: 'shelf', title: '首页推荐区' },
        { key: 'image', title: '商品封面', max: 2048, upload: 'image', hint: '推荐使用正方形图片。' },
        { key: 'gallery', title: '相册图片', list: 'image', limit: 12 },
        { key: 'video', title: '视频链接', max: 2048, optional: true, upload: 'video',
            hint: '可上传 MP4，建议使用 H.264 编码，最大 12 MB。也可填写能直接播放的 HTTPS 链接。留空可移除。' },
        { key: 'specifications', title: '商品规格', list: 'spec', limit: 32 },
        { key: 'packaging', title: '包装与交付', list: 'spec', limit: 32 },
    ],
    category: [
        { key: 'name', title: '分类名称', max: 120 },
        { key: 'priority', title: '分类排序值', number: true, hint: '数字越大，在同一级分类中越靠前。' },
    ],
};

function node(tag, text = '') {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
}

function label(title, control) {
    const result = node('label', title);
    result.append(control);
    return result;
}

function button(text, handler) {
    const control = node('button', text);
    control.type = 'button';
    control.className = 'btn btn-ghost btn-sm';
    control.addEventListener('click', handler);
    return control;
}

function addMediaUpload(wrapper, control, upload, kind, help) {
    const isVideo = kind === 'video';
    const name = isVideo ? '视频' : '图片';
    const max = isVideo ? 12 : 5;
    const choose = node('input');
    choose.type = 'file';
    choose.accept = isVideo ? '.mp4,video/mp4' : 'image/jpeg,image/png,image/webp,image/gif';
    const uploadLabel = label('上传' + name, choose);
    uploadLabel.className = 'store-upload';
    const status = node('small', help || '支持 JPG、PNG、WebP、GIF，最大 5 MB。');
    status.setAttribute('role', 'status');
    choose.addEventListener('change', async () => {
        const file = choose.files[0];
        if (!file) return;
        if (file.size > max * 1024 * 1024) {
            status.textContent = name + '超过 ' + max + ' MB，请压缩后重试。';
            choose.value = '';
            return;
        }
        choose.disabled = true;
        status.textContent = name + '上传中…';
        try {
            const result = await upload(file, kind);
            if (!control.isConnected) return;
            control.value = result.url;
            control.dispatchEvent(new Event('input', { bubbles: true }));
            status.textContent = name + '已上传，页面修改仍需预览并发布。';
        } catch (error) {
            status.textContent = error.message;
        } finally {
            choose.disabled = false;
            choose.value = '';
        }
    });
    wrapper.append(uploadLabel, status);
}

function listField(definition, initial, upload, onChange) {
    const fieldset = node('fieldset');
    fieldset.className = 'store-field-list';
    fieldset.append(node('legend', definition.title));
    const list = node('div');
    list.className = 'store-field-rows';
    const image = definition.list === 'image';
    const columns = image ? [['image', '图片地址']] : definition.columns || [['label', '名称'], ['value', '内容']];
    const rows = [];
    function readRows() {
        const active = rows.filter(row => row.controls.some(control => control.value.trim()));
        return JSON.stringify(active.map(row => image ? row.controls[0].value :
            Object.fromEntries(columns.map(([key], index) => [key, row.controls[index].value]))));
    }
    const add = button(image ? '添加相册图片' : '添加一项', () => {
        const controls = makeRow(image ? '' : {});
        controls[0].focus();
    });

    function makeRow(values) {
        const row = node('div');
        row.className = 'store-field-row';
        const controls = columns.map(([key, title], index) => {
            const control = node(definition.columns && key === 'desc' ? 'textarea' : 'input');
            control.maxLength = image ? 2048 : definition.columns ? 1000 : index === 0 ? 120 : 300;
            control.value = image ? values : values[key] || '';
            row.append(label(title, control));
            return control;
        });
        const saved = { controls, row };
        rows.push(saved);
        if (image) addMediaUpload(row, controls[0], upload, 'image');
        for (const control of controls) control.addEventListener('input', () => onChange(readRows()));
        row.append(button('移除', () => {
            rows.splice(rows.indexOf(saved), 1);
            row.remove();
            add.disabled = false;
            onChange(readRows());
        }));
        add.disabled = rows.length >= definition.limit;
        list.append(row);
        return controls;
    }

    for (const item of JSON.parse(initial)) makeRow(item);
    fieldset.append(list, add);
    return { element: fieldset, value: readRows };
}

export function catalogFields(kind) {
    return editorialModules[kind]?.fields || definitions[kind];
}

export function getFieldValue(entry, key, shelf, definition) {
    if (definition?.list === 'editorial') return JSON.stringify(entry[key] || []);
    if (key === 'gallery') return JSON.stringify((entry.gallery || []).filter(image => image !== entry.image));
    if (key === 'specifications' || key === 'packaging') return JSON.stringify(entry[key] || []);
    if (key === 'shelf') return String(shelf || 0);
    if (key === 'priority') return String(entry.priority || 0);
    if (key === 'published') return String(entry.published !== false);
    if (Array.isArray(entry[key])) return entry[key].join('\n');
    return String(entry[key] ?? '');
}

export function makeCatalogField(definition, initial, { choices, upload, onChange }) {
    if (definition.list) return listField(definition, initial, upload, onChange);
    const wrap = node('div');
    wrap.className = 'store-field';
    const control = node(choices ? 'select' : definition.multiline ? 'textarea' : 'input');
    if (choices) {
        for (const [value, title] of choices) control.add(new Option(title, value));
    } else if (definition.number) {
        control.type = 'number';
        control.min = '-9999';
        control.max = '9999';
        control.step = '1';
    } else {
        control.maxLength = definition.max;
    }
    control.required = !definition.optional;
    if (definition.multiline) control.rows = 6;
    control.value = initial;
    control.addEventListener('input', () => onChange(control.value));
    wrap.append(label(definition.title, control));
    if (definition.upload) addMediaUpload(wrap, control, upload, definition.upload, definition.hint);
    else if (definition.hint) wrap.append(node('small', definition.hint));
    return { element: wrap, value: () => control.value };
}
