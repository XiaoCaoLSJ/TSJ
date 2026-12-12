import { mergeEditorialSite } from './storefront-editorial.js?v=20261212.7';
/**
 * TSJ — front-end renderer + interactions
 * All content comes from data/site.json (managed in /admin).
 */
import { postDeliveryJson, requireAcceptance, sendFormSubmit } from './enquiry.js?v=20261211.1';
import { countryChoices, createCountryPicker } from './country-picker.js?v=20261206.3';

(function () {
    'use strict';

    var CONFIG_URL = 'data/site.json';
    var I18N_BASE = 'data/i18n/';
    var LANG_KEY = 'tsj_lang';
    /* The site is served from both the legacy github.io sub-path and the custom
       domain, so origin checks have to accept every public origin. */
    var PUBLIC_ORIGINS = [
        'https://xiaocaolsj.github.io',
        'https://tsjtaoshuoju.com',
        'https://www.tsjtaoshuoju.com'
    ];
    var PUBLIC_ORIGIN = PUBLIC_ORIGINS[0];
    /* Origins allowed to use the Worker-hosted enquiry relay (deployed with the
       same allow-list, so all public origins can use it). */
    var RELAY_ORIGINS = PUBLIC_ORIGINS.slice();
    var MAIL_RELAY_ORIGIN = 'https://tsj-site-admin.xiaocaolsj-tsj.workers.dev';
    var storefrontDraft = null;
    var SITE = null;          // merged (master + current language overlay)
    var MASTER = null;        // master config as stored in data/site.json
    var OVERLAY = null;       // current language overlay
    var LANG = 'en';
    var SOURCE_LANG = 'en';
    var LEAD_BUSY = false;
    var retryableEnquiries = new Map();
    var leadReturnFocus = null;
    var leadPreviousOverflow = '';

    /* ---- Admin visual-editor preview bridge ---- */
    var PREVIEW_MODE = /([?&])preview=1(?:&|$)/.test(location.search);
    var DRAFT_PREVIEW = PREVIEW_MODE && new URLSearchParams(location.search).get('draft') === '1';
    var REVIEW_ID = new URLSearchParams(location.search).get('review');
    function isPublicOrigin(origin) {
        return PUBLIC_ORIGINS.indexOf(origin || '') !== -1;
    }

    function canUseRelay() {
        return RELAY_ORIGINS.indexOf(location.origin) !== -1;
    }

    var TRACK_VISITS = !PREVIEW_MODE && window.top === window && isPublicOrigin(location.origin) &&
        /^\/(?:TSJ\/)?(?:index\.html)?$/i.test(location.pathname);
    var FALLBACK = {
        meta: { title: 'TSJ — Factory-Direct Custom Cabinetry' },
        brand: { mark: 'T', name: 'TSJ', tagline: 'Custom cabinetry, factory direct' },
        contact: { email: 'weijiecao204@gmail.com', phone: '178 1467 4328', whatsapp: '8615736769615' },
        leadSettings: { recipientEmail: 'weijiecao204@gmail.com', provider: 'formsubmit' },
        contactSection: {},
        footer: {},
        popup: { enabled: false }
    };

    /* ---------------- helpers ---------------- */
    function esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function $(sel, root) { return (root || document).querySelector(sel); }
    function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function setText(sel, value) {
        var node = $(sel);
        if (node && value != null) node.textContent = value;
    }
    /* ---------------- i18n ---------------- */
    function ui(key, fallback) {
        var v = SITE && SITE.ui ? SITE.ui[key] : '';
        return (typeof v === 'string' && v) ? v : fallback;
    }

    function langList() {
        var langs = (MASTER && MASTER.i18n && MASTER.i18n.languages) || [];
        return langs.length ? langs : [{ code: 'en', label: 'English' }];
    }

    function langInfo(code) {
        var hit = null;
        langList().forEach(function (l) { if (l.code === code) hit = l; });
        return hit;
    }

    function defaultLang() {
        var configured = (MASTER.i18n && MASTER.i18n.default) || 'en';
        return langInfo(configured) ? configured : SOURCE_LANG;
    }

    function resolveLang() {
        var q = new URLSearchParams(location.search).get('lang');
        var saved = '';
        try { saved = localStorage.getItem(LANG_KEY) || ''; } catch (e) { /* ignore */ }
        if (langInfo(q)) return q;
        if (langInfo(saved)) return saved;
        return defaultLang();
    }

    var SHARED_FIELDS = /^(i18n|icon|image|email|phone|whatsapp|code|mark|provider|frequency|retail|tsj|save|dir|recipientEmail|updatedAt|webhook|web3formsKey)$|(?:href|url|link|id|key)$/i;

    function mergeTranslations(base, overlay) {
        if (Array.isArray(base)) {
            return base.map(function (item, index) { return mergeTranslations(item, overlay && overlay[index]); });
        }
        if (base && typeof base === 'object' && overlay && typeof overlay === 'object') {
            var result = {};
            Object.keys(base).forEach(function (key) {
                result[key] = SHARED_FIELDS.test(key) ? base[key] : mergeTranslations(base[key], overlay[key]);
            });
            return result;
        }
        return typeof base === 'string' && typeof overlay === 'string' && overlay.trim() ? overlay : base;
    }

    function applyAlternates() {
        $$('link[data-i18n-hreflang]').forEach(function (l) { l.remove(); });
        if (!/^https?:$/.test(location.protocol)) return;
        langList().forEach(function (l) {
            var link = document.createElement('link');
            link.rel = 'alternate';
            link.hreflang = l.code;
            link.setAttribute('data-i18n-hreflang', '1');
            link.href = location.origin + location.pathname +
                (l.code === defaultLang() ? '' : '?lang=' + encodeURIComponent(l.code));
            document.head.appendChild(link);
        });
    }

    function applyLangAttributes() {
        var info = langInfo(LANG);
        applyAlternates();
        var dir = (info && info.dir) || (/^(ar|fa|he|ur)$/.test(LANG) ? 'rtl' : 'ltr');
        document.documentElement.lang = LANG;
        document.documentElement.dir = dir;
    }

    function loadOverlay(code) {
        if (!code || code === SOURCE_LANG) return Promise.resolve({});
        return fetch(I18N_BASE + code + '.json?v=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(6000) })
            .then(function (res) { return res.ok ? res.json() : {}; })
            .catch(function () { return {}; });
    }

    function applyI18n() {
        $$('[data-i18n]').forEach(function (el) {
            var key = el.getAttribute('data-i18n');
            var val = get(SITE, key.split('.'), '');
            if (typeof val === 'string' && val) el.textContent = val;
        });
        $$('[data-i18n-ph]').forEach(function (el) {
            var key = el.getAttribute('data-i18n-ph');
            var val = get(SITE, key.split('.'), '');
            if (typeof val === 'string' && val) el.setAttribute('placeholder', val);
        });
    }

    function get(obj, path, fallback) {
        var cur = obj;
        for (var i = 0; i < path.length; i++) {
            if (cur == null) return fallback;
            cur = cur[path[i]];
        }
        return cur == null ? fallback : cur;
    }
    function digits(str) { return String(str || '').replace(/\D/g, ''); }

    function whatsappNumber() {
        return digits(get(SITE, ['contact', 'whatsapp'], FALLBACK.contact.whatsapp));
    }
    function whatsappLabel() {
        return '+' + whatsappNumber().replace(/^86(\d{3})(\d{4})(\d{4})$/, '86 $1 $2 $3');
    }
    function waLink(text) {
        return 'https://wa.me/' + whatsappNumber() + (text ? '?text=' + encodeURIComponent(text) : '');
    }
    function mailLink(subject) {
        var email = get(SITE, ['contact', 'email'], '');
        return 'mailto:' + email + (subject ? '?subject=' + encodeURIComponent(subject) : '');
    }

    function toast(message, type) {
        var wrap = $('#toastWrap');
        if (!wrap) return;
        var el = document.createElement('div');
        el.className = 'toast' + (type ? ' toast--' + type : '');
        el.textContent = message;
        wrap.appendChild(el);
        setTimeout(function () {
            el.style.opacity = '0';
            el.style.transition = 'opacity .3s ease';
            setTimeout(function () { el.remove(); }, 320);
        }, 3600);
    }

    function sectionHead(target, data, light) {
        var node = $(target);
        if (!node || !data) return;
        node.innerHTML =
            (data.eyebrow ? '<span class="section-eyebrow">' + esc(data.eyebrow) + '</span>' : '') +
            '<h2 class="section-title">' + esc(data.title || '') +
            (data.titleAccent ? ' <em>' + esc(data.titleAccent) + '</em>' : '') + '</h2>' +
            (data.desc ? '<p class="section-desc">' + esc(data.desc) + '</p>' : '');
        if (light) node.classList.add('section-head--light');
    }

    function revealize(root) {
        if (!('IntersectionObserver' in window)) return;
        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });

        $$('.reveal', root || document).forEach(function (el) { observer.observe(el); });
    }

    /* ---------------- render ---------------- */
    function renderMeta() {
        if (get(SITE, ['meta', 'title'])) document.title = SITE.meta.title;
        var desc = get(SITE, ['meta', 'description']);
        if (desc) {
            var meta = $('meta[name="description"]');
            if (meta) meta.setAttribute('content', desc);
        }
    }

    function renderBrand() {
        var brand = SITE.brand || {};
        setText('#footerMark', brand.mark || 'T');
        setText('#footerName', brand.name || 'TSJ');
        setText('#storeBrandLabel', (brand.name || 'TSJ') + ' Official Store');
        setText('#footerTagline', brand.tagline || '');
    }

    /* keep the dialling link working even when the number is displayed without a country code */
    function dialUrl(phone) {
        var raw = String(phone || '').replace(/[^\d+]/g, '');
        if (!raw) return 'tel:';
        if (raw.charAt(0) !== '+') raw = '+' + (raw.indexOf('86') === 0 ? raw : '86' + raw);
        return 'tel:' + raw;
    }

    function renderContact() {
        var c = SITE.contact || {};
        var phoneHref = dialUrl(c.phone);

        var headerPhone = $('#headerPhone');
        if (headerPhone) {
            headerPhone.href = phoneHref;
            var span = $('span', headerPhone);
            if (span) span.textContent = c.phone || '';
        }
        var mobileCall = $('#mobileCall');
        if (mobileCall) mobileCall.href = phoneHref;

        var wa = waLink('Hello TSJ, I would like a quote for custom cabinetry.');
        ['#mobileWhatsapp', '#navMobileWhatsapp', '#leadSuccessWhatsapp'].forEach(function (sel) {
            var node = $(sel);
            if (node) node.href = wa;
        });
        var navEmail = $('#navMobileEmail');
        if (navEmail) navEmail.href = mailLink('Custom cabinetry enquiry');
        if (c.social) {
            $$('[data-social]').forEach(function (entry) {
                var url = c.social[entry.dataset.social];
                if (typeof url !== 'string') return;
                var visible = /^https:\/\//i.test(url);
                entry.parentElement.hidden = !visible;
                if (visible) entry.href = url;
            });
        }

        var footerContact = $('#footerContact');
        if (footerContact) {
            footerContact.innerHTML =
                '<li><i class="fa-regular fa-envelope"></i><a href="' + esc(mailLink()) + '">' + esc(c.email || '') + '</a></li>' +
                '<li><i class="fa-brands fa-whatsapp"></i><a href="' + esc(wa) + '" target="_blank" rel="noopener">' + esc(whatsappLabel()) + '</a></li>' +
                (c.address ? '<li><i class="fa-solid fa-location-dot"></i><span>' + esc(c.address) + '</span></li>' : '') +
                (c.hours ? '<li><i class="fa-regular fa-clock"></i><span>' + esc(c.hours) + '</span></li>' : '');
        }
    }

    function renderCompanyDetails() {
        var section = $('#companyDetails');
        if (!section || new URLSearchParams(location.search).get('view') !== 'company') return;
        var craft = SITE.craft || {};
        var pricing = SITE.pricing || {};
        section.innerHTML =
            '<article id="craftDetails" class="company-detail"><div><p class="store-detail-kicker">' + esc(craft.eyebrow) + '</p>' +
            '<h2>' + esc([craft.title, craft.titleAccent].filter(Boolean).join(' ')) + '</h2><p>' + esc(craft.desc) + '</p>' +
            '<dl>' + (craft.points || []).map(function (point) {
                return '<div><dt>' + esc(point.label) + '</dt><dd>' + esc(point.value) + '</dd></div>';
            }).join('') + '</dl>' + (craft.details || []).map(function (item) {
                return '<p><strong>' + esc(item.title) + '</strong> ' + esc(item.desc) + '</p>';
            }).join('') + '</div>' +
            (craft.image ? '<img loading="lazy" src="' + esc(craft.image) + '" alt="' + esc(craft.eyebrow) + '">' : '') + '</article>' +
            '<article id="pricingDetails" class="company-detail company-prices"><div><p class="store-detail-kicker">' + esc(pricing.eyebrow) + '</p>' +
            '<h2>' + esc([pricing.title, pricing.titleAccent].filter(Boolean).join(' ')) + '</h2><p>' + esc(pricing.desc) + '</p>' +
            '<div class="company-price-table"><table><thead><tr><th scope="col">' + esc(ui('pricingItem', 'Product')) +
            '</th><th scope="col">' + esc(pricing.columnA) + '</th><th scope="col">' + esc(pricing.columnB) +
            '</th><th scope="col">' + esc(ui('pricingSave', LANG === 'zh' ? '节省' : 'Savings')) + '</th></tr></thead><tbody>' + (pricing.rows || []).map(function (row) {
                return '<tr><th scope="row">' + esc(row.item) + '</th><td>' + esc(row.retail) +
                    '</td><td>' + esc(row.tsj) + '</td><td>' + esc(row.save) + '</td></tr>';
            }).join('') + '</tbody></table></div>' +
            '<p>' + esc(pricing.note) + '</p>' + (pricing.bullets || []).map(function (item) {
                return '<p>' + esc(typeof item === 'string' ? item : item.text || item.label) + '</p>';
            }).join('') + '</div></article>';
        section.hidden = false;
    }

    function renderContactSection() {
        var c = SITE.contactSection || {};
        sectionHead('#contactHead', c);
        setText('#formTitle', c.formTitle || 'Request a quote');
        setText('#formDesc', c.formDesc || '');

        var methods = $('#contactMethods');
        if (!methods) return;
        var contact = SITE.contact || {};
        methods.innerHTML =
            '<a class="contact-method" href="' + esc(waLink('Hello TSJ, I would like a quote.')) + '" target="_blank" rel="noopener">' +
            '<i class="fa-brands fa-whatsapp"></i><div><span>WhatsApp</span><strong>' + esc(whatsappLabel()) + '</strong></div></a>' +
            '<a class="contact-method" href="' + esc(mailLink()) + '">' +
            '<i class="fa-regular fa-envelope"></i><div><span>Email</span><strong>' + esc(contact.email || '') + '</strong></div></a>' +
            '<a class="contact-method" href="' + esc(dialUrl(contact.phone)) + '">' +
            '<i class="fa-solid fa-phone"></i><div><span>Phone</span><strong>' + esc(contact.phone || '') + '</strong></div></a>';
    }

    function renderFooter() {
        setText('#footerAbout', get(SITE, ['footer', 'about'], ''));
        setText('#footerCopyright', get(SITE, ['footer', 'copyright'], ''));
    }

    function renderPopup() {
        var p = SITE.popup || {};
        setText('#leadModalTitle', p.title || '');
        setText('#leadModalDesc', p.desc || '');
        setText('#leadModalBadge', p.badge || '');
        setText('#leadModalNote', p.note || '');
        setText('#leadSubmit', p.submitText || 'Send my details');
        setText('#leadSuccessTitle', p.successTitle || '');
        setText('#leadSuccessDesc', p.successDesc || '');
        var img = $('#leadModalImage');
        if (img && p.image) img.src = p.image;
    }

    /* ---------------- countries ---------------- */
    var countryPickers = new WeakMap();

    function updatePhonePlaceholder(country) {
        var form = country?.form;
        var phone = form && $('input[type="tel"]', form);
        if (!phone) return;
        var dial = country.selectedOptions[0]?.getAttribute('data-dial');
        phone.placeholder = dial ? dial + ' 555 000 0000' : ui('formPhone', 'Phone / WhatsApp');
    }

    function fillCountries() {
        var choices = countryChoices(window.TSJ_COUNTRIES || [], LANG);
        var options = choices.map(function (choice) {
            return '<option value="' + esc(choice.value) + '" data-dial="' + esc(choice.dial) + '">' + esc(choice.label) + '</option>';
        }).join('');

        var selectLabel = get(SITE, ['ui', 'phCountry'], 'Select your country');

        ['#lCountry', '#cCountry'].forEach(function (sel) {
            var node = $(sel);
            if (!node) return;
            var current = node.value;
            node.innerHTML = '<option value="">' + esc(selectLabel) + '</option>' + options;
            if (current) node.value = current;
            if (!countryPickers.has(node)) {
                countryPickers.set(node, createCountryPicker(node, function () { updatePhonePlaceholder(node); }));
            }
            countryPickers.get(node)(choices, LANG);
        });
    }

    /* ---------------- lead modal ---------------- */
    function leadPreference(key, value, sessionOnly) {
        try {
            var storage = sessionOnly ? sessionStorage : localStorage;
            if (value === undefined) return storage.getItem(key);
            storage.setItem(key, value);
        } catch (err) { /* Storage may be disabled in embedded or private browsers. */ }
    }

    function popupAllowed() {
        var p = SITE.popup || {};
        if (!p.enabled) return false;
        if (leadPreference('tsj_lead_submitted') === '1') return false;
        var freq = p.frequency || 'session';
        if (freq === 'always') return true;
        if (freq === 'session') return leadPreference('tsj_popup_shown', undefined, true) !== '1';
        /* once per visit period (default 7 days) */
        var last = parseInt(leadPreference('tsj_popup_shown_at') || '0', 10);
        return !last || (Date.now() - last) > 7 * 24 * 3600 * 1000;
    }

    function markPopupShown() {
        var p = SITE.popup || {};
        var freq = p.frequency || 'session';
        if (freq === 'session') leadPreference('tsj_popup_shown', '1', true);
        if (freq === 'week') leadPreference('tsj_popup_shown_at', String(Date.now()));
    }

    function openLeadModal(opener) {
        var modal = $('#leadModal');
        if (!modal || modal.classList.contains('is-open')) return;
        leadReturnFocus = opener || document.activeElement;
        leadPreviousOverflow = document.body.style.overflow;
        modal.classList.add('is-open');
        modal.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
        var first = $('#leadSuccess:not([hidden]) #leadSuccessTitle', modal) || $('#lName', modal);
        first?.focus({ preventScroll: true });
    }

    function closeLeadModal() {
        var modal = $('#leadModal');
        if (!modal || !modal.classList.contains('is-open')) return;
        if (leadReturnFocus?.isConnected && leadReturnFocus.getClientRects().length) {
            leadReturnFocus.focus({ preventScroll: true });
        }
        if (modal.contains(document.activeElement)) document.activeElement.blur();
        modal.classList.remove('is-open');
        modal.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = leadPreviousOverflow;
        leadReturnFocus = null;
    }

    function initLeadModal() {
        if (document.body.dataset.leadBound) return;
        document.body.dataset.leadBound = '1';
        document.addEventListener('click', function (e) {
            var opener = e.target.closest('[data-open-lead]');
            if (e.isTrusted) {
                if (opener || e.target.closest('[data-quote-link]')) trackAnalytics('quoteClicks');
                var destination = e.target.closest('a[href]');
                if (destination && ['wa.me', 'api.whatsapp.com', 'web.whatsapp.com'].includes(destination.hostname)) {
                    trackAnalytics('whatsappClicks');
                }
            }
            if (opener) {
                e.preventDefault();
                openLeadModal(opener);
                return;
            }
            if (e.target.closest('[data-close-lead]')) {
                e.preventDefault();
                closeLeadModal();
            }
        });

        document.addEventListener('keydown', function (e) {
            var modal = $('#leadModal.is-open');
            if (!modal) return;
            if (e.key === 'Escape') {
                e.preventDefault();
                closeLeadModal();
            }
            if (e.key !== 'Tab') return;
            var stops = $$('a[href], button, input, select, textarea', modal).filter(function (control) {
                return !control.disabled && control.tabIndex >= 0 && control.getClientRects().length;
            });
            if (!stops.length) return;
            var i = stops.indexOf(document.activeElement);
            if (i === -1 || (e.shiftKey ? i === 0 : i === stops.length - 1)) {
                e.preventDefault();
                stops[e.shiftKey ? stops.length - 1 : 0].focus();
            }
        });

        var p = SITE.popup || {};
        if (PREVIEW_MODE) return;
        if (!popupAllowed()) return;

        var delay = Math.max(1, parseInt(p.delaySeconds, 10) || 10);
        setTimeout(function () {
            if (document.hidden) return;
            var modal = $('#leadModal');
            if (modal && modal.classList.contains('is-open')) return;
            if (leadPreference('tsj_lead_submitted') === '1') return;
            openLeadModal();
            markPopupShown();
        }, delay * 1000);
    }

    /* ---------------- submitting leads ---------------- */
    function leadPayload(source, form) {
        var data = {
            name: form.elements.namedItem('name')?.value || '',
            phone: form.elements.namedItem('phone')?.value || '',
            country: form.elements.namedItem('country')?.value || '',
            email: ($('#cEmail', form) || {}).value || '',
            region: ($('#cRegion', form) || {}).value || '',
            interest: ($('#cInterest', form) || {}).value || '',
            message: ($('#cMessage', form) || {}).value || ''
        };
        Object.keys(data).forEach(function (k) { data[k] = String(data[k]).trim(); });
        return {
            name: data.name,
            phone: data.phone,
            country: data.country,
            email: data.email,
            region: data.region,
            interest: data.interest,
            message: data.message,
            source: source,
            page: location.href,
            submittedAt: new Date().toLocaleString('en-GB', { hour12: false })
        };
    }

    function validate(payload) {
        var errors = [];
        if (!payload.name || payload.name.length < 2) errors.push('Please enter your name.');
        var phoneDigits = digits(payload.phone);
        if (phoneDigits.length < 6) errors.push('Please enter a valid phone number.');
        if (!payload.country) errors.push('Please select your country.');
        if (payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(payload.email)) {
            errors.push('Please enter a valid email address.');
        }
        return errors;
    }

    function sendWebsiteFormSubmit(recipient, subject, lead) {
        if (!canUseRelay()) return sendFormSubmit(recipient, subject, lead);
        var identity = JSON.stringify({ ...lead, submittedAt: '' });
        var pending = retryableEnquiries.get(lead.source);
        var id = pending?.identity === identity ? pending.id : crypto.randomUUID();
        retryableEnquiries.set(lead.source, { id: id, identity: identity });
        return new Promise(function (resolve, reject) {
            var relay = document.createElement('iframe');
            relay.hidden = true;
            relay.src = MAIL_RELAY_ORIGIN + '/enquiry-relay.html';
            relay.title = 'Enquiry delivery';
            var timer = setTimeout(function () { finish(new Error('Enquiry delivery timed out')); }, 22000);

            function finish(error) {
                clearTimeout(timer);
                window.removeEventListener('message', receive);
                relay.remove();
                if (error) reject(error);
                else {
                    retryableEnquiries.delete(lead.source);
                    resolve();
                }
            }

            function receive(event) {
                if (event.origin !== MAIL_RELAY_ORIGIN || event.source !== relay.contentWindow) return;
                if (event.data?.type === 'tsj-enquiry-ready') {
                    relay.contentWindow.postMessage({ type: 'tsj-enquiry-send', recipient, subject, lead: { ...lead, id: id } }, MAIL_RELAY_ORIGIN);
                } else if (event.data?.type === 'tsj-enquiry-result') {
                    finish(event.data.accepted === true ? null : new Error('Enquiry service did not accept the submission'));
                }
            }

            window.addEventListener('message', receive);
            document.body.append(relay);
        });
    }

    function sendLead(payload) {
        var s = SITE.leadSettings || {};
        var provider = s.provider || 'formsubmit';
        var subject = 'New cabinetry enquiry — ' + payload.name + ' (' + payload.country + ')';

        if (provider === 'formsubmit') {
            var to = s.recipientEmail || get(SITE, ['contact', 'email']);
            if (!to) return Promise.reject(new Error('No recipient email configured'));
            return sendWebsiteFormSubmit(to, subject, payload);
        }

        if (provider === 'emailjs') {
            if (!s.emailjsServiceId || !s.emailjsTemplateId || !s.emailjsPublicKey) {
                return Promise.reject(new Error('EmailJS is not configured'));
            }
            return postDeliveryJson('https://api.emailjs.com/api/v1.0/email/send', {
                service_id: s.emailjsServiceId,
                template_id: s.emailjsTemplateId,
                user_id: s.emailjsPublicKey,
                template_params: {
                    to_email: s.recipientEmail,
                    subject: subject,
                    name: payload.name,
                    phone: payload.phone,
                    country: payload.country,
                    region: payload.region,
                    email: payload.email,
                    interest: payload.interest,
                    message: payload.message,
                    source: payload.source,
                    page: payload.page,
                    time: payload.submittedAt
                }
            }).then(function (res) {
                if (!res.ok) throw new Error(res.text || 'EmailJS error');
                return res;
            });
        }

        if (provider === 'web3forms') {
            if (!s.web3formsKey) return Promise.reject(new Error('Web3Forms key missing'));
            return postDeliveryJson('https://api.web3forms.com/submit', {
                access_key: s.web3formsKey,
                subject: subject,
                from_name: payload.name,
                name: payload.name,
                phone: payload.phone,
                country: payload.country,
                email: payload.email || 'not-provided@example.com',
                message: [
                    'Phone: ' + payload.phone,
                    'Country: ' + payload.country,
                    'City/State: ' + (payload.region || '-'),
                    'Interest: ' + (payload.interest || '-'),
                    'Email: ' + (payload.email || '-'),
                    '',
                    payload.message || ''
                ].join('\n')
            }).then(function (res) { return requireAcceptance(res, 'Web3Forms'); });
        }

        if (provider === 'webhook') {
            if (!s.webhookUrl) return Promise.reject(new Error('Webhook URL missing'));
            return postDeliveryJson(s.webhookUrl, payload).then(function (res) {
                if (!res.ok) throw new Error('Webhook responded ' + res.status);
                return res;
            });
        }

        return Promise.reject(new Error('No delivery channel configured'));
    }

    function setBusy(btn, busy) {
        if (!btn) return;
        btn.classList.toggle('is-loading', busy);
        btn.setAttribute('aria-busy', String(busy));
        btn.disabled = busy;
    }

    function trafficSource(params) {
        var medium = (params.get('utm_medium') || '').toLowerCase();
        var campaign = (params.get('utm_source') || '').toLowerCase();
        if (['gclid', 'msclkid', 'ttclid'].some(function (key) { return params.has(key); }) ||
            /^(cpc|ppc|paid[ _-]?(search|social)?|display|sem)$/.test(medium)) return 'paid';
        if (/^(email|newsletter)$/.test(medium)) return 'email';
        if (/^(social|social-media|organic-social)$/.test(medium)) return 'social';
        if (/^(organic|search)$/.test(medium)) return 'search';
        var referrer;
        try { referrer = new URL(document.referrer); } catch { /* The referrer may be empty. */ }
        var names = [campaign, referrer?.hostname || ''];
        if (names.some(function (name) { return /(?:^|\.)(facebook|instagram|tiktok|linkedin|twitter|youtube|x|fb|ig)(?:\.|$)/.test(name); })) return 'social';
        if (names.some(function (name) { return /(?:^|\.)(google|bing|yahoo|baidu|duckduckgo|yandex)(?:\.|$)/.test(name); })) return 'search';
        if (referrer && !isPublicOrigin(referrer.origin)) return 'referral';
        return campaign || medium ? 'other' : '';
    }

    var visitSource;
    function trackAnalytics(event) {
        if (!TRACK_VISITS) return;
        var params = new URLSearchParams(location.search);
        if (!visitSource) {
            visitSource = trafficSource(params);
            try {
                visitSource = visitSource || sessionStorage.getItem('tsj-traffic-source') || 'direct';
                sessionStorage.setItem('tsj-traffic-source', visitSource);
            } catch { visitSource ||= 'direct'; }
        }
        var view = params.get('view');
        var product = params.get('item') || '';
        var page = view === 'products' && /^[1-9]\d{0,14}$/.test(product) ? 'product' :
            ['products', 'cases', 'company', 'contact'].includes(view) ? view : 'home';
        fetch(MAIL_RELAY_ORIGIN + '/api/analytics/event', {
            method: 'POST', credentials: 'omit', keepalive: true, referrerPolicy: 'no-referrer',
            body: JSON.stringify({ event: event, source: visitSource, page: page, ...(page === 'product' ? { product: product } : {}) })
        }).catch(function () {});
    }

    function feedback(el, message, type) {
        if (!el) return;
        el.className = 'form-feedback is-visible ' + (type === 'success' ? 'is-success' : 'is-error');
        el.innerHTML = message;
    }

    function fallbackLinks(payload) {
        return ' <a href="' + esc(waLink('Hello TSJ, my name is ' + payload.name + ' from ' + payload.country + '. My phone: ' + payload.phone)) +
            '" target="_blank" rel="noopener" style="text-decoration:underline">WhatsApp</a> · ' +
            '<a href="' + esc(mailLink('Cabinetry enquiry — ' + payload.name)) + '" style="text-decoration:underline">Email</a>';
    }

    function initLeadForm() {
        var form = $('#leadForm');
        if (!form || form.dataset.bound) return;
        form.dataset.bound = '1';

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (LEAD_BUSY) return;

            var payload = leadPayload('popup', form);
            var errors = validate(payload);
            var fb = $('#leadFeedback');

            if (errors.length) {
                feedback(fb, errors.join('<br>'), 'error');
                return;
            }
            if (fb) { fb.className = 'form-feedback'; fb.innerHTML = ''; }

            var btn = $('#leadSubmit');
            LEAD_BUSY = true;
            setBusy(btn, true);

            sendLead(payload).then(function () {
                trackAnalytics('quoteSubmissions');
                leadPreference('tsj_lead_submitted', '1');
                form.hidden = true;
                var body = $('.lead-modal-body');
                if (body) body.classList.add('is-done');
                var ok = $('#leadSuccess');
                if (ok) ok.hidden = false;
                $('#leadModal.is-open #leadSuccessTitle')?.focus();
                var wa = $('#leadSuccessWhatsapp');
                if (wa) wa.href = waLink('Hello TSJ, my name is ' + payload.name + ' from ' + payload.country + '. My phone: ' + payload.phone);
                toast('Details sent — thank you!', 'success');
            }, function (err) {
                var msg = (SITE.leadSettings && SITE.leadSettings.errorMessage) || 'We could not send automatically.';
                feedback(fb, esc(msg) + fallbackLinks(payload), 'error');
                console.warn('[TSJ] lead delivery failed:', err && err.message);
            }).finally(function () {
                LEAD_BUSY = false;
                setBusy(btn, false);
            });
        });
    }

    function initContactForm() {
        var form = $('#contactForm');
        if (!form || form.dataset.bound) return;
        form.dataset.bound = '1';

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (LEAD_BUSY) return;

            var payload = leadPayload('contact-form', form);
            var errors = validate(payload);
            var fb = $('#contactFeedback');

            if (errors.length) {
                feedback(fb, errors.join('<br>'), 'error');
                return;
            }

            var btn = $('#contactSubmit');
            LEAD_BUSY = true;
            setBusy(btn, true);

            sendLead(payload).then(function () {
                trackAnalytics('quoteSubmissions');
                leadPreference('tsj_lead_submitted', '1');
                feedback(fb, esc((SITE.leadSettings && SITE.leadSettings.successMessage) || 'Thank you — we will reply within 24 hours.'), 'success');
                form.reset();
                updatePhonePlaceholder($('#cCountry', form));
                toast('Enquiry sent — thank you!', 'success');
            }, function (err) {
                var msg = (SITE.leadSettings && SITE.leadSettings.errorMessage) || 'We could not send automatically.';
                feedback(fb, esc(msg) + fallbackLinks(payload), 'error');
                console.warn('[TSJ] lead delivery failed:', err && err.message);
            }).finally(function () {
                LEAD_BUSY = false;
                setBusy(btn, false);
            });
        });
    }

    /* ---------------- boot ---------------- */
    function render() {
        renderMeta();
        renderBrand();
        renderContact();
        renderCompanyDetails();
        renderContactSection();
        renderFooter();
        renderPopup();
        applyI18n();
        fillCountries();
        initLeadModal();
        initLeadForm();
        initContactForm();
        revealize();
    }

    /* ---------------- admin visual editor bridge ---------------- */
    function initPreviewBridge() {
        if (!PREVIEW_MODE) return;
        if (window.parent !== window) {
            document.addEventListener('submit', function (event) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }, true);
            document.addEventListener('click', function (event) {
                var link = event.target.closest('a[href]');
                if (link && !link.getAttribute('href').startsWith('#') &&
                    (DRAFT_PREVIEW || link.origin !== location.origin)) event.preventDefault();
            }, true);
        }
        window.addEventListener('message', function (e) {
            var d = e.data;
            if (e.origin !== location.origin || e.source !== parent || !d || d.source !== 'tsj-admin') return;
            if (d.type === 'previewConfig' && d.config) {
                MASTER = Object.assign({}, FALLBACK, d.config);
                if (DRAFT_PREVIEW) {
                    SOURCE_LANG = (MASTER.i18n && MASTER.i18n.source) || 'en';
                    LANG = d.language && langInfo(d.language) ? d.language : SOURCE_LANG;
                    OVERLAY = d.overlay || {};
                    applyLangAttributes();
                }
                renderSite();
                if (new URLSearchParams(location.search).get('settings') === 'popup') openLeadModal();
                if (DRAFT_PREVIEW) parent.postMessage({ source: 'tsj-preview', type: 'applied', reviewId: d.reviewId }, location.origin);
            }
        });
    }

    function boot(master) {
        MASTER = master;
        SOURCE_LANG = (MASTER.i18n && MASTER.i18n.source) || 'en';
        var preview = new URLSearchParams(location.search);
        LANG = DRAFT_PREVIEW || preview.get('storefront-source') === '1' || preview.get('storefront-edit') === '1'
            ? SOURCE_LANG : resolveLang();
        applyLangAttributes();
        var applyOverlay = function (over) {
            OVERLAY = over;
            renderSite();
            if (PREVIEW_MODE) {
                try { parent.postMessage({ source: 'tsj-preview', type: 'ready', reviewId: REVIEW_ID }, location.origin); } catch (err) { /* ignore */ }
            }
        };
        if (DRAFT_PREVIEW || new URLSearchParams(location.search).get('storefront-source') === '1' ||
            new URLSearchParams(location.search).get('storefront-edit') === '1') {
            return Promise.resolve().then(function () { applyOverlay({}); });
        }
        return loadOverlay(LANG).then(applyOverlay);
    }

    function load() {
        return fetch(CONFIG_URL + '?v=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(6000) })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then(function (json) {
                return boot(Object.assign({}, FALLBACK, json));
            })
            .catch(function (err) {
                console.warn('[TSJ] falling back to built-in content:', err && err.message);
                return boot(FALLBACK);
            });
    }

    function renderSite() {
        SITE = mergeTranslations(MASTER, OVERLAY || {});
        if (storefrontDraft) SITE = mergeEditorialSite(SITE, MASTER, storefrontDraft, LANG);
        window.TSJ_SITE = SITE;
        window.TSJ_SITE_LANGUAGE = LANG;
        render();
    }

    window.TSJ_RENDER_EDITORIAL = function (draft, showPopup) {
        storefrontDraft = draft;
        renderSite();
        if (showPopup) openLeadModal();
    };

    window.TSJ_SITE_READY = new Promise(function (resolve) {
        document.addEventListener('DOMContentLoaded', function () {
            trackAnalytics('views');
            initPreviewBridge();
            resolve(load());
        }, { once: true });
    });
})();
