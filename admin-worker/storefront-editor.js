import { homeBlockEntry, homeBlockKinds, homeBlockLabel, orderedHome } from '../js/storefront-home.js?v=20261212.9';
import { editorialModules } from '../js/storefront-editorial.js?v=20261212.7';
import { applyStorefrontDraft, groupsWithDraft, storefrontGroups } from '../js/storefront-draft.js?v=20261212.9';
import { catalogFields, editKinds, getFieldValue, makeCatalogField } from './storefront-fields.js?v=20261212.9';
import { newProductImportTemplate, parseNewProductImport, parseProductImport, productImportTemplate } from './storefront-csv.js?v=20261212.4';
import { changedStorefrontText, mergeStorefrontTranslations, storefrontLanguages, storefrontSources, storefrontTextFor } from '../js/storefront-i18n.js?v=20261212.9';
import { translateStorefrontText } from './translate.js?v=20261212.2';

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

function newIds(occupied) {
    let id = Date.now() * 10;
    return () => {
        while (occupied.has(id)) id++;
        return id++;
    };
}

export function bindStorefrontEditor(api, onPublished, account) {
    const storageKey = account === 'TSJ_DSG_2' ? 'tsj-storefront-draft-v1:' + account : 'tsj-storefront-draft-v1';
    const byId = id => document.getElementById(id);
    const mode = byId('storeEditMode');
    const layoutPanel = byId('storeHomeLayout');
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
    const manual = byId('storeManualTranslation');
    const manualDialog = byId('storeTranslationDialog');
    let manualFields = [];
    let manualLanguage;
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
        preview.disabled = !(edits.length || translations.length) || conflict || uploading > 0;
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
        translateCurrent.hidden = !base || conflict || !(kind === 'company' || kind === 'home-video' && homeWithAdditions()[id]?.introduction || Object.hasOwn(editorialModules, kind) || (id && ['category', 'product'].includes(kind)));
    }

    function valueFor(kind, id, field, fallback) {
        return edits.find(edit => edit.kind === kind && edit.id === id && edit.field === field)?.value ?? fallback;
    }

    function groupTree() {
        return groupsWithDraft(base.groups, edits);
    }

    function groupOptions(tree = groupTree()) {
        return storefrontGroups(tree).map(group => [group.id, valueFor('category', group.id, 'name', group.name)]);
    }

    function productRecords() {
        const additions = edits.filter(edit => edit.kind === 'product-create')
            .map(edit => ({ ...JSON.parse(edit.value), id: edit.id, draftProduct: true }));
        return [...new Map([...additions, ...base.products, ...base.featured].map(product => [product.id, product])).values()];
    }

    async function upload(file, kind) {
        uploading++;
        preview.disabled = true;
        try { return await api(kind, { method: 'POST', body: file }); }
        finally {
            uploading--;
            preview.disabled = !(edits.length || translations.length) || conflict || uploading > 0;
        }
    }

    function homeWithAdditions() {
        const additions = edits.filter(edit => ['home-create', 'category-create'].includes(edit.kind));
        return additions.some(edit => edit.kind === 'home-create') ? applyStorefrontDraft(base, additions).home : base.home;
    }

    function layoutOrder(home = homeWithAdditions()) {
        const original = orderedHome(home).filter(({ id }) => id !== 0).map(({ id, section }) => ({ id, hidden: Boolean(section.hidden) }));
        const saved = valueFor('home-layout', 0, 'order', '');
        if (!saved) return original;
        const order = JSON.parse(saved);
        return [...order, ...original.filter(row => !order.some(entry => entry.id === row.id))];
    }

    function recordLayout(order, home) {
        const original = orderedHome(home).filter(({ id }) => id !== 0).map(({ id, section }) => ({ id, hidden: Boolean(section.hidden) }));
        const value = JSON.stringify(order);
        // A newly appended block may extend a previously arranged layout.
        recordEdit('home-layout', 0, 'order', JSON.stringify(original), value);
        keepDraft();
    }

    function renderHomeLayout() {
        const home = homeWithAdditions();
        const order = layoutOrder(home);
        const list = byId('storeHomeOrder');
        let dragging;
        const move = (from, to) => {
            const next = [...order];
            next.splice(to, 0, ...next.splice(from, 1));
            recordLayout(next, home);
            renderHomeLayout();
            list.children[to]?.querySelector('button:not(:disabled)')?.focus();
        };
        list.replaceChildren(...order.map((item, index) => {
            const row = node('li');
            row.draggable = !conflict;
            const group = groupOptions().find(([id]) => id === home[item.id].group)?.[1];
            row.append(node('strong', homeBlockLabel(home[item.id], item.id, group)));
            const hidden = node('input');
            hidden.type = 'checkbox';
            hidden.checked = item.hidden;
            hidden.disabled = conflict;
            const label = node('label', '隐藏');
            label.prepend(hidden);
            hidden.addEventListener('change', () => {
                item.hidden = hidden.checked;
                recordLayout(order, home);
            });
            row.append(label);
            for (const [offset, title] of [[-1, '上移'], [1, '下移']]) {
                const button = node('button', title);
                button.type = 'button';
                button.className = 'btn btn-ghost btn-sm';
                button.disabled = conflict || !order[index + offset];
                button.addEventListener('click', () => move(index, index + offset));
                row.append(button);
            }
            row.addEventListener('dragstart', event => {
                dragging = index;
                event.dataTransfer.setData('text/plain', String(index));
            });
            row.addEventListener('dragover', event => { if (dragging !== undefined) event.preventDefault(); });
            row.addEventListener('drop', event => {
                event.preventDefault();
                if (dragging !== undefined && dragging !== index) move(dragging, index);
            });
            row.addEventListener('dragend', () => { dragging = undefined; });
            return row;
        }));
    }

    const addBlockDialog = byId('storeHomeAddDialog');
    const addBlockKind = byId('storeHomeAddKind');
    let addBlockFields;
    function renderAddBlockFields() {
        const kind = addBlockKind.value;
        const definitions = [{ key: 'title', title: '区块名称', max: 80 }];
        if (kind === 'shelf') definitions.push({ key: 'group', title: '推荐商品分类' });
        else definitions.push({ key: 'image', title: kind === 'video' ? '视频封面' : '宣传图片', max: 2048, upload: 'image' });
        if (kind === 'art') definitions.push({ key: 'width', title: '图片宽度（像素）', max: 5 }, { key: 'height', title: '图片高度（像素）', max: 5 });
        const used = new Set(homeWithAdditions().filter(section => section.kind === 'shelf').map(section => section.group));
        addBlockFields = definitions.map(definition => [definition.key, makeCatalogField(definition, '', {
            choices: definition.key === 'group' ? [['', '选择分类'], ...groupOptions().filter(([id]) => !used.has(id))] : undefined,
            upload, onChange() {},
        })]);
        byId('storeHomeAddFields').replaceChildren(...addBlockFields.map(([, field]) => field.element));
    }
    byId('storeHomeAdd').addEventListener('click', () => {
        if (conflict || !base) return;
        byId('storeHomeAddError').textContent = '';
        renderAddBlockFields();
        addBlockDialog.showModal();
    });
    addBlockKind.addEventListener('change', renderAddBlockFields);
    byId('storeHomeAddClose').addEventListener('click', () => addBlockDialog.close());
    byId('storeHomeAddForm').addEventListener('submit', event => {
        event.preventDefault();
        if (uploading || conflict) return;
        const block = Object.fromEntries(addBlockFields.map(([key, control]) => [key, control.value()]));
        const additions = edits.filter(edit => ['home-create', 'category-create'].includes(edit.kind));
        const order = layoutOrder();
        const id = homeWithAdditions().length;
        const edit = { kind: 'home-create', id, field: 'create', value: JSON.stringify({ ...block, kind: addBlockKind.value }) };
        try {
            const home = applyStorefrontDraft(base, [...additions, edit]).home;
            edits.push(edit);
            recordLayout([...order, { id, hidden: false }], home);
            renderHomeLayout();
            addBlockDialog.close();
        } catch (error) { byId('storeHomeAddError').textContent = error.message; }
    });

    function buildFields(container, kind, id, pending) {
        if (!base) return;
        const home = Object.hasOwn(homeBlockKinds, kind);
        const entry = kind === 'case-banner' ? base.cases.find(section => section.kind === 'slides')?.items[id] :
            home ? homeBlockEntry({ ...base, home: homeWithAdditions() }, id, kind === 'case-art' ? 'cases' : 'home') : Object.hasOwn(editorialModules, kind) ? base.editorial?.[kind] : kind === 'company' ? base.company : kind === 'banner'
            ? base.home.find(section => section.kind === 'slides')?.items[id] : kind === 'category'
                ? storefrontGroups(groupTree()).find(group => group.id === id) :
                productRecords().find(product => product.id === id);
        container.replaceChildren();
        if (!entry) return;
        const groups = groupOptions();
        const shelves = base.home.filter(section => section.kind === 'shelf');
        const currentShelf = shelves.find(section => section.products.includes(id));
        const options = {
            group: groups.map(([groupId, title]) => [groupId, title + '（' + groupId + '）']),
            published: [['true', '上架'], ['false', '下架']],
            shelf: [[0, '不在首页推荐'], ...shelves.map(section => [
                section.group, groups.find(([groupId]) => groupId === section.group)?.[1] || String(section.group)
            ])],
        };
        if (kind === 'home-art' || kind === 'case-art') {
            options.action = [['', '不跳转'], ['products', '商品列表'], ['company', '公司介绍'], ['cases', '案例展示'],
                ['contact', '联系与询价'], ...groups.map(([groupId, title]) => ['group:' + groupId, title])];
        }
        if (kind === 'home-shelf') options.products = productRecords().map(product => [
            product.id, valueFor('product', product.id, 'title', product.title) + '（' + product.id + '）',
        ]);
        for (const definition of catalogFields(kind, entry)) {
            const field = definition.key;
            const original = getFieldValue(entry, field, currentShelf?.group, definition);
            const initial = valueFor(kind, id, field, original);
            const control = makeCatalogField(definition, initial, {
                choices: options[field] || (field.startsWith('regionTarget.') ? options.action : undefined),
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
        layoutPanel.hidden = kind !== 'home-layout';
        if (kind === 'home-layout') renderHomeLayout();
        byId('storeNewProductArea').hidden = kind !== 'product' || conflict;
        byId('storeProductImport').hidden = kind !== 'product' || conflict;
        byId('storeNewProductImport').hidden = kind !== 'product' || conflict;
        byId('storeNewCategory').hidden = kind !== 'category' || conflict;
        const previous = picker.value;
        const tree = groupTree();
        const groups = groupOptions(tree);
        byId('storeImportGroupIds').value = groups.map(([id, title]) => title + ' · ' + id).join('\n');
        search.closest('label').hidden = kind !== 'product';
        categoryFilter.closest('label').hidden = kind !== 'product';
        picker.closest('label').hidden = kind === 'company' || kind === 'home-layout' || Object.hasOwn(editorialModules, kind);
        const previousGroup = categoryFilter.value;
        categoryFilter.replaceChildren(new Option('全部分类', ''),
            ...groups.map(([id, title]) => new Option(title, id)));
        categoryFilter.value = previousGroup;
        const group = Number(categoryFilter.value);
        const subgroupIds = new Set([group, ...(tree.find(entry => entry.id === group)?.children || []).map(entry => entry.id)]);
        const keyword = search.value.trim().toLowerCase();
        const products = productRecords();
        let options;
        if (kind === 'banner' || kind === 'case-banner') {
            options = (base[kind === 'banner' ? 'home' : 'cases'].find(section => section.kind === 'slides')?.items || [])
                .map((_, index) => [index, '第 ' + (index + 1) + ' 张轮播图']);
        } else if (Object.hasOwn(homeBlockKinds, kind)) {
            const sections = kind === 'case-art' ? base.cases : homeWithAdditions();
            options = sections.flatMap((section, index) => kind === (kind === 'case-art' ? 'case-' : 'home-') + section.kind ? [[index,
                index + '. ' + homeBlockLabel(section, index, groups.find(([id]) => id === section.group)?.[1])]] : []);
        } else if (kind === 'product') {
            options = products.filter(product => !group || subgroupIds.has(Number(valueFor('product', product.id, 'group', product.group))))
                .map(product => [product.id, valueFor('product', product.id, 'title', product.title),
                    valueFor('product', product.id, 'published', String(product.published !== false)), product.draftProduct])
                .filter(([id, title]) => title.toLowerCase().includes(keyword) || String(id).includes(keyword))
                .map(([id, title, published, isNew]) => [id, isNew ? '新品草稿 · ' + title : published === 'false' ? '已下架 · ' + title : title]);
        } else {
            options = kind === 'category' ? groups : [[0, editKinds[kind]]];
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
                choices: key === 'group' ? [['', '选择分类'], ...groupOptions()] : undefined,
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
            const id = newIds(occupied)();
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
    const categoryDialog = byId('storeNewCategoryDialog');
    const categoryName = byId('storeNewCategoryName');
    const categoryParent = byId('storeNewCategoryParent');
    const categoryStatus = byId('storeNewCategoryStatus');
    byId('storeNewCategory').addEventListener('click', () => {
        categoryName.value = '';
        categoryParent.replaceChildren(new Option('设为一级分类', 0), ...groupTree().map(group =>
            new Option(valueFor('category', group.id, 'name', group.name), group.id)));
        categoryStatus.textContent = '';
        categoryDialog.showModal();
    });
    byId('storeNewCategoryClose').addEventListener('click', () => categoryDialog.close());
    byId('storeNewCategoryForm').addEventListener('submit', event => {
        event.preventDefault();
        try {
            const id = newIds(new Set(groupOptions().map(([groupId]) => groupId)))();
            const value = JSON.stringify({ name: categoryName.value, parent: Number(categoryParent.value) });
            const edit = { kind: 'category-create', id, field: 'create', value };
            groupsWithDraft(base.groups, [...edits, edit]);
            edits.push(edit);
            keepDraft();
            renderPicker();
            picker.value = String(id);
            renderFields();
            categoryDialog.close();
        } catch (error) {
            categoryStatus.textContent = error.message;
        }
    });

    function downloadCsv(data, name) {
        const url = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }));
        const file = node('a');
        file.href = url;
        file.download = name;
        file.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    byId('storeDownloadProducts').addEventListener('click', () => {
        if (base) downloadCsv(productImportTemplate(base.products), 'TSJ-商品批量更新.csv');
    });
    byId('storeDownloadNewProducts').addEventListener('click', () => {
        if (base) downloadCsv(newProductImportTemplate(), 'TSJ-批量导入新品.csv');
    });
    function bindCsvImport(inputId, statusId, parse, message) {
        const input = byId(inputId);
        const feedback = byId(statusId);
        const key = edit => [edit.kind, edit.id, edit.field].join('/');
        input.addEventListener('change', async () => {
            const file = input.files[0];
            if (!base || !file || conflict) return;
            input.disabled = true;
            try {
                if (file.size > 180000) throw new Error('CSV 文件超过 180 KB，请分批导入。');
                const result = parse(await file.text());
                const next = [...new Map([...edits, ...result.edits].map(edit => [key(edit), edit])).values()];
                applyStorefrontDraft(base, next);
                edits = next;
                keepDraft();
                search.value = '';
                categoryFilter.value = '';
                renderPicker();
                picker.value = String(result.edits[0].id);
                renderFields();
                feedback.textContent = message(result.changed);
            } catch (error) {
                feedback.textContent = error.message;
            } finally {
                input.value = '';
                input.disabled = false;
            }
        });
    }
    bindCsvImport('storeImportProducts', 'storeImportStatus', text => parseProductImport(text, base.products),
        count => '已将 ' + count + ' 款商品的修改加入草稿，请预览并确认。');
    bindCsvImport('storeImportNewProducts', 'storeNewImportStatus', text => parseNewProductImport(text,
        new Set(groupOptions().map(([id]) => id)), newIds(new Set(productRecords().map(product => product.id)))),
        count => '已将 ' + count + ' 款新品加入草稿，请预览并确认。');
    function draftParams(token, selection) {
        const params = new URLSearchParams({ preview: '1', 'storefront-preview': '1', 'draft-token': token });
        if (selection) {
            const view = editorialModules[selection.kind]?.view || selection.view;
            if (view) params.set('view', view);
            if (selection.kind.startsWith('case-')) params.set('view', 'cases');
            if (Object.hasOwn(homeBlockKinds, selection.kind)) params.set('home-block', selection.id);
            if (['craft', 'pricing', 'contactSection', 'footer', 'popup'].includes(selection.kind)) params.set('focus', selection.kind);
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
    byId('storeVisualPopup').addEventListener('click', () => {
        if (!base) return;
        visualChoice = { kind: 'popup', id: 0 };
        showVisual();
    });
    byId('storeVisualTranslate').addEventListener('click', () => {
        if (!visualChoice || uploading || !byId('storeVisualForm').reportValidity()) return;
        const selection = visualChoice;
        selection.pending.forEach(record => record());
        keepDraft();
        visualDialog.close();
        startReview(true, selection);
    });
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
        manual.disabled = !language.value || !context.tasks.length || Boolean(context.translating);
        const params = draftParams(context.token, context.selection);
        if (language.value) params.set('lang', language.value);
        else params.set('storefront-source', '1');
        frame.src = '../?' + params;
    }

    function applyTranslations(review) {
        const sources = storefrontSources(review.source);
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
                const { kind, id, view } = event.data;
                if (!Object.hasOwn(editKinds, kind) || !Number.isSafeInteger(id)) return;
                const pending = [];
                visualChoice = { kind, id, view, pending };
                buildFields(byId('storeVisualFields'), kind, id, pending);
                if (pending.length) {
                    byId('storeVisualTitle').textContent = '编辑' + editKinds[kind];
                    byId('storeVisualTranslate').hidden = ['banner', 'case-banner', 'case-art', 'home-art', 'home-shelf'].includes(kind) ||
                        (kind === 'home-video' && !homeWithAdditions()[id]?.introduction);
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

    function startReview(onlyTranslate = false, selected) {
        try {
            if (uploading || conflict) return;
            const source = edits.length ? applyStorefrontDraft(base, edits) : base;
            const [kind, id] = selected ? [selected.kind, selected.id] : selectedKey();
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
    manual.addEventListener('click', () => {
        if (!context || !language.value || context.translating) return;
        manualLanguage = language.value;
        byId('storeTranslationTitle').textContent = '手动修改译文 · ' + language.selectedOptions[0].text;
        manualFields = context.tasks.map(task => {
            const label = node('label');
            label.append(node('span', task.source));
            const input = node('textarea');
            input.maxLength = 10000;
            input.rows = 3;
            const entry = context.draft.translations?.[task.key];
            input.value = entry?.source === task.source ? entry.languages?.[manualLanguage] || '' : '';
            input.placeholder = '填写译文';
            label.append(input);
            return { task, label, input, prior: input.value };
        });
        byId('storeTranslationFields').replaceChildren(...manualFields.map(entry => entry.label));
        manualDialog.showModal();
    });
    byId('storeTranslationClose').addEventListener('click', () => manualDialog.close());
    byId('storeTranslationForm').addEventListener('submit', event => {
        event.preventDefault();
        if (!context) return;
        for (const { task, input, prior } of manualFields) {
            const text = input.value.trim();
            if (!text || text === prior) continue;
            translations = translations.filter(entry => entry.key !== task.key || entry.language !== manualLanguage);
            translations.push({ ...task, language: manualLanguage, text });
        }
        keepDraft();
        applyTranslations(context);
        manualDialog.close();
        showDraft();
    });
    translate.addEventListener('click', async () => {
        const review = context;
        if (!review?.tasks.length || review.translating || publishing) return;
        review.translating = true;
        translate.disabled = true;
        manual.disabled = true;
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
            const current = await api('content?file=storefront&editorial=1');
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
            preview.disabled = !(edits.length || translations.length) || conflict || uploading > 0;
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
