const siteOrigins = [
    'https://xiaocaolsj.github.io',
    'https://tsjtaoshuoju.com',
    'https://www.tsjtaoshuoju.com'
];
let sending = false;

if (parent !== window) {
    window.addEventListener('message', async event => {
        if (!siteOrigins.includes(event.origin) || event.source !== parent || event.data?.type !== 'tsj-enquiry-send' || sending) return;
        sending = true;
        let accepted = false;
        try {
            const lead = event.data.lead;
            if (new URL(lead.page).origin !== event.origin) throw new Error('Invalid enquiry page');
            const response = await fetch('/api/inquiries', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...lead, id: lead.id || crypto.randomUUID() })
            });
            accepted = response.ok && (await response.json()).accepted === true;
        } catch {
            // The website keeps the enquiry fields and shows its configured fallback contacts.
        }
        parent.postMessage({ type: 'tsj-enquiry-result', accepted }, event.origin);
    });
    parent.postMessage({ type: 'tsj-enquiry-ready' }, '*');
}
