export async function translateBatch(texts, target, source = 'auto') {
    const params = new URLSearchParams({ client: 'dict-chrome-ex', sl: source, tl: target });
    for (const text of texts) params.append('q', text);
    const response = await fetch('https://clients5.google.com/translate_a/t?' + params, {
        signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('翻译服务暂不可用（' + response.status + '）。');
    const data = await response.json();
    if (!Array.isArray(data) || data.length !== texts.length) throw new Error('翻译服务返回格式异常。');
    const translations = data.map(value => Array.isArray(value) ? value[0] : value);
    if (translations.some(value => typeof value !== 'string' || !value.trim())) throw new Error('有文案尚未生成译文。');
    return translations;
}

export async function translateStorefrontText(tasks, target) {
    const segments = tasks.flatMap((task, index) => {
        const characters = Array.from(task.source);
        const pieces = [];
        for (let offset = 0; offset < characters.length; offset += 450) {
            pieces.push({ text: characters.slice(offset, offset + 450).join(''), index });
        }
        return pieces;
    });
    const translations = tasks.map(() => []);
    for (let offset = 0; offset < segments.length;) {
        const chunk = [];
        let size = 0;
        while (offset < segments.length && chunk.length < 18) {
            const item = segments[offset];
            const cost = encodeURIComponent(item.text).length + 3;
            if (chunk.length && size + cost > 5500) break;
            size += cost;
            chunk.push(item);
            offset++;
        }
        const result = await translateBatch(chunk.map(item => item.text), target);
        result.forEach((text, index) => translations[chunk[index].index].push(text));
    }
    return tasks.map((task, index) => ({ ...task, language: target, text: translations[index].join(' ') }));
}
