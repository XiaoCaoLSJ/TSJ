import { applyStorefrontDraft, storefrontGroups } from '../js/storefront-draft.js?v=20261212.2';
import { catalogFields, editKinds, getFieldValue, makeCatalogField } from './storefront-fields.js?v=20261212.1';
import { parseProductImport, productImportTemplate } from './storefront-csv.js?v=20261212.1';
import { changedStorefrontText, mergeStorefrontTranslations, storefrontLanguages, storefrontTextFor } from '../js/storefront-i18n.js?v=20261212.2';
import { translateStorefrontText } from './translate.js?v=20261212.2';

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
    const language = byId('storeReviewLanguage');
    const translate = byId('storeTranslateChanges');
    const translationProgress = byId('storeTranslationProgress');
    const translateCurrent = byId('storeTranslateCurrent');
    for (const [key, label] of Object.entries(editKinds)) mode.add(new Option(label, key));
    for (const [key, label] of storefrontLanguages) language.add(new Option(label, key));
    let base;
    let sha;
    let edits = [];
    let translations = [];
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
        status.textContent = save(storageKey, edits.length || translations.length ? { sha, edits, translations } : null)
            ? (edits.length ? '草稿已保存' : '没有待发布的修改') : '浏览器无法保存草稿，请勿关闭此页面。';
    }

    function recordEdit(kind, id, field, original, value) {
        edits = edits.filter(edit => !(edit.kind === kind && edit.id === id && edit.field === field));
        if (value !== original) edits.push({ kind, id, field, value });
    }

    function renderFields() {
        const [kind, id] = selectedKey();
        buildFields(form, kind, id);
        translateCurrent.hidden = !base || conflict || !(kind === 'company' || (id && ['category', 'product'].includes(kind)));
    }

    function valueFor(kind, id, field, fallback) {
        return edits.find(edit => edit.kind === kind && edit.id === id && edit.field === field)?.value ?? fallback;
    }

    function groups() {
        return storefrontGroups(base.groups).map(group => [group.id, valueFor('category', group.id, 'name', group.name)]);
    }

    function productRecords() {
        const additions = edits.filter(edit => edit.kind === 'product-create')
            .map(edit => ({ ...JSON.parse(edit.value), id: edit.id, draftProduct: true }));
        return [...new Map([...additions, ...base.products, ...base.featured].map(product => [product.id, product])).values()];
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
                productRecords().find(product => product.id === id);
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
        if (entry.draftProduct && !pending) {
            const discard = node('button', '从草稿移除新品');
            discard.type = 'button';
            discard.className = 'btn btn-ghost btn-sm';
            discard.addEventListener('click', () => {
                edits = edits.filter(edit => !(['product', 'product-create'].includes(edit.kind) && edit.id === id));
                keepDraft();
                renderPicker();
            });
            container.append(discard);
        }
    }

    function renderPicker() {
        if (!base) return;
        const kind = mode.value;
        byId('storeNewProductArea').hidden = kind !== 'product' || conflict;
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
        const products = productRecords();
        let options;
        if (kind === 'banner') {
            options = (base.home.find(section => section.kind === 'slides')?.items || [])
                .map((_, index) => [index, '第 ' + (index + 1) + ' 张轮播图']);
        } else if (kind === 'product') {
            options = products.filter(product => !group || subgroupIds.has(Number(valueFor('product', product.id, 'group', product.group))))
                .map(product => [product.id, valueFor('product', product.id, 'title', product.title),
                    valueFor('product', product.id, 'published', String(product.published !== false)), product.draftProduct])
                .filter(([id, title]) => title.toLowerCase().includes(keyword) || String(id).includes(keyword))
                .map(([id, title, published, isNew]) => [id, isNew ? '新品草稿 · ' + title : published === 'false' ? '已下架 · ' + title : title]);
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
    const newDialog = byId('storeNewProductDialog');
    const newStatus = byId('storeNewProductStatus');
    let newFields = [];
    byId('storeNewProduct').addEventListener('click', () => {
        const required = ['title', 'group', 'price', 'moq', 'image'];
        newFields = required.map(key => {
            const definition = catalogFields('product').find(field => field.key === key);
            return [key, makeCatalogField(definition, '', {
                choices: key === 'group' ? [['', '选择分类'], ...groups()] : undefined,
                upload,
                onChange() {},
            })];
        });
        byId('storeNewProductFields').replaceChildren(...newFields.map(([, field]) => field.element));
        newStatus.textContent = '';
        newDialog.showModal();
    });
    byId('storeNewProductClose').addEventListener('click', () => newDialog.close());
    byId('storeNewProductForm').addEventListener('submit', event => {
        event.preventDefault();
        if (uploading) {
            newStatus.textContent = '等图片上传完成后再加入草稿。';
            return;
        }
        try {
            const occupied = new Set(productRecords().map(product => product.id));
            let id = Date.now() * 10;
            while (occupied.has(id)) id++;
            const values = Object.fromEntries(newFields.map(([key, field]) => [key, field.value()]));
            const edit = { kind: 'product-create', id, field: 'create', value: JSON.stringify(values) };
            applyStorefrontDraft(base, [...edits, edit]);
            edits.push(edit);
            keepDraft();
            search.value = '';
            categoryFilter.value = '';
            renderPicker();
            picker.value = String(id);
            renderFields();
            newDialog.close();
        } catch (error) {
            newStatus.textContent = error.message;
        }
    });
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
        const params = draftParams(context.token, context.selection);
        if (language.value) params.set('lang', language.value);
        else params.set('storefront-source', '1');
        frame.src = '../?' + params;
    }

    function applyTranslations(review) {
        const sources = new Map(review.tasks.map(task => [task.key, task.source]));
        review.translations = translations.filter(item => sources.get(item.key) === item.source);
        review.draft = mergeStorefrontTranslations(review.source, review.translations);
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
            publish.disabled = context.translating || (!context.edits.length && !context.translations.length);
        }
    });

    function startReview(onlyTranslate = false) {
        try {
            if (uploading) return;
            const source = edits.length ? applyStorefrontDraft(base, edits) : base;
            const [kind, id] = selectedKey();
            const tasks = onlyTranslate ? storefrontTextFor(source, kind, id) : changedStorefrontText(base, source);
            context = { source, tasks, edits: structuredClone(edits), selection: visual ? visualChoice : { kind, id } };
            applyTranslations(context);
            language.value = '';
            translate.disabled = !tasks.length;
            translationProgress.textContent = tasks.length
                ? '有 ' + tasks.length + ' 段文案可翻译。可先翻译再发布，也可保留原文。'
                : '本次没有改文案，可以直接发布。';
            byId('storePreviewStatus').textContent = '';
            dialog.showModal();
            showDraft();
        } catch (error) { status.textContent = error.message; }
    }
    preview.addEventListener('click', () => startReview());
    translateCurrent.addEventListener('click', () => startReview(true));
    language.addEventListener('change', showDraft);
    translate.addEventListener('click', async () => {
        const review = context;
        if (!review?.tasks.length || review.translating || publishing) return;
        review.translating = true;
        translate.disabled = true;
        publish.disabled = true;
        const published = review.source.translations || {};
        const failures = [];
        let processed = 0;
        translationProgress.textContent = '正在翻译 ' + storefrontLanguages.length + ' 种语言…';
        for (const [code, name] of storefrontLanguages) {
            if (context !== review) return;
            const pending = review.tasks.filter(item =>
                !translations.some(trans => trans.key === item.key && trans.source === item.source && trans.language === code) &&
                !(published[item.key]?.source === item.source && published[item.key].languages?.[code]));
            try {
                if (pending.length) {
                    const result = await translateStorefrontText(pending, code);
                    if (context !== review) return;
                    translations = translations.filter(item => !result.some(next => next.key === item.key && next.language === item.language));
                    translations.push(...result);
                    save(storageKey, { sha, edits, translations });
                }
            } catch {
                failures.push(name);
            }
            processed++;
            if (context !== review) return;
            translationProgress.textContent = '已处理 ' + processed + ' / ' + storefrontLanguages.length + ' 种语言。';
        }
        review.translating = false;
        translate.disabled = !failures.length;
        applyTranslations(review);
        translationProgress.textContent = failures.length
            ? '以下语言未完成，可重试：' + failures.join('、') + '。'
            : '译文已就绪，可切换语言核对后发布。';
        if (!language.value && review.translations.length) language.value = review.translations[0].language;
        showDraft();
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
            const receipt = await api('content?file=storefront', { method: 'PUT', json: {
                expectedSha: sha, edits: context.edits, translations: context.translations,
            } });
            base = context.draft;
            sha = receipt.sha;
            edits = [];
            translations = [];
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
            if (prior?.edits?.length || prior?.translations?.length) {
                if (prior.sha === sha) {
                    edits = prior.edits || [];
                    translations = prior.translations || [];
                }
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
                    renderPicker();
                    showVisual();
                    status.textContent = '已载入最新的官网内容。';
                };
            }
        } catch (error) { status.textContent = error.message; }
        finally { loading = false; }
    };
}
