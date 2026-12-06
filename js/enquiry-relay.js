import { sendFormSubmit } from './enquiry.js?v=20261206';

const siteOrigin = 'https://xiaocaolsj.github.io';
let sending = false;

if (parent !== window) {
    window.addEventListener('message', async event => {
        if (event.origin !== siteOrigin || event.source !== parent || event.data?.type !== 'tsj-enquiry-send' || sending) return;
        sending = true;
        let accepted = false;
        try {
            const { recipient, subject, lead } = event.data;
            await sendFormSubmit(recipient, subject, lead);
            accepted = true;
        } catch {
            // The website keeps the enquiry fields and shows its configured fallback contacts.
        }
        parent.postMessage({ type: 'tsj-enquiry-result', accepted }, siteOrigin);
    });
    parent.postMessage({ type: 'tsj-enquiry-ready' }, siteOrigin);
}
