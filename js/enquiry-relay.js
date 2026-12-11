import { sendFormSubmit } from './enquiry.js?v=20261211.1';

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
            const { recipient, subject, lead } = event.data;
            await sendFormSubmit(recipient, subject, lead);
            accepted = true;
        } catch {
            // The website keeps the enquiry fields and shows its configured fallback contacts.
        }
        parent.postMessage({ type: 'tsj-enquiry-result', accepted }, event.origin);
    });
    parent.postMessage({ type: 'tsj-enquiry-ready' }, '*');
}
