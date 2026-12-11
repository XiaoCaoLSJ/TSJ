export async function postDeliveryJson(url, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify(body),
            signal: controller.signal
        });
        const text = await response.text();
        let json = null;
        try { json = JSON.parse(text); } catch { /* Some providers return plain text. */ }
        return { ok: response.ok, status: response.status, json, text };
    } finally {
        clearTimeout(timer);
    }
}

export function requireAcceptance(response, provider) {
    const success = response.json?.success;
    if (!response.ok || (success !== true && success !== 'true')) {
        const message = response.json?.message || response.json?.error;
        throw new Error(typeof message === 'string' && message ? message : provider + ' 未确认接收');
    }
    return response;
}

function sourceUrl(lead) {
    try {
        const page = new URL(lead?.page);
        if (page.protocol === 'https:' || page.protocol === 'http:') return page.origin + page.pathname;
    } catch { /* fall back to the current document */ }
    if (typeof location === 'undefined') return '';
    return location.origin + location.pathname;
}

export async function sendFormSubmit(recipient, subject, lead) {
    const response = await postDeliveryJson('https://formsubmit.co/ajax/' + encodeURIComponent(recipient), {
        _subject: subject,
        _template: 'table',
        _captcha: 'false',
        /* Source page shown in the notification email; follows whichever domain
           the visitor is on instead of a hard-coded host. */
        _url: sourceUrl(lead),
        name: lead.name,
        ...(lead.email ? { email: lead.email } : {}),
        Phone: lead.phone,
        Country: lead.country,
        ...(lead.region ? { 'City / State': lead.region } : {}),
        ...(lead.interest ? { Interest: lead.interest } : {}),
        ...(lead.message ? { message: lead.message } : {}),
        Source: lead.source,
        Page: lead.page,
        'Submitted at': lead.submittedAt
    });
    return requireAcceptance(response, 'FormSubmit');
}

export async function deliverPersistedEnquiry({ recipient, proof, attempt, lead }) {
    let accepted = false;
    try {
        await sendFormSubmit(recipient, 'New cabinetry enquiry — ' + lead.name + ' (' + lead.country + ')', lead);
        accepted = true;
    } catch { /* Delivery failure remains visible on the saved inquiry. */ }
    const response = await fetch('/api/inquiries/notification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: lead.id, proof, attempt, accepted }),
        signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) throw new Error('暂时无法确认通知状态，请刷新询盘列表。');
    return accepted;
}
