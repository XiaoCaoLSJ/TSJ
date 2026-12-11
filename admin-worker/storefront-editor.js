import { applyStorefrontDraft } from '../js/storefront-draft.js?v=20261211.1';

const storageKey = 'tsj-storefront-draft-v1';
const modes = { banner: '首页轮播', company: '公司介绍', product: '商品资料' };
const fields = {
    banner: [{ key: 'image', title: '图片地址（建议接近 1920 × 649）', max: 2048 }],
    company: [{ key: 'name', title: '公司名称', max: 160 }, { key: 'text', title: '公司简介（每行一段）', max: 8000, multiline: true }],
    product: [{ key: 'title', title: '商品名称', max: 240 }, { key: 'price', title: '参考价格', max: 80 }, { key: 'moq', title: '最小起订量', max: 80 }],
};

function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); }
    catch { return null; }
}

function save(key, value) {
    try {
        if (value == null) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch { return false; }
}

function node(tag, text = '') {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
}

export function bindStorefrontEditor(api, onPublished) {
    const byId = id => document.getElementById(id);
    const mode = byId('storeEditMode');
    const picker = byId('storeEditItem');
    const search = byId('storeEditSearch');
    const form = byId('storeEditFields');
    const status = byId('storeEditMessage');
    const dialog = byId('storePreviewDialog');
    const frame = byId('storePreviewFrame');
    const publish = byId('storePublish');
    const preview = byId('storePreview');
    const size = byId('storePreviewMobile');
    const visualFrame = byId('storeVisualFrame');
    const visualDialog = byId('storeVisualDialog');
    for (const [key, label] of Object.entries(modes)) mode.add(new Option(label, key));
    let base;
    let sha;
    let edits = [];
    let context = null;
    let publishing = false;
    let conflict = false;
    let loading = false;
    let visual = true;
    let visualToken;
    let visualChoice;

    function selectedKey() {
        return [mode.value, Number(picker.value)];
    }

    function keepDraft() {
        preview.disabled = !edits.length || conflict;
        status.textContent = save(storageKey, edits.length ? { sha, edits } : null)
            ? (edits.length ? '草稿已保存' : '没有待发布的修改') : '浏览器无法保存草稿，请勿关闭此页面。';
    }

    function recordEdit(kind, id, field, original, value) {
        edits = edits.filter(edit => !(edit.kind === kind && edit.id === id && edit.field === field));
        if (value !== original) edits.push({ kind, id, field, value });
    }

    function renderFields() {
        const [kind, id] = selectedKey();
        buildFields(form, kind, id);
    }

    function buildFields(container, kind, id, pending) {
        if (!base) return;
        const entry = kind === 'company' ? base.company : kind === 'banner'
            ? base.home.find(section => section.kind === 'slides')?.items[id] :
            [...base.products, ...base.featured].find(product => product.id === id);
        container.replaceChildren();
        if (!entry) return;
        for (const { key, title, max, multiline } of fields[kind]) {
            const control = node(multiline ? 'textarea' : 'input');
            control.maxLength = max;
            control.required = true;
            if (multiline) control.rows = 6;
            const prior = edits.find(edit => edit.kind === kind && edit.id === id && edit.field === key);
            const original = Array.isArray(entry[key]) ? entry[key].join('\n') : entry[key] || '';
            control.value = prior?.value ?? original;
            const record = () => recordEdit(kind, id, key, original, control.value);
            if (pending) pending.push(record);
            else control.addEventListener('input', () => { record(); keepDraft(); });
            const label = node('label', title);
            label.append(control);
            container.append(label);
        }
    }

    function renderPicker() {
        if (!base) return;
        const kind = mode.value;
        const previous = picker.value;
        search.closest('label').hidden = kind !== 'product';
        picker.closest('label').hidden = kind === 'company';
        const keyword = search.value.trim().toLowerCase();
        const products = new Map([...base.products, ...base.featured].map(product => [product.id, product]));
        const options = kind === 'banner' ? (base.home.find(section => section.kind === 'slides')?.items || [])
            .map((_, index) => [index, '第 ' + (index + 1) + ' 张轮播图']) : kind === 'product'
            ? [...products.values()].filter(product => product.title.toLowerCase().includes(keyword) || String(product.id).includes(keyword))
                .map(product => [product.id, product.title]) : [[0, '公司介绍']];
        picker.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
        if (options.some(([value]) => String(value) === previous)) picker.value = previous;
        renderFields();
    }

    mode.addEventListener('change', renderPicker);
    search.addEventListener('input', renderPicker);
    picker.addEventListener('change', renderFields);
    function draftParams(token, selection) {
        const params = new URLSearchParams({ preview: '1', 'storefront-preview': '1', 'draft-token': token });
        if (selection) {
            if (selection.kind === 'company') params.set('view', 'company');
            if (selection.kind === 'product' && selection.id) {
                params.set('view', 'products');
                params.set('item', selection.id);
            }
        }
        return params;
    }

    function showVisual() {
        if (!base || !visual) return;
        visualToken = crypto.randomUUID();
        const params = draftParams(visualToken, visualChoice);
        params.set('storefront-edit', '1');
        visualFrame.src = '../?' + params;
    }

    function switchMode(useVisual) {
        visual = useVisual;
        byId('storeVisualMode').setAttribute('aria-pressed', String(visual));
        byId('storeModuleMode').setAttribute('aria-pressed', String(!visual));
        byId('storeModuleArea').hidden = visual;
        byId('storeVisualArea').hidden = !visual;
        if (visual) showVisual();
        else renderPicker();
    }
    byId('storeVisualMode').addEventListener('click', () => switchMode(true));
    byId('storeModuleMode').addEventListener('click', () => switchMode(false));
    byId('storeVisualClose').addEventListener('click', () => visualDialog.close());
    byId('storeVisualForm').addEventListener('submit', event => {
        event.preventDefault();
        if (!visualChoice) return;
        visualChoice.pending.forEach(record => record());
        keepDraft();
        visualDialog.close();
        showVisual();
    });

    function showDraft() {
        if (!context) return;
        context.token = crypto.randomUUID();
        publish.disabled = true;
        frame.src = '../?' + draftParams(context.token, context.selection);
    }

    window.addEventListener('message', event => {
        if (event.origin !== location.origin) return;
        if (event.source === visualFrame.contentWindow && visualToken && event.data?.token === visualToken) {
            if (event.data.type === 'tsj-storefront-ready') {
                let data = base;
                try { if (edits.length && !conflict) data = applyStorefrontDraft(base, edits); }
                catch (error) { status.textContent = error.message; }
                visualFrame.contentWindow.postMessage({ type: 'tsj-storefront-draft', token: visualToken, data }, location.origin);
            }
            if (event.data.type === 'tsj-storefront-edit' && !conflict && !visualDialog.open) {
                const { kind, id } = event.data;
                if (!Object.hasOwn(modes, kind) || !Number.isSafeInteger(id)) return;
                const pending = [];
                visualChoice = { kind, id, pending };
                buildFields(byId('storeVisualFields'), kind, id, pending);
                if (pending.length) {
                    byId('storeVisualTitle').textContent = '编辑' + modes[kind];
                    visualDialog.showModal();
                }
            }
            return;
        }
        if (event.source !== frame.contentWindow || !context || event.data?.token !== context.token) return;
        if (event.data.type === 'tsj-storefront-ready') {
            frame.contentWindow.postMessage({ type: 'tsj-storefront-draft', token: context.token, data: context.draft }, location.origin);
        } else if (event.data.type === 'tsj-storefront-rendered') {
            publish.disabled = false;
        }
    });

    preview.addEventListener('click', () => {
        try {
            const draft = applyStorefrontDraft(base, edits);
            const [kind, id] = selectedKey();
            context = { draft, edits: structuredClone(edits), selection: visual ? visualChoice : { kind, id } };
            byId('storePreviewStatus').textContent = '';
            dialog.showModal();
            showDraft();
        } catch (error) { status.textContent = error.message; }
    });
    size.addEventListener('change', () => frame.classList.toggle('store-preview-mobile', size.checked));
    byId('storePreviewBack').addEventListener('click', () => dialog.close());
    dialog.addEventListener('cancel', event => { if (publishing) event.preventDefault(); });
    dialog.addEventListener('close', () => {
        context = null;
        frame.removeAttribute('src');
    });

    publish.addEventListener('click', async () => {
        if (!context || publishing) return;
        publishing = true;
        publish.disabled = true;
        byId('storePreviewBack').disabled = true;
        try {
            const receipt = await api('content?file=storefront', { method: 'PUT', json: { expectedSha: sha, edits: context.edits } });
            base = context.draft;
            sha = receipt.sha;
            edits = [];
            preview.disabled = true;
            save(storageKey, null);
            dialog.close();
            renderPicker();
            showVisual();
            status.textContent = '已提交发布。';
            onPublished(receipt);
        } catch (error) {
            byId('storePreviewStatus').textContent = error.message;
            publish.disabled = false;
        } finally {
            publishing = false;
            byId('storePreviewBack').disabled = false;
        }
    });

    return async function loadEditor() {
        if (loading) return;
        if (base) return;
        loading = true;
        status.textContent = '正在读取新版官网…';
        try {
            const current = await api('content?file=storefront');
            base = current.config;
            sha = current.sha;
            const prior = read(storageKey);
            if (prior?.edits?.length) {
                if (prior.sha === sha) edits = prior.edits;
                else conflict = true;
            }
            renderPicker();
            showVisual();
            preview.disabled = !edits.length || conflict;
            form.inert = conflict;
            status.textContent = conflict ? '官网已有更新，已保留原草稿。请下载草稿核对后再继续。'
                : edits.length ? '已恢复未发布草稿。' : '可编辑首页轮播、公司介绍和商品的基本资料。';
            byId('storeDraftRecovery').hidden = !conflict;
            if (conflict) {
                const backup = byId('storeDraftBackup');
                backup.href = URL.createObjectURL(new Blob([JSON.stringify(prior, null, 2)], { type: 'application/json' }));
                byId('storeDraftDiscard').onclick = () => {
                    if (!confirm('放弃旧草稿并编辑最新内容？')) return;
                    save(storageKey, null);
                    conflict = false;
                    form.inert = false;
                    byId('storeDraftRecovery').hidden = true;
                    status.textContent = '已载入最新的官网内容。';
                };
            }
        } catch (error) { status.textContent = error.message; }
        finally { loading = false; }
    };
}
