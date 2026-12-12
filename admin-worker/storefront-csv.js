import { createStorefrontProduct } from '../js/storefront-draft.js?v=20261212.4';

const productColumns = new Map([
    ['新商品名称', 'title'], ['参考价格', 'price'], ['最小起订量', 'moq'],
    ['商品分类编号', 'group'], ['展示状态', 'published'], ['排序值', 'priority'],
]);
const idColumn = '商品编号';
const descriptionColumn = '当前商品名称（参考）';
const newProductColumns = new Map([
    ['商品名称', 'title'], ['商品分类编号', 'group'], ['参考价格', 'price'],
    ['最小起订量', 'moq'], ['商品封面', 'image'],
]);

function csvCell(value) {
    const text = String(value);
    const safe = /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
}

export function productImportTemplate(products) {
    const titles = [idColumn, descriptionColumn, ...productColumns.keys()];
    return '\uFEFF' + [titles, ...products.map(product => [product.id, product.title, ...Array(productColumns.size).fill('')])]
        .map(row => row.map(csvCell).join(',')).join('\r\n');
}

export function newProductImportTemplate() {
    return '\uFEFF' + [...newProductColumns.keys()].map(csvCell).join(',') + '\r\n';
}

function parseRows(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    let afterQuote = false;
    const endCell = () => {
        row.push(cell);
        cell = '';
        afterQuote = false;
    };
    const endRow = () => {
        endCell();
        if (row.some(value => value.trim())) rows.push(row);
        row = [];
    };
    for (let index = 0; index < text.length; index++) {
        const char = text[index];
        if (quoted) {
            if (char !== '"') cell += char;
            else if (text[index + 1] === '"') {
                cell += '"';
                index++;
            } else {
                quoted = false;
                afterQuote = true;
            }
        } else if (char === ',') {
            endCell();
        } else if (char === '\n' || char === '\r') {
            if (char === '\r' && text[index + 1] === '\n') index++;
            endRow();
        } else if (!cell && !afterQuote && char === '"') {
            quoted = true;
        } else if (afterQuote || char === '"') {
            throw new Error('CSV 引号格式错误。请使用后台下载的模板。');
        } else {
            cell += char;
        }
    }
    if (quoted) throw new Error('CSV 中有未闭合的引号。');
    endRow();
    return rows;
}

export function parseProductImport(text, products) {
    if (text.length > 180000) throw new Error('CSV 文件超过 180 KB，请分批导入。');
    const [header, ...rows] = parseRows(text.replace(/^\uFEFF/, ''));
    const titles = header?.map(value => value.trim()) || [];
    if (!titles.length || new Set(titles).size !== titles.length || !titles.includes(idColumn) ||
        titles.some(title => ![idColumn, descriptionColumn].includes(title) && !productColumns.has(title))) {
        throw new Error('CSV 表头无效，请使用后台下载的模板。');
    }
    const known = new Set(products.map(product => product.id));
    const seen = new Set();
    const edits = [];
    let changed = 0;
    for (const [index, row] of rows.entries()) {
        const line = index + 2;
        const rawId = row[titles.indexOf(idColumn)]?.trim() || '';
        const id = Number(rawId);
        if (row.length !== titles.length || !/^\d+$/.test(rawId) || !known.has(id) || seen.has(id)) {
            throw new Error('第 ' + line + ' 条记录的商品编号不存在、重复，或列数不符。');
        }
        seen.add(id);
        const before = edits.length;
        for (const [column, raw] of row.entries()) {
            const field = productColumns.get(titles[column]);
            let value = raw.trim();
            if (!field || !value) continue;
            if (field === 'published') {
                value = ({ 上架: 'true', 下架: 'false' })[value] || value.toLowerCase();
                if (value !== 'true' && value !== 'false') throw new Error('第 ' + line + ' 条的展示状态应填「上架」或「下架」。');
            }
            edits.push({ kind: 'product', id, field, value });
        }
        if (edits.length > before) changed++;
    }
    if (!edits.length) throw new Error('没有读到要修改的字段。空白单元格会跳过。');
    return { edits, changed };
}

export function parseNewProductImport(text, groupIds, nextId) {
    if (text.length > 180000) throw new Error('CSV 文件超过 180 KB，请分批导入。');
    const [header, ...rows] = parseRows(text.replace(/^\uFEFF/, ''));
    const titles = header?.map(value => value.trim()) || [];
    if (titles.length !== newProductColumns.size || new Set(titles).size !== titles.length ||
        titles.some(title => !newProductColumns.has(title))) {
        throw new Error('CSV 表头无效，请使用「批量导入新品」模板。');
    }
    if (!rows.length || rows.length > 200) throw new Error('每份 CSV 请填写 1 至 200 款新品。');
    const edits = rows.map((row, index) => {
        const line = index + 2;
        if (row.length !== titles.length || row.some(value => !value.trim())) {
            throw new Error('第 ' + line + ' 条记录需要填写全部五列。');
        }
        const values = Object.fromEntries(titles.map((title, column) => [newProductColumns.get(title), row[column].trim()]));
        if (!/^\d+$/.test(values.group) || !groupIds.has(Number(values.group))) {
            throw new Error('第 ' + line + ' 条记录的商品分类编号无效。');
        }
        const id = nextId();
        const value = JSON.stringify(values);
        try { createStorefrontProduct(id, value, groupIds); }
        catch (error) { throw new Error('第 ' + line + ' 条记录。' + error.message); }
        return { kind: 'product-create', id, field: 'create', value };
    });
    return { edits, changed: edits.length };
}
