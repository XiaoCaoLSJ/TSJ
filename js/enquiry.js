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

export async function sendFormSubmit(recipient, subject, lead) {
    const response = await postDeliveryJson('https://formsubmit.co/ajax/' + encodeURIComponent(recipient), {
        _subject: subject,
        _template: 'table',
        _captcha: 'false',
        _url: 'https://xiaocaolsj.github.io/TSJ/',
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
