import { editorialModules, editorialText } from './storefront-editorial.js?v=20261212.7';

export const storefrontLanguages = [
    ['en', 'English'], ['es', 'Español'], ['ar', 'العربية'], ['fr', 'Français'],
    ['de', 'Deutsch'], ['ru', 'Русский'], ['pt', 'Português'], ['zh', '中文'],
];

const supported = new Set(storefrontLanguages.map(([code]) => code));

function* textFields(config) {
    yield* editorialText(config);
    for (const [index, section] of config.home.entries()) {
        if (section.kind !== 'video' || !section.introduction) continue;
        const prefix = 'home-video.' + index + '.';
        yield [prefix + 'title', section.introduction, 'title'];
        for (const [line] of section.introduction.paragraphs.entries()) {
            yield [prefix + 'paragraphs.' + line, section.introduction.paragraphs, line];
        }
    }
    const company = config.company;
    yield ['company.name', company, 'name'];
    for (const key of ['text', 'mainProducts']) {
        for (const [index] of (company[key] || []).entries()) yield ['company.' + key + '.' + index, company[key], index];
    }
    for (const key of ['facts', 'markets', 'trade', 'terms']) {
        for (const [index, row] of (company[key] || []).entries()) {
            for (const field of key === 'markets' ? ['name'] : ['label', 'value']) {
                yield ['company.' + key + '.' + index + '.' + field, row, field];
            }
        }
    }
    for (const group of config.groups.flatMap(group => [group, ...group.children])) {
        yield ['category.' + group.id, group, 'name'];
    }
    for (const product of [...config.products, ...config.featured]) {
        const key = 'product.' + product.id;
        for (const field of ['title', 'unit', 'moq']) yield [key + '.' + field, product, field];
        for (const type of ['specifications', 'packaging']) {
            for (const [index, row] of (product[type] || []).entries()) {
                for (const field of ['label', 'value']) yield [key + '.' + type + '.' + index + '.' + field, row, field];
            }
        }
    }
}

export function storefrontSources(config) {
    const result = new Map();
    for (const [key, object, field] of textFields(config)) {
        if (!result.has(key) && typeof object[field] === 'string' && object[field].trim()) result.set(key, object[field]);
    }
    return result;
}

export function changedStorefrontText(before, after) {
    const previous = storefrontSources(before);
    return [...storefrontSources(after)].filter(([key, source]) => previous.get(key) !== source)
        .map(([key, source]) => ({ key, source }));
}

export function storefrontTextFor(config, kind, id) {
    const prefix = kind === 'product' ? 'product.' + id + '.' : kind === 'company' ? 'company.' :
        Object.hasOwn(editorialModules, kind) ? 'editorial.' + kind + '.' :
        kind === 'home-video' ? 'home-video.' + id + '.' : '';
    return [...storefrontSources(config)].filter(([key]) => kind === 'category' ? key === 'category.' + id : prefix && key.startsWith(prefix))
        .map(([key, source]) => ({ key, source }));
}

export function currentStorefrontLanguage(url, saved = '') {
    return [url.searchParams.get('lang'), saved].find(code => supported.has(code)) || 'en';
}

export function mergeStorefrontTranslations(config, changes) {
    if (!Array.isArray(changes) || changes.length > 20000) throw new Error('新版译文格式无效。');
    const source = storefrontSources(config);
    const translations = {};
    for (const [key, entry] of Object.entries(config.translations || {})) {
        if (source.has(key) && source.get(key) === entry.source) translations[key] = entry;
    }
    for (const change of changes) {
        const { key, language, source: original, text } = change || {};
        if (!source.has(key) || source.get(key) !== original || !supported.has(language) ||
            typeof text !== 'string' || !text.trim() || text.length > 10000) {
            throw new Error('译文与当前草稿不一致，请重新翻译。');
        }
        const entry = translations[key] || { source: original, languages: {} };
        translations[key] = { ...entry, languages: { ...entry.languages, [language]: text.trim() } };
    }
    if (Object.keys(translations).length || Object.hasOwn(config, 'translations')) return { ...config, translations };
    return config;
}

export function localizeStorefront(config, language) {
    if (!Object.keys(config.translations || {}).length) return config;
    const localized = structuredClone(config);
    for (const [key, object, field] of textFields(localized)) {
        const entry = config.translations[key];
        if (entry && entry.source === object[field] && entry.languages?.[language]) object[field] = entry.languages[language];
    }
    return localized;
}
