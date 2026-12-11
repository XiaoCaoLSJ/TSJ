const metrics = [
    { key: 'views', label: '官网浏览次数', detail: '打开或刷新官网', color: '#775632' },
    { key: 'quoteClicks', label: '点击报价次数', detail: '访客主动点击报价入口', color: '#245889' },
    { key: 'quoteSubmissions', label: '报价信息成功提交次数', detail: '报价表单提交成功', color: '#267152' }
];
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
    const status = get('analyticsStatus');
    const results = get('analyticsResults');
    const date = get('analyticsDay');
    const columns = get('analyticsCharts');
    let daily = [];
    let requestId = 0;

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
        const query = new URLSearchParams({ start: start.value, end: end.value, region: selected });
        showStatus('正在读取统计…');
        try {
            const data = await api('analytics?' + query);
            if (current !== requestId) return;
            daily = data.daily;
            if (end.value < data.startedOn) {
                showStatus('统计从 ' + data.startedOn + ' 开始。请选择该日期之后的时间。');
                return;
            }
            metrics.forEach((metric, i) => { totals[i].textContent = number.format(data.totals[metric.key]); });
            date.replaceChildren(...daily.map((row, i) => new Option(row.day, String(i))));
            date.value = String(daily.length - 1);
            renderRegions(data, selected);
            get('analyticsTrends').hidden = !daily.length;
            results.hidden = false;
            updateDay();
            showStatus(start.value < data.startedOn ? '统计从 ' + data.startedOn + ' 开始。' : '');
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
    date.addEventListener('change', updateDay);
    get('analyticsRefresh').addEventListener('click', load);
    return load;
}
