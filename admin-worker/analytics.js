const metrics = [
    { key: 'views', label: '官网浏览次数', detail: '打开或刷新官网', color: '#775632' },
    { key: 'quoteClicks', label: '点击报价次数', detail: '访客主动点击报价入口', color: '#245889' },
    { key: 'quoteSubmissions', label: '报价信息成功提交次数', detail: '报价表单提交成功', color: '#267152' },
    { key: 'whatsappClicks', label: 'WhatsApp 点击次数', detail: '访客点击 WhatsApp 联系入口', color: '#337456' }
];
const sources = { direct: '直接访问', search: '搜索引擎', social: '社交平台', paid: '付费推广',
    referral: '其他网站引荐', email: '邮件', other: '其他推广来源' };
const pages = { home: '首页', products: '商品列表', product: '商品详情', cases: '案例', company: '公司介绍', contact: '联系我们' };
const number = new Intl.NumberFormat('zh-CN');
const regionNames = new Intl.DisplayNames('zh-CN', { type: 'region' });
const dayMs = 86_400_000;
const chartLeft = 52;
const chartRight = 26;

function dayString(ms) {
    return new Date(ms).toISOString().slice(0, 10);
}

function shortDay(day) {
    return day.slice(5).replace('-', '/').replace(/\b0/g, '');
}

function regionName(code) {
    return code === 'XX' ? '未知地区' : regionNames.of(code);
}

function element(tag, content) {
    const node = document.createElement(tag);
    if (content !== undefined) node.textContent = content;
    return node;
}

function drawChart(canvas, rows, metric, selected) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height || !rows.length) return;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    const top = 16;
    const bottom = height - 24;
    const plotWidth = width - chartLeft - chartRight;
    const maxValue = Math.max(...rows.map(row => row[metric.key]));
    const step = Math.max(1, Math.ceil(maxValue / 3));
    const ticks = maxValue <= 3 ? Math.max(1, maxValue) : 3;
    const max = ticks * step;
    const x = i => chartLeft + (rows.length === 1 ? 0.5 : i / (rows.length - 1)) * plotWidth;
    const y = count => bottom - count / max * (bottom - top);

    ctx.font = '12px system-ui';
    ctx.fillStyle = '#6f655b';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let count = 0; count <= max; count += step) {
        const gridY = y(count);
        ctx.strokeStyle = '#e6e0d8';
        ctx.beginPath();
        ctx.moveTo(chartLeft, gridY);
        ctx.lineTo(width - chartRight, gridY);
        ctx.stroke();
        ctx.fillText(number.format(count), chartLeft - 8, gridY, chartLeft - 12);
    }

    const labels = Math.min(rows.length, width < 450 ? 3 : 6);
    ctx.textAlign = 'center';
    for (let i = 0; i < labels; i++) {
        const index = labels === 1 ? 0 : Math.round(i * (rows.length - 1) / (labels - 1));
        ctx.fillText(shortDay(rows[index].day), x(index), bottom + 14);
    }

    ctx.strokeStyle = metric.color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    rows.forEach((row, i) => {
        if (i === 0) ctx.moveTo(x(i), y(row[metric.key]));
        else ctx.lineTo(x(i), y(row[metric.key]));
    });
    ctx.stroke();

    const selectedX = x(selected);
    ctx.strokeStyle = '#918778';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(selectedX, top);
    ctx.lineTo(selectedX, bottom);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = metric.color;
    ctx.beginPath();
    ctx.arc(selectedX, y(rows[selected][metric.key]), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.stroke();
}

export function bindAnalytics(api) {
    const get = id => document.getElementById(id);
    const filters = get('analyticsFilters');
    const period = get('analyticsPeriod');
    const start = get('analyticsStart');
    const end = get('analyticsEnd');
    const region = get('analyticsRegion');
    const breakdown = get('analyticsBreakdown');
    const status = get('analyticsStatus');
    const results = get('analyticsResults');
    const date = get('analyticsDay');
    const columns = get('analyticsCharts');
    let daily = [];
    let requestId = 0;
    let productNames;

    const totals = metrics.map(metric => {
        const card = element('div');
        const value = element('dd');
        const detail = element('p', metric.detail);
        card.style.setProperty('--analytics-metric', metric.color);
        card.append(element('dt', metric.label), value, detail);
        get('analyticsTotals').append(card);
        return value;
    });

    const charts = metrics.map(metric => {
        const block = element('div');
        const header = element('div');
        const value = element('strong');
        const canvas = element('canvas');
        block.className = 'analytics-chart';
        canvas.setAttribute('aria-hidden', 'true');
        header.append(element('h3', metric.label), value);
        block.append(header, canvas);
        columns.append(block);
        canvas.addEventListener('click', event => {
            if (daily.length <= 1) return;
            const ratio = (event.offsetX - chartLeft) / (canvas.clientWidth - chartLeft - chartRight);
            date.value = Math.round(Math.max(0, Math.min(1, ratio)) * (daily.length - 1));
            updateDay();
        });
        return { canvas, value, metric };
    });

    function updateDay() {
        const index = Number(date.value);
        if (!daily[index]) return;
        charts.forEach(({ canvas, value, metric }) => {
            value.textContent = number.format(daily[index][metric.key]) + ' 次';
            drawChart(canvas, daily, metric, index);
        });
    }

    const layout = new ResizeObserver(updateDay);
    layout.observe(columns);

    function showStatus(message, error = false) {
        status.textContent = message;
        status.hidden = !message;
        status.classList.toggle('is-error', error);
    }

    function prepareDates() {
        const now = Date.now() + 8 * 3_600_000;
        const today = dayString(now);
        start.max = today;
        end.max = today;
        if (period.value === 'custom' && start.value && end.value) return;
        const days = period.value === 'custom' ? 7 : Number(period.value);
        start.value = dayString(now - (days - 1) * dayMs);
        end.value = today;
    }

    function renderRegions(data, selected) {
        const names = data.available.map(code => ({ code, name: regionName(code) }));
        names.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
        region.replaceChildren(new Option('全部地区', ''), ...names.map(({ code, name }) => new Option(name, code)));
        region.value = selected;
        const rows = data.regions.map(row => {
            const tr = element('tr');
            const heading = element('th');
            heading.scope = 'row';
            const button = element('button', regionName(row.region));
            button.type = 'button';
            button.setAttribute('aria-pressed', String(row.region === selected));
            button.addEventListener('click', () => {
                region.value = row.region === selected ? '' : row.region;
                region.focus({ preventScroll: true });
                load();
            });
            heading.append(button);
            tr.append(heading, ...metrics.map(metric => element('td', number.format(row[metric.key]))));
            return tr;
        });
        get('analyticsRegions').replaceChildren(...rows);
        get('analyticsTable').hidden = !rows.length;
        get('analyticsNoRegions').hidden = Boolean(rows.length);
    }

    async function renderBreakdown(data, dimension, current) {
        const rows = get('analyticsBreakdownRows');
        const table = get('analyticsBreakdownTable');
        const note = get('analyticsBreakdownNote');
        rows.replaceChildren();
        table.hidden = true;
        get('analyticsBreakdownColumn').textContent = breakdown.selectedOptions[0].text;
        const since = data.breakdownStartedOn;
        const coverage = since && start.value <= since ? '明细和 WhatsApp 点击从 ' + since + ' 开始记录。' : '';
        if (!data.breakdown.length) {
            note.textContent = [coverage, '这段时间没有相应记录。'].filter(Boolean).join(' ');
            return;
        }
        note.textContent = [coverage, data.breakdown.length === 50 ? '显示前 50 项。' : ''].filter(Boolean).join(' ');
        let names;
        if (dimension === 'product') {
            productNames ??= api('content?file=storefront').then(({ config }) =>
                new Map([...config.featured, ...config.products].map(product => [String(product.id), product.title])))
                .catch(() => { productNames = null; return new Map(); });
            names = await productNames;
            if (current !== requestId) return;
        }
        for (const item of data.breakdown) {
            const label = dimension === 'source' ? sources[item.bucket] : dimension === 'page' ? pages[item.bucket] : names.get(item.bucket);
            const row = element('tr');
            const title = element('th', label || ('商品编号 ' + item.bucket));
            title.scope = 'row';
            row.append(title, ...metrics.map(metric => element('td', number.format(item[metric.key]))));
            rows.append(row);
        }
        table.hidden = false;
    }

    async function load() {
        const current = ++requestId;
        prepareDates();
        results.hidden = true;
        if (!filters.reportValidity()) return;
        if (end.value < start.value || Date.parse(end.value) - Date.parse(start.value) >= 366 * dayMs) {
            showStatus('请选择有效的开始和结束日期，最多查看 366 天。', true);
            return;
        }
        const selected = region.value;
        const dimension = breakdown.value;
        const query = new URLSearchParams({ start: start.value, end: end.value, region: selected, breakdown: dimension });
        showStatus('正在读取统计…');
        try {
            const [data, inquiries] = await Promise.all([
                api('analytics?' + query),
                api('inquiries?' + new URLSearchParams({ start: start.value, end: end.value, summary: '1' })).catch(() => null),
            ]);
            if (current !== requestId) return;
            daily = data.daily;
            if (end.value < data.startedOn) {
                showStatus('统计从 ' + data.startedOn + ' 开始。请选择该日期之后的时间。');
                return;
            }
            metrics.forEach((metric, i) => { totals[i].textContent = number.format(data.totals[metric.key]); });
            const percentage = value => typeof value === 'number'
                ? new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 }).format(value) : '—';
            get('analyticsUnique').textContent = end.value < data.uniqueStartedOn ? '—' : number.format(data.uniqueVisitors);
            get('analyticsConversion').textContent = percentage(data.quoteConversion);
            get('analyticsWon').textContent = inquiries ? number.format(inquiries.won) : '—';
            get('analyticsClosureRate').textContent = percentage(inquiries?.closureRate);
            get('analyticsConversionNote').textContent = '独立访客按浏览器估算，自 ' + data.uniqueStartedOn +
                ' 开始统计。成交指标使用全站询盘。';
            date.replaceChildren(...daily.map((row, i) => new Option(row.day, String(i))));
            date.value = String(daily.length - 1);
            renderRegions(data, selected);
            get('analyticsTrends').hidden = !daily.length;
            results.hidden = false;
            updateDay();
            showStatus(start.value < data.startedOn ? '统计从 ' + data.startedOn + ' 开始。' : '');
            await renderBreakdown(data, dimension, current);
        } catch (error) {
            if (current === requestId) showStatus(error.status === 401 ? '登录已过期，请重新登录。' : '暂时无法读取统计，请点击「刷新数据」重试。', true);
        }
    }

    period.addEventListener('change', () => {
        get('analyticsDates').hidden = period.value !== 'custom';
        if (period.value !== 'custom') load();
        else start.focus();
    });
    filters.addEventListener('submit', event => { event.preventDefault(); load(); });
    region.addEventListener('change', load);
    breakdown.addEventListener('change', load);
    date.addEventListener('change', updateDay);
    get('analyticsRefresh').addEventListener('click', load);
    return load;
}
