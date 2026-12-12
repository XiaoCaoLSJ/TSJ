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
    var SITE = null;          // merged (master + current language overlay)
    var MASTER = null;        // master config as stored in data/site.json
    var OVERLAY = null;       // current language overlay
    var LANG = 'en';
    var SOURCE_LANG = 'en';
    var LEAD_BUSY = false;
    var retryableEnquiries = new Map();
    var SLIDER_TIMER = null;
    var leadReturnFocus = null;
    var leadPreviousOverflow = '';

    /* ---- Admin visual-editor preview bridge ---- */
    var PREVIEW_MODE = /([?&])preview=1(?:&|$)/.test(location.search);
    var DRAFT_PREVIEW = PREVIEW_MODE && new URLSearchParams(location.search).get('draft') === '1';
    var REVIEW_ID = new URLSearchParams(location.search).get('review');
    var EDIT_PREVIEW = DRAFT_PREVIEW && new URLSearchParams(location.search).get('edit') === '1';
    function isPublicOrigin(origin) {
        return PUBLIC_ORIGINS.indexOf(origin || '') !== -1;
    }

    function canUseRelay() {
        return RELAY_ORIGINS.indexOf(location.origin) !== -1;
    }

    var TRACK_VISITS = !PREVIEW_MODE && window.top === window && isPublicOrigin(location.origin) &&
        /^\/(?:TSJ\/)?(?:index\.html)?$/i.test(location.pathname);
    var EDIT_BLOCKS = [
        { key: 'header',      sel: '.site-header',  label: '顶部导航 / 品牌' },
        { key: 'hero',        sel: '#home',         label: '首屏轮播' },
        { key: 'stats',       sel: '.stat-bar',     label: '数据统计' },
        { key: 'materials',   sel: '#materials',    label: '板材质量' },
        { key: 'craft',       sel: '#craft',        label: '做工细节' },
        { key: 'pricing',     sel: '#pricing',      label: '价格优势' },
        { key: 'collections', sel: '#collections',  label: '系列展示' },
        { key: 'categories',  sel: '#categories',   label: '产品分类' },
        { key: 'portfolio',   sel: '#portfolio',    label: '案例展示' },
        { key: 'why',         sel: '#about',        label: '我们的优势' },
        { key: 'process',     sel: '#process',      label: '服务流程' },
        { key: 'cta',         sel: '.cta-band',     label: '行动号召' },
        { key: 'contact',     sel: '#contact',      label: '联系板块' },
        { key: 'footer',      sel: '.site-footer',  label: '页脚' },
        { key: 'popup',       sel: '.lead-modal-card', label: '询盘弹窗' }
    ];

    /* Minimal fallback so the page is never blank if the JSON cannot load */
    var FALLBACK = {
        meta: { title: 'TSJ — Factory-Direct Custom Cabinetry', description: '' },
        brand: { mark: 'T', name: 'TSJ', tagline: 'Custom cabinetry, factory direct' },
        contact: { email: 'weijiecao204@gmail.com', phone: '178 1467 4328', whatsapp: '8615736769615' },
        leadSettings: { recipientEmail: 'weijiecao204@gmail.com', provider: 'formsubmit' },
        hero: {
            slides: [{
                eyebrow: 'Factory direct since 2010',
                title: 'Better boards. Precision craft.',
                titleAccent: 'Factory prices.',
                desc: 'Custom cabinetry built in our own factory and shipped straight to your door.',
                image: 'assets/img/hero-living.jpg',
                primaryText: 'Get a free quote', primaryHref: '#contact',
                secondaryText: 'See materials & craft', secondaryHref: '#materials'
            }]
        },
        stats: [],
        materials: { cards: [], specs: [], badges: [] },
        craft: { points: [], details: [] },
        pricing: { rows: [], bullets: [] },
        collections: { cards: [] },
        categories: { items: [] },
        portfolio: { items: [] },
        why: { items: [] },
        process: { steps: [] },
        cta: {},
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
        return fetch(I18N_BASE + code + '.json?v=' + Date.now(), { cache: 'no-store' })
            .then(function (res) { return res.ok ? res.json() : {}; })
            .catch(function () { return {}; });
    }

    function shortLabel(code) {
        var info = langInfo(code);
        if (code === 'zh') return '中文';
        return code.toUpperCase();
    }

    function renderLangSwitch() {
        ['#langSwitch', '#langSwitchMobile'].forEach(function (sel) {
            var host = $(sel);
            if (!host) return;
            host.innerHTML = '';
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'lang-btn';
            btn.setAttribute('aria-haspopup', 'true');
            btn.setAttribute('aria-expanded', 'false');
            btn.innerHTML = '<i class="fa-solid fa-globe"></i><span>' + esc(shortLabel(LANG)) +
                '</span><i class="fa-solid fa-chevron-down lang-caret"></i>';

            var menu = document.createElement('div');
            menu.className = 'lang-menu';
            menu.setAttribute('role', 'listbox');
            langList().forEach(function (l) {
                var item = document.createElement('button');
                item.type = 'button';
                item.className = 'lang-item' + (l.code === LANG ? ' is-current' : '');
                item.setAttribute('role', 'option');
                item.setAttribute('aria-selected', l.code === LANG ? 'true' : 'false');
                item.innerHTML = '<span>' + esc(l.label) + '</span>' + (l.code === LANG ? '<i class="fa-solid fa-check"></i>' : '');
                item.addEventListener('click', function (e) {
                    e.stopPropagation();
                    host.classList.remove('is-open');
                    btn.setAttribute('aria-expanded', 'false');
                    setLang(l.code);
                });
                menu.appendChild(item);
            });

            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                var open = host.classList.toggle('is-open');
                btn.setAttribute('aria-expanded', open ? 'true' : 'false');
            });

            host.appendChild(btn);
            host.appendChild(menu);
        });

        if (!document.body.dataset.langBound) {
            document.body.dataset.langBound = '1';
            document.addEventListener('click', function () {
                $$('.lang.is-open').forEach(function (el) { el.classList.remove('is-open'); });
            });
            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape') $$('.lang.is-open').forEach(function (el) { el.classList.remove('is-open'); });
            });
        }
    }

    function setLang(code) {
        if (DRAFT_PREVIEW || !code || code === LANG) return;
        LANG = code;
        try { localStorage.setItem(LANG_KEY, code); } catch (e) { /* ignore */ }
        try {
            var url = new URL(location.href);
            if (code === defaultLang()) url.searchParams.delete('lang');
            else url.searchParams.set('lang', code);
            history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
        } catch (e) { /* ignore */ }
        loadOverlay(code).then(function (over) {
            if (code !== LANG) return;
            OVERLAY = over;
            SITE = mergeTranslations(MASTER, OVERLAY);
            window.TSJ_SITE = SITE;
            applyLangAttributes();
            render();
            document.documentElement.classList.add('lang-switching');
            setTimeout(function () { document.documentElement.classList.remove('lang-switching'); }, 30);
        });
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
        setText('#brandMark', brand.mark || 'T');
        setText('#footerMark', brand.mark || 'T');
        setText('#brandName', brand.name || 'TSJ');
        setText('#footerName', brand.name || 'TSJ');
        setText('#brandTagline', brand.tagline || '');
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

    function renderHero() {
        var slides = get(SITE, ['hero', 'slides'], []);
        var wrap = $('#heroSlides');
        var dots = $('#heroDots');
        var arrows = [$('#heroPrev'), $('#heroNext')];
        if (!wrap || !slides.length) return;

        wrap.innerHTML = slides.map(function (s, i) {
            return '' +
                '<div class="hero-slide' + (i === 0 ? ' is-active' : '') + '" data-index="' + i + '">' +
                '<div class="hero-slide-bg" style="background-image:url(\'' + esc(s.image) + '\')"></div>' +
                '<div class="hero-content">' +
                (s.eyebrow ? '<span class="hero-eyebrow">' + esc(s.eyebrow) + '</span>' : '') +
                '<h1 class="hero-title">' + esc(s.title || '') +
                (s.titleAccent ? '<em>' + esc(s.titleAccent) + '</em>' : '') + '</h1>' +
                (s.desc ? '<p class="hero-desc">' + esc(s.desc) + '</p>' : '') +
                '<div class="hero-actions">' +
                (s.primaryText ? '<a class="btn btn-primary btn-lg"' + ((!s.primaryHref || s.primaryHref === '#contact') ? ' data-quote-link' : '') +
                    ' href="' + esc(s.primaryHref || '#contact') + '">' + esc(s.primaryText) + '</a>' : '') +
                (s.secondaryText ? '<a class="btn btn-ghost btn-lg" href="' + esc(s.secondaryHref || '#materials') + '">' + esc(s.secondaryText) + '</a>' : '') +
                '</div></div></div>';
        }).join('');

        if (dots) {
            dots.innerHTML = slides.map(function (s, i) {
                return '<button class="hero-dot' + (i === 0 ? ' is-active' : '') + '" data-index="' + i +
                    '" aria-label="Slide ' + (i + 1) + '"></button>';
            }).join('');
        }
        arrows.forEach(function (a) { if (a) a.hidden = slides.length < 2; });
    }

    function renderStats() {
        var items = SITE.stats || [];
        var row = $('#statsRow');
        if (!row || !items.length) {
            var bar = $('.stat-bar');
            if (bar && !items.length) bar.style.display = 'none';
            return;
        }
        row.innerHTML = items.map(function (s) {
            return '<div class="stat-item"><span class="stat-value">' + esc(s.value) + '</span>' +
                '<span class="stat-label">' + esc(s.label) + '</span></div>';
        }).join('');
    }

    function renderMaterials() {
        var m = SITE.materials || {};
        sectionHead('#materialsHead', m);

        var body = $('#materialsBody');
        if (!body) return;

        var cards = (m.cards || []).map(function (c) {
            return '<article class="material-card reveal">' +
                '<div class="material-icon"><i class="' + esc(c.icon || 'fa-solid fa-check') + '"></i></div>' +
                '<h3>' + esc(c.title) + '</h3><p>' + esc(c.desc) + '</p></article>';
        }).join('');

        var specs = (m.specs || []).map(function (s) {
            return '<div class="spec-row"><dt>' + esc(s.label) + '</dt><dd>' + esc(s.value) + '</dd></div>';
        }).join('');

        var badges = (m.badges || []).map(function (b) {
            return '<span class="badge">' + esc(b) + '</span>';
        }).join('');

        body.innerHTML =
            '<div class="material-grid">' + cards + '</div>' +
            '<div class="spec-panel reveal">' +
            '<div class="spec-media"><img src="' + esc(m.image) + '" alt="Cabinet board detail" loading="lazy" decoding="async"></div>' +
            '<div class="spec-body">' +
            '<h3>Full specification</h3>' +
            '<p>Exactly what we manufacture — and what your quote is measured against.</p>' +
            '<dl class="spec-list">' + specs + '</dl>' +
            '<div class="badge-row">' + badges + '</div>' +
            '</div></div>';
    }

    function renderCraft() {
        var c = SITE.craft || {};
        var body = $('#craftBody');
        if (!body) return;

        var points = (c.points || []).map(function (p) {
            return '<div class="craft-point"><strong>' + esc(p.value) + '</strong><span>' + esc(p.label) + '</span></div>';
        }).join('');

        var details = (c.details || []).map(function (d, i) {
            return '<div class="craft-item"><span class="craft-item-num">0' + (i + 1) + '</span>' +
                '<div><h4>' + esc(d.title) + '</h4><p>' + esc(d.desc) + '</p></div></div>';
        }).join('');

        body.innerHTML =
            '<div class="craft-wrap">' +
            '<div class="craft-media reveal"><img src="' + esc(c.image) + '" alt="Craftsmanship detail" loading="lazy" decoding="async">' +
            '<div class="craft-points">' + points + '</div></div>' +
            '<div class="craft-copy">' +
            '<span class="section-eyebrow">' + esc(c.eyebrow || '') + '</span>' +
            '<h2 class="section-title">' + esc(c.title || '') + ' <em>' + esc(c.titleAccent || '') + '</em></h2>' +
            '<p class="section-desc">' + esc(c.desc || '') + '</p>' +
            '<div class="craft-list">' + details + '</div>' +
            '</div></div>';
    }

    function renderPricing() {
        var p = SITE.pricing || {};
        sectionHead('#pricingHead', p);

        var body = $('#pricingBody');
        if (!body) return;

        var rows = (p.rows || []).map(function (r) {
            return '<tr><td>' + esc(r.item) + '</td><td>' + esc(r.retail) + '</td><td>' + esc(r.tsj) + '</td>' +
                '<td><span class="save-pill">-' + esc(r.save) + '</span></td></tr>';
        }).join('');

        var bullets = (p.bullets || []).map(function (b) {
            return '<li><i class="fa-solid fa-check"></i><span>' + esc(b) + '</span></li>';
        }).join('');

        body.innerHTML =
            '<div class="pricing-wrap">' +
            '<div class="price-table-wrap reveal">' +
            '<table class="price-table"><thead><tr>' +
            '<th>' + esc(ui('pricingProject', 'Project')) + '</th><th>' + esc(p.columnA || 'Retail') + '</th><th>' + esc(p.columnB || 'TSJ') + '</th><th>' + esc(ui('pricingSave', 'Save')) + '</th>' +
            '</tr></thead><tbody>' + rows + '</tbody></table>' +
            (p.note ? '<p class="price-note">' + esc(p.note) + '</p>' : '') +
            '</div>' +
            '<p class="price-scroll-hint">' + esc(ui('priceSwipeHint', 'Swipe the table sideways to compare all columns →')) + '</p>' +
            '<div class="price-side">' +
            '<div class="price-bullets reveal"><h3>' + esc(ui('priceWhyTitle', 'Why the price is lower')) + '</h3><ul>' + bullets + '</ul></div>' +
            '<div class="price-cta reveal"><h4>' + esc(ui('priceCtaTitle', 'Want your exact number?')) + '</h4>' +
            '<p>' + esc(ui('priceCtaDesc', 'Send a floor plan or a few photos — you get an itemised quote in 3–5 business days.')) + '</p>' +
            '<button class="btn btn-block" data-open-lead>' + esc(ui('priceCtaButton', 'Get my quote')) + '</button></div>' +
            '</div></div>';
    }

    function renderCollections() {
        var c = SITE.collections || {};
        sectionHead('#collectionsHead', c);

        var body = $('#collectionsBody');
        if (!body) return;

        body.innerHTML = (c.cards || []).map(function (card) {
            return '<a class="collection-card reveal" href="' + esc(card.link || '#contact') + '">' +
                '<img src="' + esc(card.image) + '" alt="' + esc(card.title) + '" loading="lazy" decoding="async">' +
                '<div class="collection-copy">' +
                (card.tag ? '<span class="collection-tag">' + esc(card.tag) + '</span>' : '') +
                '<h3>' + esc(card.title) + '</h3>' +
                '<span class="link">Inquire <i class="fa-solid fa-arrow-right"></i></span>' +
                '</div></a>';
        }).join('');
    }

    function renderCategories() {
        var c = SITE.categories || {};
        sectionHead('#categoriesHead', c);

        var body = $('#categoriesBody');
        if (!body) return;

        var items = (c.items || []).map(function (item, i) {
            var num = (i + 1) < 10 ? '0' + (i + 1) : String(i + 1);
            return '<article class="category-card reveal">' +
                '<div class="category-image"><img src="' + esc(item.image) + '" alt="' + esc(item.title) + '" loading="lazy" decoding="async"></div>' +
                '<div class="category-body">' +
                '<span class="category-num">' + num + '</span>' +
                '<h3>' + esc(item.title) + '</h3><p>' + esc(item.desc) + '</p>' +
                '<a class="category-link" href="#contact">Learn more <i class="fa-solid fa-arrow-right"></i></a>' +
                '</div></article>';
        }).join('');

        var cta = c.ctaTitle ? '<article class="category-card category-cta reveal"><div>' +
            '<span class="category-num">0' + ((c.items || []).length + 1) + '</span>' +
            '<h3>' + esc(c.ctaTitle) + '</h3><p>' + esc(c.ctaDesc || '') + '</p>' +
            '<button class="btn" data-open-lead>' + esc(c.ctaButton || 'Start your project') + '</button>' +
            '</div></article>' : '';

        body.innerHTML = items + cta;
    }

    function renderPortfolio() {
        var p = SITE.portfolio || {};
        sectionHead('#portfolioHead', p, true);

        var body = $('#portfolioBody');
        if (!body) return;

        body.innerHTML = (p.items || []).map(function (item) {
            return '<article class="portfolio-card reveal">' +
                '<img src="' + esc(item.image) + '" alt="' + esc(item.title) + '" loading="lazy" decoding="async">' +
                '<div class="portfolio-info">' +
                '<span class="portfolio-location">' + esc(item.location) + '</span>' +
                '<h4>' + esc(item.title) + '</h4>' +
                '<span class="portfolio-units">' + esc(item.units) + '</span>' +
                '</div></article>';
        }).join('');
    }

    function renderWhy() {
        var w = SITE.why || {};
        sectionHead('#whyHead', w);

        var list = $('#whyList');
        if (list) {
            list.innerHTML = (w.items || []).map(function (item) {
                return '<article class="why-card reveal">' +
                    '<div class="why-icon"><i class="' + esc(item.icon) + '"></i></div>' +
                    '<div><h3>' + esc(item.title) + '</h3><p>' + esc(item.desc) + '</p></div>' +
                    '</article>';
            }).join('');
        }
        var img = $('#whyImage');
        if (img && w.image) img.src = w.image;
        setText('#whyBadgeValue', w.badgeValue || '');
        setText('#whyBadgeText', w.badgeText || '');
    }

    function renderProcess() {
        var p = SITE.process || {};
        sectionHead('#processHead', p);

        var body = $('#processBody');
        if (!body) return;

        body.innerHTML = (p.steps || []).map(function (step, i) {
            return '<article class="step reveal"><div class="step-num">0' + (i + 1) + '</div>' +
                '<h3>' + esc(step.title) + '</h3><p>' + esc(step.desc) + '</p></article>';
        }).join('');
    }

    function renderCta() {
        var c = SITE.cta || {};
        var body = $('#ctaBody');
        if (!body) return;
        body.innerHTML =
            '<h2>' + esc(c.title || '') + '</h2>' +
            '<p>' + esc(c.desc || '') + '</p>' +
            '<div class="cta-actions">' +
            '<button class="btn btn-primary btn-lg" data-open-lead>' + esc(c.button || 'Get your free quote') + '</button>' +
            '<a class="btn btn-ghost btn-lg" href="' + esc(mailLink('Custom cabinetry enquiry')) + '">' +
            '<i class="fa-regular fa-envelope"></i> ' + esc(c.emailButton || 'Email us directly') + '</a>' +
            '</div>';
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

    /* ---------------- slider ---------------- */
    var SLIDER_API = null;
    function initSlider() {
        var slides = $$('.hero-slide');
        var dots = $$('.hero-dot');
        if (SLIDER_TIMER) { clearInterval(SLIDER_TIMER); SLIDER_TIMER = null; }
        SLIDER_API = null;
        if (slides.length < 2) return;

        var index = 0;
        var timer = null;
        var locked = false;

        function go(next) {
            if (locked) return;
            locked = true;
            slides[index].classList.remove('is-active');
            if (dots[index]) dots[index].classList.remove('is-active');

            index = (next + slides.length) % slides.length;

            slides[index].classList.add('is-active');
            if (dots[index]) dots[index].classList.add('is-active');
            setTimeout(function () { locked = false; }, 700);
        }

        function step(delta) { go(index + delta); }
        function start() {
            stop();
            timer = setInterval(function () { step(1); }, 7000);
            SLIDER_TIMER = timer;
        }
        function stop() { if (timer) clearInterval(timer); timer = null; }

        SLIDER_API = { step: step, go: go, start: start, stop: stop };

        var prev = $('#heroPrev');
        var next = $('#heroNext');
        if (prev && !prev.dataset.sliderBound) {
            prev.dataset.sliderBound = '1';
            prev.addEventListener('click', function () { if (SLIDER_API) { SLIDER_API.step(-1); SLIDER_API.start(); } });
        }
        if (next && !next.dataset.sliderBound) {
            next.dataset.sliderBound = '1';
            next.addEventListener('click', function () { if (SLIDER_API) { SLIDER_API.step(1); SLIDER_API.start(); } });
        }

        dots.forEach(function (dot) {
            if (dot.dataset.sliderBound) return;
            dot.dataset.sliderBound = '1';
            dot.addEventListener('click', function () {
                if (!SLIDER_API) return;
                SLIDER_API.go(parseInt(dot.getAttribute('data-index'), 10));
                SLIDER_API.start();
            });
        });

        var hero = $('.hero');
        if (hero && !hero.dataset.sliderBound) {
            hero.dataset.sliderBound = '1';
            hero.addEventListener('mouseenter', function () { if (SLIDER_API) SLIDER_API.stop(); });
            hero.addEventListener('mouseleave', function () { if (SLIDER_API) SLIDER_API.start(); });

            var startX = 0;
            hero.addEventListener('touchstart', function (e) { startX = e.changedTouches[0].clientX; }, { passive: true });
            hero.addEventListener('touchend', function (e) {
                var diff = startX - e.changedTouches[0].clientX;
                if (Math.abs(diff) > 50 && SLIDER_API) { SLIDER_API.step(diff > 0 ? 1 : -1); SLIDER_API.start(); }
            }, { passive: true });
        }

        if (!document.body.dataset.sliderVisBound) {
            document.body.dataset.sliderVisBound = '1';
            document.addEventListener('visibilitychange', function () {
                if (SLIDER_TIMER) { document.hidden ? clearInterval(SLIDER_TIMER) : null; }
            });
        }

        start();
    }

    /* ---------------- nav ---------------- */
    function initNav() {
        var header = $('#header');
        var toggle = $('#menuToggle');
        var nav = $('#nav');

        function closeNav() {
            if (!nav) return;
            nav.classList.remove('is-open');
            toggle && toggle.classList.remove('is-active');
            toggle && toggle.setAttribute('aria-expanded', 'false');
            header && header.classList.remove('is-open');
            document.body.style.overflow = '';
        }

        if (toggle && nav) {
            toggle.addEventListener('click', function () {
                var open = nav.classList.toggle('is-open');
                toggle.classList.toggle('is-active', open);
                toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
                header.classList.toggle('is-open', open);
                document.body.style.overflow = open ? 'hidden' : '';
            });
            $$('.nav-link, .nav-mobile-link', nav).forEach(function (link) {
                link.addEventListener('click', closeNav);
            });
            window.addEventListener('resize', function () {
                if (window.innerWidth > 900) closeNav();
            });
        }

        function onScroll() {
            if (header) header.classList.toggle('is-scrolled', window.scrollY > 24);
        }
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();

        /* active section */
        var sections = $$('main section[id]');
        var links = $$('.nav-link');
        if (!sections.length || !('IntersectionObserver' in window)) return;

        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                var id = entry.target.getAttribute('id');
                links.forEach(function (link) {
                    link.classList.toggle('is-active', link.getAttribute('href') === '#' + id);
                });
            });
        }, { rootMargin: '-45% 0px -50% 0px' });
        sections.forEach(function (section) { observer.observe(section); });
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
            if (document.hidden || document.body.classList.contains('storefront-ready')) return;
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
        renderHero();
        renderStats();
        renderMaterials();
        renderCraft();
        renderPricing();
        renderCollections();
        renderCategories();
        renderPortfolio();
        renderWhy();
        renderProcess();
        renderCta();
        renderContactSection();
        renderFooter();
        renderPopup();
        applyI18n();
        if (!DRAFT_PREVIEW) renderLangSwitch();
        fillCountries();
        initSlider();
        initLeadModal();
        initLeadForm();
        initContactForm();
        revealize();
    }

    /* ---------------- admin visual editor bridge ---------------- */
    function previewStyle() {
        var css =
            '.tsj-edit-handle{position:absolute;top:6px;right:6px;z-index:9998;display:inline-flex;align-items:center;gap:5px;' +
            'min-height:36px;padding:6px 12px;border-radius:999px;background:#2A2724;color:#fff;font:600 12px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;' +
            'box-shadow:0 4px 16px rgba(0,0,0,.28);cursor:pointer;opacity:.92;border:1px solid rgba(255,255,255,.25)}' +
            '.hero>.tsj-edit-handle{top:112px;right:12px}.site-header>.tsj-edit-handle{top:auto;bottom:-34px;right:12px}' +
            '.site-header.is-scrolled>.tsj-edit-handle{display:none}' +
            '.lead-modal-card>.tsj-edit-handle{right:58px}.tsj-edit-handle:focus-visible{outline:2px solid #C4A882;outline-offset:2px}' +
            '.tsj-edit-handle:hover{background:var(--brand,#8B7355);opacity:1}' +
            '.tsj-block-outline{outline:2px dashed #C4A882!important;outline-offset:-2px;cursor:default}' +
            '.tsj-preview-banner{position:fixed;top:0;left:0;right:0;z-index:10000;display:flex;align-items:center;justify-content:center;gap:8px;' +
            'min-height:31px;padding:7px 12px;background:#2A2724;color:#F3EDE4;font:600 12px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;' +
            'box-shadow:0 2px 12px rgba(0,0,0,.25)}';
        var s = document.createElement('style');
        s.id = 'tsjPreviewStyle';
        s.textContent = css;
        document.head.appendChild(s);
    }

    function scrollToBlock(key) {
        var target = null;
        var block = EDIT_BLOCKS.find(function (item) { return item.key === key; });
        target = block ? $(block.sel) : document.getElementById(key);
        if (!target) return;
        var y = target.getBoundingClientRect().top + window.pageYOffset - 12;
        window.scrollTo({ top: y, behavior: 'smooth' });
        $$('.tsj-block-outline').forEach(function (el) { el.classList.remove('tsj-block-outline'); });
        target.classList.add('tsj-block-outline');
        setTimeout(function () { target.classList.remove('tsj-block-outline'); }, 1800);
    }

    function injectEditHandles() {
        if (window.__tsjHandlesInjected) return;
        window.__tsjHandlesInjected = true;
        EDIT_BLOCKS.forEach(function (b) {
            var el = $(b.sel);
            if (!el) return;
            if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'tsj-edit-handle';
            btn.setAttribute('data-block', b.key);
            btn.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> 编辑' + b.label;
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                try { parent.postMessage({ source: 'tsj-preview', type: 'edit', block: b.key }, location.origin); } catch (err) { /* ignore */ }
            });
            el.appendChild(btn);
        });
    }

    function initPreviewBridge() {
        if (!PREVIEW_MODE) return;
        if (DRAFT_PREVIEW) {
            document.addEventListener('submit', function (event) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }, true);
            document.addEventListener('click', function (event) {
                var link = event.target.closest('a[href]');
                if (link && !link.getAttribute('href').startsWith('#')) event.preventDefault();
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
                SITE = mergeTranslations(MASTER, OVERLAY || {});
                window.TSJ_SITE = SITE;
                render();
                if (d.block) scrollToBlock(d.block);
                if (DRAFT_PREVIEW) parent.postMessage({ source: 'tsj-preview', type: 'applied', reviewId: d.reviewId }, location.origin);
            } else if (d.type === 'focus' && d.block) {
                scrollToBlock(d.block);
            }
        });
    }

    function boot(master) {
        MASTER = master;
        SOURCE_LANG = (MASTER.i18n && MASTER.i18n.source) || 'en';
        LANG = DRAFT_PREVIEW ? SOURCE_LANG : resolveLang();
        applyLangAttributes();
        var applyOverlay = function (over) {
            OVERLAY = over;
            SITE = mergeTranslations(MASTER, OVERLAY);
            window.TSJ_SITE = SITE;
            render();
            if (PREVIEW_MODE) {
                if (!DRAFT_PREVIEW) {
                    var banner = document.createElement('div');
                    banner.className = 'tsj-preview-banner';
                    banner.innerHTML = '<i class="fa-solid fa-eye"></i> 草稿预览中';
                    document.body.appendChild(banner);
                    document.body.style.paddingTop = '38px';
                }
                previewStyle();
                if (EDIT_PREVIEW || !DRAFT_PREVIEW) injectEditHandles();
                try { parent.postMessage({ source: 'tsj-preview', type: 'ready', reviewId: REVIEW_ID }, location.origin); } catch (err) { /* ignore */ }
            }
        };
        if (PREVIEW_MODE) return Promise.resolve().then(function () { applyOverlay({}); });
        return loadOverlay(LANG).then(applyOverlay);
    }

    function load() {
        fetch(CONFIG_URL + '?v=' + Date.now(), { cache: 'no-store' })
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

    document.addEventListener('DOMContentLoaded', function () {
        trackAnalytics('views');
        initNav();
        initPreviewBridge();
        load();
    });
})();
