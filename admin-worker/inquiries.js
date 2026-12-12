import { deliverPersistedEnquiry } from '../js/enquiry.js?v=20261212.9';

const statuses = { new: '新询盘', contacted: '已联系', quoted: '已报价', won: '已成交', closed: '已关闭' };
const notifications = { pending: '等待发送', accepted: '邮件服务已接收', failed: '发送失败' };
const date = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' });

function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
}

function field(label, input) {
    const node = element('label');
    node.append(element('span', label), input);
    return node;
}

function link(text, href, blank = false) {
    const node = element('a', text);
    node.href = href;
    if (blank) {
        node.target = '_blank';
        node.rel = 'noopener noreferrer';
    }
    return node;
}

function downloadReminder(row) {
    const start = new Date(row.followup_at);
    const stamp = value => value.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const booking = [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TSJ//Inquiry reminder//ZH', 'BEGIN:VEVENT',
        'UID:' + row.id + '@tsjtaoshuoju.com', 'DTSTAMP:' + stamp(new Date()), 'DTSTART:' + stamp(start),
        'DTEND:' + stamp(new Date(start.getTime() + 15 * 60000)), 'SUMMARY:TSJ 询盘跟进',
        'URL:https://tsj-site-admin.xiaocaolsj-tsj.workers.dev/admin/',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT5M', 'DESCRIPTION:TSJ 询盘跟进',
        'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([booking], { type: 'text/calendar;charset=utf-8' }));
    const file = link('', url);
    file.download = 'tsj-follow-up.ics';
    file.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function editInquiry(row, api, refresh, dialog) {
    const facts = element('dl', '', 'inquiry-facts');
    let phone = row.phone;
    if (/^\+/.test(row.phone)) phone = link(row.phone + ' · WhatsApp', 'https://wa.me/' + row.phone.replace(/\D/g, ''), true);
    for (const [label, value] of [
        ['电话 / WhatsApp', phone], ['邮箱', row.email && link(row.email, 'mailto:' + row.email)],
        ['城市或州', row.region], ['感兴趣的产品', row.interest],
        ['通知邮件', row.notification_suppressed ? '通知已关闭' : notifications[row.notification]], ['表单', row.source === 'popup' ? '询价弹窗' : '页面表单'],
        ['来源页面', link('打开来源页面', row.page, true)], ['项目说明', row.message],
        ['最近跟进账号', row.updated_by],
    ]) {
        const definition = element('dd');
        definition.append(value || '—');
        facts.append(element('dt', label), definition);
    }
    const form = element('form', '', 'inquiry-edit');
    const status = element('select');
    for (const [value, label] of Object.entries(statuses)) status.add(new Option(label, value));
    status.value = row.status;
    const note = element('textarea');
    note.rows = 3;
    note.maxLength = 3000;
    note.value = row.note;
    const followup = element('input');
    followup.type = 'datetime-local';
    if (row.followup_at) followup.value = new Date(Date.parse(row.followup_at) + 8 * 3600000).toISOString().slice(0, 16);
    const updateReminder = () => { followup.disabled = ['won', 'closed'].includes(status.value); };
    status.addEventListener('change', updateReminder);
    updateReminder();
    const save = element('button', '保存跟进', 'btn btn-primary btn-sm');
    const feedback = element('p', '', 'analytics-status');
    feedback.setAttribute('role', 'status');
    form.append(field('跟进状态', status), field('跟进备注', note), field('下次跟进（北京时间，可留空）', followup), save, feedback);
    const waiting = row.notification_started_at ? Date.parse(row.notification_started_at.replace(' ', 'T') + 'Z') : Date.parse(row.created_at);
    if (!row.notification_suppressed && (row.notification === 'failed' || row.notification === 'pending' && Date.now() - waiting > 120000)) {
        const retry = element('button', '重发通知邮件', 'btn btn-ghost btn-sm');
        retry.type = 'button';
        retry.addEventListener('click', async () => {
            retry.disabled = true;
            feedback.textContent = '正在提交重发请求…';
            try {
                const { mail } = await api('inquiries/notify', { method: 'POST', json: { id: row.id } });
                const accepted = await deliverPersistedEnquiry(mail);
                await refresh(accepted ? '邮件服务已接收。' : '重发失败，可以稍后再试。');
            } catch (error) {
                feedback.textContent = error.message;
                retry.disabled = false;
            }
        });
        facts.append(element('dt', '邮件未送达'), element('dd'));
        facts.lastElementChild.append(retry);
    }
    form.addEventListener('submit', async event => {
        event.preventDefault();
        save.disabled = true;
        feedback.textContent = '正在保存…';
        try {
            const followupAt = followup.value && !followup.disabled ? new Date(followup.value + '+08:00').toISOString() : '';
            await api('inquiries', { method: 'PATCH', json: { id: row.id, revision: row.revision, status: status.value, note: note.value, followupAt } });
            if (dialog.contains(form)) dialog.close();
            await refresh('跟进已保存。');
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            save.disabled = false;
        }
    });
    if (row.followup_at && !['won', 'closed'].includes(row.status)) {
        const calendar = element('button', '加入日历提醒', 'btn btn-ghost btn-sm');
        calendar.type = 'button';
        calendar.addEventListener('click', () => downloadReminder(row));
        form.append(calendar);
    }
    const history = element('details', '', 'inquiry-history');
    const records = element('ul');
    history.append(element('summary', '跟进记录'), records);
    history.addEventListener('toggle', async () => {
        if (!history.open || records.dataset.loaded) return;
        records.dataset.loaded = 'true';
        records.replaceChildren(element('li', '正在读取…'));
        try {
            const changes = await api('inquiries/history?id=' + encodeURIComponent(row.id));
            records.replaceChildren(...changes.map(change => element('li', [date.format(new Date(change.changed_at)), change.actor,
                statuses[change.status], change.note, change.followup_at && '下次跟进 ' + date.format(new Date(change.followup_at))].filter(Boolean).join(' · '))));
            if (!changes.length) records.append(element('li', '暂无跟进记录。'));
        } catch (error) {
            records.replaceChildren(element('li', error.message));
            delete records.dataset.loaded;
        }
    });
    const content = element('div', '', 'inquiry-dialog-content');
    content.append(facts, form, history);
    return content;
}

export function bindInquiries(api) {
    const root = document.getElementById('inquiriesPanel');
    const form = document.getElementById('inquiryFilters');
    const filter = document.getElementById('inquiryStatus');
    const reminder = document.getElementById('inquiryReminder');
    const search = document.getElementById('inquirySearch');
    const results = document.getElementById('inquiryResults');
    const dateStart = document.getElementById('inquiryStart');
    const dateEnd = document.getElementById('inquiryEnd');
    const exportLink = document.getElementById('inquiryExport');
    function filters() {
        const params = new URLSearchParams({ status: filter.value, reminder: reminder.value, q: search.value.trim() });
        if (dateStart.value) params.set('start', dateStart.value);
        if (dateEnd.value) params.set('end', dateEnd.value);
        return params;
    }
    function validRange() {
        const start = dateStart.value;
        const end = dateEnd.value;
        return !start && !end || Boolean(start && end && start <= end && Date.parse(end) - Date.parse(start) < 366 * 86400000);
    }
    exportLink.addEventListener('click', event => {
        if (!validRange()) {
            event.preventDefault();
            document.getElementById('inquiryMessage').textContent = '请选择有效的日期范围。';
            return;
        }
        exportLink.href = '/api/inquiries/export?' + filters();
    });
    const message = document.getElementById('inquiryMessage');
    const next = document.getElementById('inquiryNext');
    const previous = document.getElementById('inquiryPrevious');
    const dialog = document.getElementById('inquiryDialog');
    const dialogBody = document.getElementById('inquiryDialogBody');
    const dialogTitle = document.getElementById('inquiryDialogTitle');
    function listRow(row) {
        const button = element('button', '', 'inquiry-item');
        button.type = 'button';
        button.setAttribute('aria-haspopup', 'dialog');
        const customer = element('span', '', 'inquiry-customer');
        customer.append(element('strong', row.name), element('small', row.country));
        if (row.duplicate) customer.append(element('small', '联系方式重复', 'inquiry-duplicate'));
        const status = element('span', statuses[row.status] || row.status, 'inquiry-badge');
        status.dataset.status = row.status;
        const handling = element('span', '', 'inquiry-handling');
        handling.append(status);
        if (row.followup_at && Date.parse(row.followup_at) <= Date.now()) {
            handling.append(element('small', '待跟进'));
        }
        button.append(customer, element('span', row.phone || '—', 'inquiry-phone'), handling,
            element('time', date.format(new Date(row.created_at))), element('span', '›', 'inquiry-arrow'));
        button.lastElementChild.setAttribute('aria-hidden', 'true');
        button.addEventListener('click', () => {
            dialogTitle.textContent = row.name;
            dialogBody.replaceChildren(editInquiry(row, api, refresh, dialog));
            dialog.showModal();
        });
        return button;
    }
    dialog.addEventListener('close', () => dialogBody.replaceChildren());
    let page = 1;
    let request = 0;
    for (const [value, label] of Object.entries(statuses)) filter.add(new Option(label, value));
    async function refresh(confirmation = '') {
        const current = ++request;
        previous.disabled = true;
        next.disabled = true;
        results.setAttribute('aria-busy', 'true');
        if (!validRange()) {
            message.textContent = '请选择有效的日期范围。';
            results.removeAttribute('aria-busy');
            return;
        }
        message.textContent = '正在读取询盘…';
        try {
            const params = filters();
            params.set('page', String(page));
            const data = await api('inquiries?' + params);
            if (current !== request) return;
            results.replaceChildren(...data.rows.map(listRow));
            message.textContent = [confirmation, '新询盘 ' + data.pending + ' 条', '到期待跟进 ' + data.due + ' 条', data.rows.length ? '第 ' + page + ' 页' : '没有符合条件的询盘'].filter(Boolean).join(' · ');
            previous.disabled = page === 1;
            next.disabled = !data.next;
        } catch (error) {
            if (current === request) message.textContent = error.message;
        } finally {
            if (current === request) results.removeAttribute('aria-busy');
        }
    }
    const applyFilters = () => { page = 1; refresh(); };
    form.addEventListener('submit', event => { event.preventDefault(); applyFilters(); });
    filter.addEventListener('change', applyFilters);
    reminder.addEventListener('change', applyFilters);
    root.querySelector('#inquiryRefresh').addEventListener('click', () => refresh());
    previous.addEventListener('click', () => { page--; refresh(); });
    next.addEventListener('click', () => { page++; refresh(); });
    return (due = false) => {
        if (due) { filter.value = ''; reminder.value = 'due'; search.value = ''; dateStart.value = dateEnd.value = ''; page = 1; }
        return refresh();
    };
}
