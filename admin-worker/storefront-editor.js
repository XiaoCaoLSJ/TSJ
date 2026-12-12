import { applyStorefrontDraft, storefrontGroups } from '../js/storefront-draft.js?v=20261212.1';
import { catalogFields, editKinds, getFieldValue, makeCatalogField } from './storefront-fields.js?v=20261212.1';
import { parseProductImport, productImportTemplate } from './storefront-csv.js?v=20261212.1';

const storageKey = 'tsj-storefront-draft-v1';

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
    const categoryFilter = byId('storeEditCategory');
    const form = byId('storeEditFields');
    const status = byId('storeEditMessage');
    const dialog = byId('storePreviewDialog');
    const frame = byId('storePreviewFrame');
    const publish = byId('storePublish');
    const preview = byId('storePreview');
    const size = byId('storePreviewMobile');
    const visualFrame = byId('storeVisualFrame');
    const visualDialog = byId('storeVisualDialog');
    for (const [key, label] of Object.entries(editKinds)) mode.add(new Option(label, key));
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
    let uploading = 0;

    function selectedKey() {
        return [mode.value, Number(picker.value)];
    }

    function keepDraft() {
        preview.disabled = !edits.length || conflict || uploading > 0;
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

    function valueFor(kind, id, field, fallback) {
        return edits.find(edit => edit.kind === kind && edit.id === id && edit.field === field)?.value ?? fallback;
    }

    function groups() {
        return storefrontGroups(base.groups).map(group => [group.id, valueFor('category', group.id, 'name', group.name)]);
    }

    async function upload(file) {
        uploading++;
        preview.disabled = true;
        try { return await api('image', { method: 'POST', body: file }); }
        finally {
            uploading--;
            preview.disabled = !edits.length || conflict || uploading > 0;
        }
    }

    function buildFields(container, kind, id, pending) {
        if (!base) return;
        const entry = kind === 'company' ? base.company : kind === 'banner'
            ? base.home.find(section => section.kind === 'slides')?.items[id] : kind === 'category'
                ? storefrontGroups(base.groups).find(group => group.id === id) :
                [...base.products, ...base.featured].find(product => product.id === id);
        container.replaceChildren();
        if (!entry) return;
        const groupOptions = groups();
        const shelves = base.home.filter(section => section.kind === 'shelf');
        const currentShelf = shelves.find(section => section.products.includes(id));
        const options = {
            group: groupOptions.map(([groupId, title]) => [groupId, title + '（' + groupId + '）']),
            published: [['true', '上架'], ['false', '下架']],
            shelf: [[0, '不在首页推荐'], ...shelves.map(section => [
                section.group, groupOptions.find(([groupId]) => groupId === section.group)?.[1] || String(section.group)
            ])],
        };
        for (const definition of catalogFields(kind)) {
            const field = definition.key;
            const original = getFieldValue(entry, field, currentShelf?.group);
            const initial = valueFor(kind, id, field, original);
            const control = makeCatalogField(definition, initial, {
                choices: options[field],
                upload,
                onChange(value) {
                    if (!pending) {
                        recordEdit(kind, id, field, original, value);
                        keepDraft();
                    }
                }
            });
            if (pending) pending.push(() => recordEdit(kind, id, field, original, control.value()));
            container.append(control.element);
        }
    }

    function renderPicker() {
        if (!base) return;
        const kind = mode.value;
        byId('storeProductImport').hidden = kind !== 'product' || conflict;
        const previous = picker.value;
        const groupOptions = groups();
        search.closest('label').hidden = kind !== 'product';
        categoryFilter.closest('label').hidden = kind !== 'product';
        picker.closest('label').hidden = kind === 'company';
        const previousGroup = categoryFilter.value;
        categoryFilter.replaceChildren(new Option('全部分类', ''),
            ...groupOptions.map(([id, title]) => new Option(title, id)));
        categoryFilter.value = previousGroup;
        const group = Number(categoryFilter.value);
        const subgroupIds = new Set([group, ...(base.groups.find(entry => entry.id === group)?.children || []).map(entry => entry.id)]);
        const keyword = search.value.trim().toLowerCase();
        const products = [...new Map([...base.featured, ...base.products].map(product => [product.id, product])).values()];
        let options;
        if (kind === 'banner') {
            options = (base.home.find(section => section.kind === 'slides')?.items || [])
                .map((_, index) => [index, '第 ' + (index + 1) + ' 张轮播图']);
        } else if (kind === 'product') {
            options = products.filter(product => !group || subgroupIds.has(Number(valueFor('product', product.id, 'group', product.group))))
                .map(product => [product.id, valueFor('product', product.id, 'title', product.title),
                    valueFor('product', product.id, 'published', String(product.published !== false))])
                .filter(([id, title]) => title.toLowerCase().includes(keyword) || String(id).includes(keyword))
                .map(([id, title, published]) => [id, published === 'false' ? '已下架 · ' + title : title]);
        } else {
            options = kind === 'category' ? groupOptions : [[0, '公司介绍']];
        }
        picker.replaceChildren(...options.map(([value, title]) => new Option(title, value)));
        if (options.some(([value]) => String(value) === previous)) picker.value = previous;
        renderFields();
        if (!options.length) form.append(node('p', '没有符合条件的商品。'));
    }

    mode.addEventListener('change', renderPicker);
    search.addEventListener('input', renderPicker);
    categoryFilter.addEventListener('change', renderPicker);
    picker.addEventListener('change', renderFields);
    byId('storeDownloadProducts').addEventListener('click', () => {
        if (!base) return;
        const url = URL.createObjectURL(new Blob([productImportTemplate(base.products)], { type: 'text/csv;charset=utf-8' }));
        const file = node('a');
        file.href = url;
        file.download = 'TSJ-商品批量更新.csv';
        file.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    byId('storeImportProducts').addEventListener('change', async event => {
        const input = event.currentTarget;
        const file = input.files[0];
        if (!base || !file || conflict) return;
        const feedback = byId('storeImportStatus');
        try {
            if (file.size > 180000) throw new Error('CSV 文件超过 180 KB，请分批导入。');
            const result = parseProductImport(await file.text(), base.products);
            const merged = new Map(edits.map(edit => [edit.kind + '/' + edit.id + '/' + edit.field, edit]));
            for (const edit of result.edits) merged.set('product/' + edit.id + '/' + edit.field, edit);
            const next = [...merged.values()];
            applyStorefrontDraft(base, next);
            edits = next;
            keepDraft();
            search.value = '';
            categoryFilter.value = '';
            renderPicker();
            picker.value = String(result.edits[0].id);
            renderFields();
            feedback.textContent = '已将 ' + result.changed + ' 款商品的修改加入草稿，请预览并确认。';
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            input.value = '';
        }
    });
    function draftParams(token, selection) {
        const params = new URLSearchParams({ preview: '1', 'storefront-preview': '1', 'draft-token': token });
        if (selection) {
            if (selection.kind === 'company') params.set('view', 'company');
            if (selection.kind === 'category') {
                params.set('view', 'products');
                if (selection.id) params.set('group', selection.id);
            }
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
        if (!visualChoice || uploading) return;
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
                if (!Object.hasOwn(editKinds, kind) || !Number.isSafeInteger(id)) return;
                const pending = [];
                visualChoice = { kind, id, pending };
                buildFields(byId('storeVisualFields'), kind, id, pending);
                if (pending.length) {
                    byId('storeVisualTitle').textContent = '编辑' + editKinds[kind];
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
            if (uploading) return;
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
            preview.disabled = !edits.length || conflict || uploading > 0;
            form.inert = conflict;
            status.textContent = conflict ? '官网已有更新，已保留原草稿。请下载草稿核对后再继续。'
                : edits.length ? '已恢复未发布草稿。' : '可按页面或模块编辑。修改会先保存为草稿。';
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
