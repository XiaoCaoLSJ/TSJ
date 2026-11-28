/**
 * TSJ Admin — static content manager
 * Password gate + GitHub Contents API publishing (data/site.json).
 */
(function () {
    'use strict';

    /* ------------------------------------------------------------------
     * Config
     * ---------------------------------------------------------------- */
    var AUTH_USER = 'TSJ_DSG';
    var AUTH_HASH = '67fcf002f94c0c816c6f8bef5e0b9b6b33c971b7b4db8d1beb1b7ac9c82eee65';
    var AUTH_PLAIN_B64 = 'MjAyN2ZvcnR1bmUh';

    var SESSION_KEY = 'tsj_admin_session';
    var TOKEN_KEY = 'tsj_admin_fixed_token';
    var SESSION_HOURS = 12;

    var SITE_PATH = 'data/site.json';
    var UPLOAD_DIR = 'assets/uploads';

    var GITHUB_PUBLISH = Object.freeze({
        owner: 'XiaoCaoLSJ',
        repo: 'TSJ',
        branch: 'main'
    });

    var SECTIONS = [
        { key: 'meta', label: '网站标题与简介', icon: 'fa-solid fa-circle-info' },
        { key: 'brand', label: '品牌标识', icon: 'fa-solid fa-tag' },
        { key: 'contact', label: '联系方式', icon: 'fa-solid fa-address-book' },
        { key: 'leadSettings', label: '询盘接收', icon: 'fa-solid fa-envelope-open-text' },
        { key: 'i18n', label: '多语言', icon: 'fa-solid fa-language' },
        { key: 'popup', label: '询盘弹窗', icon: 'fa-solid fa-window-restore' },
        { key: 'hero', label: '首页轮播', icon: 'fa-solid fa-images' },
        { key: 'stats', label: '数据统计', icon: 'fa-solid fa-chart-simple' },
        { key: 'materials', label: '板材质量', icon: 'fa-solid fa-layer-group' },
        { key: 'craft', label: '做工细节', icon: 'fa-solid fa-ruler-combined' },
        { key: 'pricing', label: '价格优势', icon: 'fa-solid fa-tags' },
        { key: 'collections', label: '系列展示', icon: 'fa-solid fa-couch' },
        { key: 'categories', label: '产品分类', icon: 'fa-solid fa-border-all' },
        { key: 'portfolio', label: '案例展示', icon: 'fa-solid fa-camera-retro' },
        { key: 'why', label: '我们的优势', icon: 'fa-solid fa-award' },
        { key: 'process', label: '服务流程', icon: 'fa-solid fa-list-ol' },
        { key: 'cta', label: '底部引导横幅', icon: 'fa-solid fa-bullhorn' },
        { key: 'contactSection', label: '联系区与表单文案', icon: 'fa-solid fa-comments' },
        { key: 'footer', label: '页脚', icon: 'fa-solid fa-shoe-prints' }
    ];

    var MODULE_GROUPS = [
        { label: '首页内容', keys: ['brand', 'hero', 'stats', 'materials', 'craft', 'pricing', 'collections', 'categories', 'portfolio', 'why', 'process', 'cta', 'footer'] },
        { label: '联系与询盘', keys: ['contactSection', 'contact', 'popup'] }
    ];
    var SETTINGS_KEYS = ['leadSettings', 'i18n', 'meta'];

    var PREVIEW_MODULES = {
        header: { label: '顶部导航', keys: ['brand', 'contact'] },
        hero: { label: '首页轮播', keys: ['hero'] },
        stats: { label: '数据统计', keys: ['stats'] },
        materials: { label: '板材质量', keys: ['materials'] },
        craft: { label: '做工细节', keys: ['craft'] },
        pricing: { label: '价格优势', keys: ['pricing'] },
        collections: { label: '系列展示', keys: ['collections'] },
        categories: { label: '产品分类', keys: ['categories'] },
        portfolio: { label: '案例展示', keys: ['portfolio'] },
        why: { label: '我们的优势', keys: ['why'] },
        process: { label: '服务流程', keys: ['process'] },
        cta: { label: '底部引导横幅', keys: ['cta'] },
        contact: { label: '联系区与表单', keys: ['contactSection', 'contact'] },
        footer: { label: '页脚', keys: ['footer'] },
        popup: { label: '询盘弹窗', keys: ['popup'] }
    };

    var MODULE_HELP = {
        hero: '点击任意轮播项，展开编辑首页大图、标题和按钮。',
        stats: '修改轮播图下方展示的工厂规模与经验数据。',
        materials: '编辑板材卖点、规格和认证。',
        craft: '编辑工艺数据、细节说明和配图。',
        pricing: '编辑价格对比、定价说明和备注。',
        collections: '管理首页推荐的产品系列。',
        categories: '调整首页展示的产品分类和简介。',
        portfolio: '管理客户案例的图片、地点和项目说明。',
        why: '编辑选择 TSJ 的理由和相关配图。',
        process: '按顺序编辑从咨询到交付的服务步骤。',
        cta: '编辑联系区上方的横幅和按钮。',
        contactSection: '编辑首页联系区和询盘表单的标题与说明。',
        footer: '编辑页面底部的品牌简介和版权信息。',
        contact: '修改官网各处共用的电话、邮箱、地址和 WhatsApp。',
        popup: '设置询盘弹窗何时出现，以及访客看到的内容。',
        leadSettings: '设置网站询盘的接收邮箱和提交提示。',
        brand: '修改网站显示的品牌名称、标志字母和标语。',
        meta: '修改浏览器标签页标题和搜索结果摘要。',
        i18n: '官网默认显示英文。中文文案发布后，可以在这里生成译文草稿、审核和发布。'
    };

    var LABELS = {
        ui: '按钮与提示文字', meta: '基础信息', hero: '首屏内容', materials: '板材内容', craft: '做工内容',
        pricing: '价格内容', collections: '系列内容', categories: '产品分类内容',
        portfolio: '案例内容', why: '优势内容', process: '流程内容', cta: '底部引导横幅',
        contactSection: '联系板块', footer: '页脚信息', brand: '品牌信息',
        contact: '联系方式', leadSettings: '线索接收设置', popup: '弹窗设置',
        stats: '数据统计',
        title: '标题', titleAccent: '标题中的斜体文字', description: '描述', desc: '描述',
        eyebrow: '小标题', subtitle: '副标题', image: '图片', images: '图片',
        cards: '卡片', items: '条目', steps: '步骤', rows: '价格行', bullets: '要点',
        note: '备注', badges: '认证标签', specs: '规格表', label: '名称', value: '数值',
        slides: '轮播图', mark: 'Logo 字母', name: '名称', tagline: '标语',
        email: '邮箱', phone: '电话', whatsapp: 'WhatsApp 号码（纯数字）',
        address: '地址', hours: '服务时间',
        recipientEmail: '接收线索的邮箱', provider: '发送方式',
        webhookUrl: 'Webhook 地址', emailjsServiceId: 'EmailJS Service ID',
        emailjsTemplateId: 'EmailJS Template ID', emailjsPublicKey: 'EmailJS Public Key',
        web3formsKey: 'Web3Forms Access Key',
        successMessage: '提交成功提示', errorMessage: '发送失败提示',
        enabled: '启用弹窗', delaySeconds: '延迟秒数', frequency: '显示频率',
        badge: '角标文字', submitText: '按钮文字',
        successTitle: '成功标题', successDesc: '成功描述',
        icon: '图标类名', ctaTitle: '引导区标题', ctaDesc: '引导区说明', ctaButton: '引导按钮文字',
        columnA: '对比列 1（零售）', columnB: '对比列 2（我们）',
        retail: '零售价', tsj: '我们的价格', save: '节省', item: '项目',
        location: '地区', units: '数量', about: '简介', copyright: '版权信息',
        updatedAt: '更新时间', formTitle: '表单标题', formDesc: '表单描述',
        tag: '标签', link: '链接', points: '亮点数据', details: '细节列表',
        badgeValue: '角标数值', badgeText: '角标文字', button: '按钮文字',
        emailButton: '邮件按钮文字', primaryText: '按钮 1 文字', primaryHref: '按钮 1 链接',
        secondaryText: '按钮 2 文字', secondaryHref: '按钮 2 链接'
    };

    var SELECTS = {
        provider: [
            ['formsubmit', 'FormSubmit（免注册，推荐）'],
            ['emailjs', 'EmailJS（需 Service/Template/Key）'],
            ['web3forms', 'Web3Forms（需 Access Key）'],
            ['webhook', '自定义 Webhook'],
            ['none', '关闭（不发送）']
        ],
        frequency: [
            ['session', '每个会话一次'],
            ['week', '每 7 天一次'],
            ['always', '每次访问都弹']
        ]
    };

    /* ------------------------------------------------------------------
     * State
     * ---------------------------------------------------------------- */
    var state = {
        config: null,
        sha: null,
        view: 'hero',
        mode: 'module',
        moduleView: 'hero',
        editorMode: 'module',
        settingsView: 'leadSettings',
        reviewSequence: 0,
        baseline: null,
        loading: false,
        publishing: false,
        publishError: '',
        conflict: false,
        openRows: new Set(),
        arrayTemplates: new Map(),
        token: '',
        i18n: {},
        editLang: '',
        translationDirty: new Set(),
        dirty: false,
        remoteOk: false,
        lastSaved: null
    };

    /* ------------------------------------------------------------------
     * Helpers
     * ---------------------------------------------------------------- */
    function $(sel, root) { return (root || document).querySelector(sel); }
    function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function toB64(str) {
        var bytes = new TextEncoder().encode(str);
        var bin = '';
        for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin);
    }

    function fromB64(str) {
        var bin = atob(String(str).replace(/\s/g, ''));
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder().decode(bytes);
    }

    function labelFor(key) {
        if (LABELS[key]) return LABELS[key];
        return String(key).replace(/([A-Z])/g, ' $1').replace(/^./, function (c) { return c.toUpperCase(); });
    }

    function getAt(path) {
        var cur = state.config;
        for (var i = 0; i < path.length; i++) {
            if (cur == null) return undefined;
            cur = cur[path[i]];
        }
        return cur;
    }

    function setAt(path, value) {
        var cur = state.config;
        for (var i = 0; i < path.length - 1; i++) cur = cur[path[i]];
        cur[path[path.length - 1]] = value;
    }

    function toast(message, type) {
        var wrap = $('#moduleDialog').open ? $('#moduleToast') : $('#toastWrap');
        if (!wrap) return;
        var el = document.createElement('div');
        el.className = 'toast' + (type ? ' ' + type : '');
        el.textContent = message;
        wrap.appendChild(el);
        setTimeout(function () { el.remove(); }, 4200);
    }

    function blankLike(obj) {
        if (Array.isArray(obj)) return obj.length ? [blankLike(obj[0])] : [];
        if (obj && typeof obj === 'object') {
            var out = {};
            Object.keys(obj).forEach(function (k) { out[k] = blankLike(obj[k]); });
            return out;
        }
        if (typeof obj === 'number') return 0;
        if (typeof obj === 'boolean') return false;
        return '';
    }

    /* ------------------------------------------------------------------
     * Auth
     * ---------------------------------------------------------------- */
    function sha256Hex(text) {
        if (!window.crypto || !window.crypto.subtle) return Promise.resolve(null);
        return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
            .then(function (buf) {
                return Array.prototype.map.call(new Uint8Array(buf), function (b) {
                    return ('00' + b.toString(16)).slice(-2);
                }).join('');
            })
            .catch(function () { return null; });
    }

    function b64ToBytes(b64) {
        var bin = atob(b64);
        var out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    function deriveKey(password, saltBytes, iterations) {
        var subtle = window.crypto && window.crypto.subtle;
        if (!subtle) return Promise.resolve(null);
        return subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
            .then(function (base) {
                return subtle.deriveKey({
                    name: 'PBKDF2',
                    salt: saltBytes,
                    iterations: iterations || 240000,
                    hash: 'SHA-256'
                }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
            })
            .catch(function () { return null; });
    }

    function vaultUnlock(password) {
        var v = window.TSJ_VAULT;
        var subtle = window.crypto && window.crypto.subtle;
        if (!v || !v.ct || !subtle) return Promise.resolve('');
        return deriveKey(password, b64ToBytes(v.salt), v.iter).then(function (key) {
            if (!key) return '';
            return subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(v.iv) }, key, b64ToBytes(v.ct))
                .then(function (buf) { return new TextDecoder().decode(buf); })
                .catch(function () { return ''; });
        });
    }

    function cachedToken() {
        try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
    }

    function unlockBuiltinToken(password) {
        if (!password) {
            state.token = cachedToken();
            return Promise.resolve();
        }
        return vaultUnlock(password).then(function (token) {
            state.token = token;
            if (token) {
                try { sessionStorage.setItem(TOKEN_KEY, token); } catch (e) { /* ignore */ }
            }
        });
    }

    function sessionValid() {
        try {
            var raw = localStorage.getItem(SESSION_KEY);
            if (!raw) return false;
            var data = JSON.parse(raw);
            return data && data.exp > Date.now();
        } catch (e) { return false; }
    }

    function startSession() {
        localStorage.setItem(SESSION_KEY, JSON.stringify({
            user: AUTH_USER,
            exp: Date.now() + SESSION_HOURS * 3600 * 1000
        }));
    }

    function initLogin() {
        var form = $('#loginForm');
        var error = $('#loginError');
        if (location.protocol === 'file:') {
            $$('label, button[type="submit"], .login-hint', form).forEach(function (item) { item.hidden = true; });
            error.textContent = '当前是直接打开的本地文件。请通过本地预览地址打开后台，浏览器才能读取网站内容。';
            $('#localPreviewLink').hidden = false;
            return;
        }

        if (sessionValid() && (cachedToken() || !window.TSJ_VAULT)) { showApp(); return; }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            error.textContent = '';
            var user = $('#loginUser').value.trim();
            var pass = $('#loginPass').value;

            if (user !== AUTH_USER) {
                error.textContent = '账号或密码错误。';
                return;
            }

            sha256Hex(pass).then(function (hash) {
                var ok = hash ? hash === AUTH_HASH : pass === atob(AUTH_PLAIN_B64);
                if (!ok) {
                    error.textContent = '账号或密码错误。';
                    return;
                }
                startSession();
                showApp(pass);
            });
        });
    }

    /* ------------------------------------------------------------------
     * Boot
     * ---------------------------------------------------------------- */
    function showApp(password) {
        $('#loginView').hidden = true;
        $('#appView').hidden = false;
        renderSectionMenu();
        bindTopbar();
        unlockBuiltinToken(password).then(loadConfig);
    }

    function bindTopbar() {
        $('#saveBtn').addEventListener('click', save);
        $('#reviewBtn').addEventListener('click', function () { openReview(); });
        $('#reloadBtn').addEventListener('click', function () {
            if (state.loading || state.publishing || state.syncing) return;
            if (hasEdits() && !confirm('重新读取会清除本页尚未发布的修改。确定继续吗？')) return;
            loadConfig();
        });
        $('#logoutBtn').addEventListener('click', function () {
            if (state.publishing || state.syncing) return;
            if (hasEdits() && !confirm('退出登录会清除本页尚未发布的修改。确定继续吗？')) return;
            state.dirty = false;
            state.translationDirty.clear();
            localStorage.removeItem(SESSION_KEY);
            try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
            location.reload();
        });
        var nav = $('#sectionNav');
        [nav, $('#settingsNav')].forEach(function (menu) {
            menu.addEventListener('click', function (event) {
                var button = event.target.closest('[data-view]');
                if (button) setView(button.dataset.view);
            });
        });
        [['#previousSection', -1], ['#nextSection', 1]].forEach(function (item) {
            $(item[0]).addEventListener('click', function () {
                nav.scrollBy({ left: nav.clientWidth * .75 * item[1], behavior: 'auto' });
            });
        });
        nav.addEventListener('scroll', updateSectionArrows, { passive: true });
        new ResizeObserver(updateSectionArrows).observe(nav);
        bindDraftPreview();
    }

    function hasEdits() {
        return state.dirty || state.translationDirty.size > 0;
    }

    function putFile(path, text, message) {
        var branch = GITHUB_PUBLISH.branch;
        return fetch(ghUrl(path) + '?ref=' + encodeURIComponent(branch) + '&t=' + Date.now(), {
            headers: ghHeaders(),
            cache: 'no-store'
        }).then(function (res) {
            return res.ok ? res.json() : null;
        }).then(function (data) {
            var body = { message: message, content: toB64(text), branch: branch };
            if (data && data.sha) body.sha = data.sha;
            return fetch(ghUrl(path), {
                method: 'PUT',
                headers: ghHeaders(),
                body: JSON.stringify(body)
            }).then(function (res) {
                return res.json().then(function (out) {
                    if (!res.ok) {
                        var err = new Error(out.message || ('HTTP ' + res.status));
                        err.status = res.status;
                        throw err;
                    }
                    return out;
                });
            });
        });
    }

    function renderSectionMenu() {
        var settings = state.mode === 'settings';
        var keys = settings ? SETTINGS_KEYS : MODULE_GROUPS.flatMap(function (group) { return group.keys; });
        var nav = $(settings ? '#settingsNav' : '#sectionNav');
        nav.innerHTML = keys.filter(function (key) {
            return !state.config || key === 'i18n' || Object.hasOwn(state.config, key);
        }).map(function (key) {
            var section = SECTIONS.find(function (item) { return item.key === key; });
            return '<button type="button" data-view="' + esc(key) + '">' + esc(section.label) + '</button>';
        }).join('');
        if (!settings) updateSectionArrows();
    }

    function updateSectionArrows() {
        var nav = $('#sectionNav');
        var max = nav.scrollWidth - nav.clientWidth;
        $('#previousSection').disabled = nav.scrollLeft < 1;
        $('#nextSection').disabled = nav.scrollLeft >= max - 1;
    }

    function setView(view, focusHeading) {
        var mode = MODULE_GROUPS.some(function (group) { return group.keys.includes(view); }) ? 'module' : 'settings';
        var translationStep = state.mode === 'translation' && view === 'i18n';
        if (state.mode !== mode && !translationStep) {
            setEditMode(mode, focusHeading, view);
            return;
        }
        if (state.view !== view) state.openRows.clear();
        if (!translationStep) {
            if (mode === 'settings') state.settingsView = view;
            else state.moduleView = view;
        }
        state.view = view;
        $$('#sectionNav [data-view], #settingsNav [data-view]').forEach(function (button) {
            var active = button.dataset.view === view;
            button.classList.toggle('is-active', active);
            if (active) button.setAttribute('aria-current', 'page');
            else button.removeAttribute('aria-current');
        });
        renderPanel();
        updateSaveState();
        var selected = $('#sectionNav [aria-current="page"]');
        if (selected && state.mode === 'module') selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (focusHeading) $('#panelTitle').focus({ preventScroll: true });
        if (focusHeading || document.activeElement?.closest('#sectionNav, #settingsNav')) window.scrollTo(0, 0);
    }

    function postDraft(frame, config, review) {
        if (!frame.contentWindow) return;
        frame.contentWindow.postMessage({
            source: 'tsj-admin', type: 'previewConfig', config: config,
            reviewId: review && review.id, language: review && review.language, overlay: review && review.overlay
        }, location.origin);
    }

    function sendPreviewDraft() {
        if (state.editFrameReady) postDraft($('#editingFrame'), state.config);
    }

    function setEditMode(mode, focusHeading, view) {
        state.mode = mode;
        var page = mode === 'page';
        var editing = page || mode === 'module';
        if (editing) state.editorMode = mode;
        if (mode === 'settings') {
            $('#settingsModeBtn').setAttribute('aria-current', 'page');
            $('#editorHomeBtn').removeAttribute('aria-current');
        } else {
            $('#editorHomeBtn').setAttribute('aria-current', 'page');
            $('#settingsModeBtn').removeAttribute('aria-current');
        }
        $('#moduleModeBtn').setAttribute('aria-pressed', String(mode === 'module'));
        $('#pageModeBtn').setAttribute('aria-pressed', String(page));
        $('#modeBar').hidden = !editing;
        $('#sectionBar').hidden = mode !== 'module';
        $('#settingsMenu').hidden = mode !== 'settings';
        $('#moduleHeader').hidden = page;
        $('#panel').hidden = page;
        $('#pageWorkspace').hidden = !page;
        if (page) {
            var frame = $('#editingFrame');
            if (!frame.hasAttribute('src')) {
                $('#pageStatus').textContent = '正在载入可编辑官网…';
                frame.src = '../?preview=1&draft=1&edit=1';
            }
            sendPreviewDraft();
            updateSaveState();
            if (focusHeading) {
                window.scrollTo(0, 0);
                $('#pageModeTitle').focus({ preventScroll: true });
            }
        } else if (mode === 'translation') {
            setView('i18n', focusHeading);
        } else {
            renderSectionMenu();
            var preferred = view || (mode === 'settings' ? state.settingsView : state.moduleView);
            var buttons = $$(mode === 'settings' ? '#settingsNav [data-view]' : '#sectionNav [data-view]');
            var selected = buttons.find(function (item) { return item.dataset.view === preferred; }) || buttons[0];
            if (selected) setView(selected.dataset.view, focusHeading);
            else {
                $('#panelTitle').textContent = '官网内容';
                $('#panel').replaceChildren();
                updateSaveState();
            }
        }
    }

    function openReview(language) {
        if (!state.config || state.loading || state.uploading > 0 || state.publishing || state.syncing) return;
        if (language ? state.dirty || !state.translationDirty.has(language) : !state.dirty) return;
        var dialog = $('#previewDialog');
        var frame = $('#previewFrame');
        state.review = {
            id: ++state.reviewSequence,
            config: JSON.stringify(state.config),
            language: language,
            continueToTranslation: !language && langList().some(function (item) { return item.code !== sourceLang(); }) &&
                JSON.stringify(textPaths()) !== JSON.stringify(textPaths(JSON.parse(state.baseline))),
            overlay: language ? JSON.parse(i18nText(language)) : null,
            translation: language ? i18nText(language) : null
        };
        var name = langList().find(function (item) { return item.code === (language || sourceLang()); });
        var label = name ? name.label + ' · ' : '';
        state.review.label = label;
        $('#previewStatus').textContent = label + '正在载入整站预览…';
        $('#reviewMessage').textContent = !state.token
            ? '发布凭据未能解锁。当前草稿仍可预览。'
            : state.review.continueToTranslation ? '确认文案后提交发布，接下来生成并审核译文。' : '确认预览内容无误后，再发布。';
        frame.hidden = true;
        dialog.showModal();
        frame.src = '../?preview=1&draft=1&review=' + state.review.id;
        var review = state.review;
        review.timer = setTimeout(function () {
            if (state.review === review && !review.ready) $('#previewStatus').textContent = '暂时无法加载预览，请返回编辑后重试。';
        }, 12000);
        updateSaveState();
    }

    function reviewMatchesDraft() {
        var review = state.review;
        return review && review.ready && $('#previewDialog').open &&
            review.config === JSON.stringify(state.config) &&
            (review.language ? state.translationDirty.has(review.language) && review.translation === i18nText(review.language) : state.dirty);
    }

    function renderModuleDialog() {
        var body = $('#moduleDialogBody');
        var module = state.previewModule;
        body.replaceChildren();
        module.keys.forEach(function (key) {
            if (!Object.hasOwn(state.config, key)) return;
            if (module.keys.length > 1) {
                var heading = document.createElement('h3');
                heading.textContent = labelFor(key);
                body.appendChild(heading);
            }
            body.appendChild(buildNode(key, state.config[key], [key]));
        });
        if (!body.children.length) body.textContent = '此区域目前没有可编辑内容。';
        return body;
    }

    function bindDraftPreview() {
        var dialog = $('#previewDialog');
        var editor = $('#moduleDialog');
        var reviewFrame = $('#previewFrame');
        var editingFrame = $('#editingFrame');

        $('#editorHomeBtn').addEventListener('click', function () { setEditMode(state.editorMode, true); });
        $('#moduleModeBtn').addEventListener('click', function () { setEditMode('module', true); });
        $('#pageModeBtn').addEventListener('click', function () { setEditMode('page', true); });
        $('#settingsModeBtn').addEventListener('click', function () { setEditMode('settings', true); });
        $('#reviewBackup').addEventListener('click', downloadJson);
        dialog.addEventListener('cancel', function (event) {
            if (state.publishing) event.preventDefault();
        });
        dialog.addEventListener('close', function () {
            if (state.review) clearTimeout(state.review.timer);
            state.review = null;
            reviewFrame.removeAttribute('src');
            updateSaveState();
        });
        editor.addEventListener('cancel', function (event) {
            event.preventDefault();
            editor.close('cancel');
        });
        editor.addEventListener('close', function () {
            if (editor.returnValue !== 'apply') {
                Object.keys(state.moduleSnapshot).forEach(function (key) {
                    state.config[key] = state.moduleSnapshot[key];
                });
                touched();
            }
            state.previewModule = null;
            state.moduleSnapshot = null;
            $('#moduleDialogBody').replaceChildren();
            $('#moduleToast').replaceChildren();
            sendPreviewDraft();
        });
        [['#previewDevice', dialog], ['#pageDevice', $('#pageWorkspace')]].forEach(function (pair) {
            $(pair[0]).addEventListener('click', function () {
                this.setAttribute('aria-pressed', String(pair[1].classList.toggle('is-mobile')));
            });
        });
        window.addEventListener('message', function (event) {
            if (event.origin !== location.origin || !event.data || event.data.source !== 'tsj-preview') return;
            var message = event.data;
            if (event.source === reviewFrame.contentWindow && dialog.open && state.review) {
                var review = state.review;
                if (message.type === 'ready' && message.reviewId === String(review.id)) {
                    postDraft(reviewFrame, JSON.parse(review.config), review);
                } else if (message.type === 'applied' && message.reviewId === review.id) {
                    review.ready = true;
                    clearTimeout(review.timer);
                    reviewFrame.hidden = false;
                    $('#previewStatus').textContent = review.label + '整站预览已载入，可滚动查看各个区域。';
                    updateSaveState();
                }
                return;
            }
            if (event.source !== editingFrame.contentWindow) return;
            if (message.type === 'ready') {
                state.editFrameReady = true;
                sendPreviewDraft();
            } else if (message.type === 'applied') {
                editingFrame.hidden = false;
                $('#pageStatus').textContent = '点击官网区域上的「编辑」修改内容。';
            } else if (message.type === 'edit' && state.mode === 'page' && !dialog.open && !editor.open &&
                !state.loading && !state.publishing && !state.syncing) {
                if (!Object.hasOwn(PREVIEW_MODULES, message.block)) return;
                var module = PREVIEW_MODULES[message.block];
                state.previewModule = module;
                state.moduleSnapshot = {};
                module.keys.forEach(function (key) {
                    if (Object.hasOwn(state.config, key)) state.moduleSnapshot[key] = structuredClone(state.config[key]);
                });
                $('#moduleDialogTitle').textContent = '编辑' + module.label;
                $('#moduleDialogHelp').textContent = MODULE_HELP[module.keys[0]] || '';
                renderModuleDialog();
                editor.returnValue = 'cancel';
                editor.showModal();
                $('#moduleDialogTitle').focus();
            }
        });
    }

    /* ------------------------------------------------------------------
     * Data loading
     * ---------------------------------------------------------------- */
    function ghHeaders() {
        return {
            'Authorization': 'Bearer ' + state.token,
            'Accept': 'application/vnd.github+json',
            'Content-Type': 'application/json'
        };
    }

    function ghUrl(path) {
        return 'https://api.github.com/repos/' + GITHUB_PUBLISH.owner + '/' + GITHUB_PUBLISH.repo + '/contents/' + path;
    }

    function readRemoteConfig() {
        return fetch(ghUrl(SITE_PATH) + '?ref=' + encodeURIComponent(GITHUB_PUBLISH.branch) + '&t=' + Date.now(), {
            headers: ghHeaders(), cache: 'no-store'
        }).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        }).then(function (data) {
            return { config: JSON.parse(fromB64(data.content)), sha: data.sha };
        });
    }

    function loadConfig() {
        state.loading = true;
        state.loadFailed = false;
        updateSaveState();

        function readPublished() {
            return fetch('../data/site.json?v=' + Date.now(), { cache: 'no-store' }).then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            }).then(function (config) { return { config: config, sha: null }; });
        }

        var req = state.token ? readRemoteConfig().catch(readPublished) : readPublished();
        if (state.token && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
            req = req.then(function (remote) {
                if (!remote.sha || (remote.config.i18n && remote.config.i18n.source === 'zh')) return remote;
                return readPublished().catch(function () { return remote; });
            });
        }
        return req.then(function (result) {
            state.config = result.config;
            state.baseline = JSON.stringify(result.config);
            state.sha = result.sha;
            state.remoteOk = Boolean(result.sha);
            state.dirty = false;
            state.translationDirty.clear();
            state.editLang = '';
            state.openRows.clear();
            state.arrayTemplates.clear();
            state.publishError = '';
            state.conflict = false;
            state.lastSaved = null;
            state.i18n = {};
            loadI18nFiles().then(function () {
                if (state.view === 'i18n' && !state.editLang) renderPanel();
            });
            if (state.mode === 'page') sendPreviewDraft();
            else setEditMode(state.mode);
        }).catch(function (err) {
            console.error(err);
            state.publishError = err.message === 'HTTP 404'
                ? '找不到网站内容文件。请确认运行的是完整项目，包含 data/site.json。'
                : '暂时无法读取网站内容。请检查网络或预览服务，再重新读取。';
            state.loadFailed = true;
        }).finally(function () {
            state.loading = false;
            updateSaveState();
        });
    }

    function setStatus(type, text, action, handler) {
        var bar = $('#statusBar');
        var button = $('#statusAction');
        bar.hidden = !text;
        bar.className = 'status-bar status-bar--' + type;
        $('#statusText').textContent = text;
        button.hidden = !action;
        button.textContent = action || '';
        button.onclick = handler || null;
    }

    function updateSaveState() {
        var saveButton = $('#saveBtn');
        var reviewButton = $('#reviewBtn');
        var translation = state.mode === 'translation' || (state.mode === 'settings' && state.view === 'i18n');
        var busy = state.loading || state.publishing || state.syncing || state.uploading > 0;
        $('#publishBar').hidden = translation;
        $('#panel').inert = state.loading || state.publishing || Boolean(state.syncing);
        $('#pageModeBtn').disabled = !state.config || state.loading || state.publishing || Boolean(state.syncing);
        $('#reloadBtn').disabled = state.loading || state.publishing || Boolean(state.syncing);
        $('#logoutBtn').disabled = state.publishing || Boolean(state.syncing);
        reviewButton.disabled = !state.dirty || busy;
        saveButton.disabled = busy || !state.token || !reviewMatchesDraft() || (!state.review?.language && state.conflict);
        saveButton.textContent = state.publishing ? '正在发布…' :
            state.review?.continueToTranslation ? '发布并继续翻译' : '确认并发布';
        $('#closePreview').disabled = state.publishing;
        $('#reviewBackup').hidden = !state.conflict || Boolean(state.review?.language);

        $('#saveState').textContent = state.loading ? '正在读取内容…' : state.publishing ? '正在发布…' :
            state.dirty ? '有未发布的修改' : state.lastSaved ? '已提交发布' : state.config ? '没有待发布的修改' : '内容尚未载入';
        $('#saveHint').textContent = state.lastSaved && !state.dirty
            ? 'GitHub Pages 部署完成后，刷新官网即可看到更新。'
            : state.uploading > 0 ? '图片上传中，完成后即可预览审核。'
            : sourceLang() === 'zh' ? '请先预览整站草稿，审核后再发布。' : '预览审核通过后，即可发布各模块的修改。';

        if (state.loading) {
            setStatus('loading', '正在读取网站内容…');
        } else if (state.conflict) {
            setStatus('error', state.publishError, '下载草稿备份', downloadJson);
        } else if (state.publishError) {
            setStatus('error', state.publishError, state.loadFailed ? '重新读取' : '',
                state.loadFailed ? () => $('#reloadBtn').click() : null);
        } else if (state.config && !state.token) {
            setStatus('warn', '发布凭据未能解锁。可以继续编辑和预览草稿。', state.dirty ? '下载草稿备份' : '',
                state.dirty ? downloadJson : null);
        } else if (state.config && !state.remoteOk) {
            setStatus('warn', '当前显示本地内容。发布前会核对仓库版本。');
        } else {
            setStatus('', '');
        }
    }

    /* ------------------------------------------------------------------
     * Panel rendering
     * ---------------------------------------------------------------- */
    function renderPanel() {
        var panel = $('#panel');
        var title = $('#panelTitle');
        panel.innerHTML = '';

        var group = MODULE_GROUPS.find(function (item) { return item.keys.includes(state.view); });
        $('#panelCategory').textContent = state.mode === 'translation' ? '编辑网页' : state.mode === 'settings' ? '通用设置' : (group ? group.label : '官网内容');
        $('#panelSub').textContent = MODULE_HELP[state.view] || '';
        var section = SECTIONS.find(function (item) { return item.key === state.view; });
        title.textContent = state.mode === 'translation' ? '翻译与发布' : section ? section.label : labelFor(state.view);

        if (state.view === 'i18n') {
            renderI18n(panel);
            return;
        }

        if (!state.config || !(state.view in state.config)) {
            panel.innerHTML = '<div class="card"><p class="muted">该区块不存在，可能是数据尚未加载。</p></div>';
            return;
        }

        panel.appendChild(buildNode(state.view, state.config[state.view], [state.view]));

        if (state.view === 'leadSettings') {
            panel.appendChild(testCard());
        }

        requestAnimationFrame(function () {
            $$('#panel textarea').forEach(function (area) {
                area.style.height = 'auto';
                area.style.height = Math.min(area.scrollHeight + 2, 420) + 'px';
            });
        });
    }

    function buildNode(key, value, path) {
        if (Array.isArray(value)) return buildArray(key, value, path);
        if (value && typeof value === 'object') return buildGroup(key, value, path);
        return buildField(key, value, path);
    }

    function buildGroup(key, obj, path) {
        var card = document.createElement('section');
        card.className = 'card';

        if (path.length > 1) {
            var head = document.createElement('div');
            head.className = 'card-head';
            head.innerHTML = '<h3>' + esc(labelFor(key)) + '</h3>';
            card.appendChild(head);
        }

        var grid = document.createElement('div');
        grid.className = 'grid';
        Object.keys(obj).filter(function (k) {
            return path.length !== 1 || key !== 'meta' || k !== 'updatedAt';
        }).sort(function (a, b) {
            return Number(Array.isArray(obj[a])) - Number(Array.isArray(obj[b]));
        }).forEach(function (k) {
            var field = buildNode(k, obj[k], path.concat(k));
            if (key === 'leadSettings' && path.length === 1) {
                var fields = {
                    recipientEmail: ['formsubmit', 'emailjs', 'web3forms', 'webhook'], webhookUrl: ['webhook'],
                    emailjsServiceId: ['emailjs'], emailjsTemplateId: ['emailjs'], emailjsPublicKey: ['emailjs'],
                    web3formsKey: ['web3forms']
                };
                if (fields[k]) {
                    field.dataset.providers = fields[k].join(' ');
                    field.hidden = !fields[k].includes(obj.provider);
                }
            }
            grid.appendChild(field);
        });
        card.appendChild(grid);
        return card;
    }

    function buildArray(key, arr, path) {
        var card = document.createElement('section');
        card.className = 'card array-card';
        var pathKey = JSON.stringify(path);
        if (arr.length && !state.arrayTemplates.has(pathKey)) {
            state.arrayTemplates.set(pathKey, blankLike(arr[arr.length - 1]));
        }

        var head = document.createElement('div');
        head.className = 'card-head';
        head.innerHTML = '<h3>' + esc(labelFor(key)) + ' <span class="count">' + arr.length + ' 项</span></h3>';
        var addBtn = document.createElement('button');
        addBtn.className = 'btn btn-ghost btn-sm';
        addBtn.textContent = '＋ 新增一项';
        head.appendChild(addBtn);
        card.appendChild(head);

        var list = document.createElement('div');
        list.className = 'list';
        if (!arr.length) list.innerHTML = '<p class="muted">暂无内容。点击「新增一项」开始添加。</p>';

        function focusRow(index, selector) {
            var rowKey = JSON.stringify(path.concat(index));
            state.openRows.add(rowKey);
            touched();
            var container;
            if ($('#moduleDialog').open) container = renderModuleDialog();
            else {
                renderPanel();
                container = $('#panel');
            }
            var group = $$('.array-card', container).find(function (item) { return item.dataset.array === pathKey; });
            if (!group) return;
            var row = $$('.list-row', group.querySelector('.list')).find(function (item) { return item.dataset.row === rowKey; });
            var target = row && $(selector, row);
            if (!target || target.disabled) target = row && $('summary, input, textarea', row);
            (target || $('.card-head button', group)).focus();
        }

        card.dataset.array = pathKey;
        addBtn.addEventListener('click', function () {
            var template = state.arrayTemplates.get(pathKey);
            if (template === undefined) template = ['badges', 'details', 'bullets'].includes(key) ? '' : {};
            arr.push(blankLike(template));
            focusRow(arr.length - 1, 'input:not([type="file"]), textarea, select');
        });

        arr.forEach(function (item, index) {
            var rowKey = JSON.stringify(path.concat(index));
            var object = item && typeof item === 'object';
            var row = document.createElement(object ? 'details' : 'div');
            row.className = 'list-row';
            row.dataset.row = rowKey;
            if (object) {
                row.open = state.openRows.has(rowKey);
                var summary = document.createElement('summary');
                summary.textContent = (index + 1) + '. ' + (item.title || item.name || item.label || item.item || item.location || '内容项');
                row.appendChild(summary);
                row.addEventListener('toggle', function () {
                    if (!row.isConnected) return;
                    if (row.open) state.openRows.add(rowKey);
                    else state.openRows.delete(rowKey);
                });
            }

            var tools = document.createElement('div');
            tools.className = 'list-tools';
            tools.innerHTML =
                '<button class="icon-btn" data-act="up"' + (index === 0 ? ' disabled' : '') + '>上移</button>' +
                '<button class="icon-btn" data-act="down"' + (index === arr.length - 1 ? ' disabled' : '') + '>下移</button>' +
                '<button class="icon-btn icon-btn--danger" data-act="del">删除</button>';
            tools.addEventListener('click', function (e) {
                var btn = e.target.closest('button[data-act]');
                if (!btn || btn.disabled) return;
                var act = btn.dataset.act;
                if (act === 'del' && !confirm('删除「' + labelFor(key) + '」第 ' + (index + 1) + ' 项？发布后官网将移除此项。')) return;
                var removed = arr.splice(index, 1)[0];
                var next = act === 'up' ? index - 1 : act === 'down' ? index + 1 : Math.min(index, arr.length - 1);
                if (act !== 'del') arr.splice(next, 0, removed);
                focusRow(next, act === 'del' ? 'summary, input' : '[data-act="' + act + '"]');
            });
            if (object) {
                var body = document.createElement('div');
                body.className = 'grid list-fields';
                Object.keys(item).forEach(function (k) {
                    body.appendChild(buildNode(k, item[k], path.concat(index, k)));
                });
                body.addEventListener('input', function () {
                    summary.textContent = (index + 1) + '. ' + (item.title || item.name || item.label || item.item || item.location || '内容项');
                });
                row.appendChild(body);
            } else {
                row.appendChild(buildField(labelFor(key) + ' ' + (index + 1), item, path.concat(index)));
            }
            row.appendChild(tools);
            list.appendChild(row);
        });

        card.appendChild(list);
        return card;
    }

    function resolveImage(url) {
        if (!url) return '';
        if (/^(https?:|data:|\/)/.test(url)) return url;
        return '../' + url;
    }

    function isImageKey(key) {
        return /(^|_)(image|images|img|logo|photo|banner)$/i.test(key) || /Image$/.test(key);
    }

    function isLongText(key, value) {
        if (typeof value !== 'string') return false;
        if (/^(desc|description|about|message|note|notes|errorMessage|successMessage|successDesc|subtitle)$/.test(key)) return true;
        return value.length > 90;
    }

    var fieldId = 0;

    function buildField(key, value, path) {
        var wrap = document.createElement('div');
        var id = 'field-' + (++fieldId);
        wrap.className = 'fld';

        if (typeof value === 'boolean') {
            wrap.className = 'fld fld--switch';
            var sw = document.createElement('input');
            sw.type = 'checkbox';
            sw.id = id;
            sw.checked = !!value;
            sw.addEventListener('change', function () { setAt(path, sw.checked); touched(); });
            var txt = document.createElement('label');
            txt.htmlFor = id;
            txt.textContent = labelFor(key);
            wrap.appendChild(sw);
            wrap.appendChild(txt);
            return wrap;
        }

        var label = document.createElement('label');
        label.htmlFor = id;
        label.className = 'lbl';
        label.textContent = labelFor(key);
        wrap.appendChild(label);

        var control;

        if (SELECTS[key]) {
            control = document.createElement('select');
            SELECTS[key].forEach(function (opt) {
                var o = document.createElement('option');
                o.value = opt[0];
                o.textContent = opt[1];
                control.appendChild(o);
            });
            control.value = value == null ? '' : String(value);
            control.addEventListener('change', function () {
                setAt(path, control.value);
                if (key === 'provider') $$('[data-providers]', wrap.parentNode).forEach(function (field) {
                    field.hidden = !field.dataset.providers.split(' ').includes(control.value);
                });
                touched();
            });
        } else if (typeof value === 'number') {
            control = document.createElement('input');
            control.type = 'number';
            control.min = '0';
            control.step = '1';
            control.value = value;
            control.addEventListener('input', function () {
                setAt(path, control.value === '' ? 0 : Number(control.value));
                touched();
            });
        } else if (isImageKey(key)) {
            control = buildImageField(value, path, id);
        } else if (isLongText(key, value)) {
            control = document.createElement('textarea');
            control.rows = 3;
            control.value = value || '';
            control.addEventListener('input', function () {
                setAt(path, control.value);
                touched();
                control.style.height = 'auto';
                control.style.height = Math.min(control.scrollHeight + 2, 420) + 'px';
            });
        } else {
            control = document.createElement('input');
            control.type = 'text';
            control.value = value == null ? '' : value;
            if (key === 'icon') control.placeholder = '例如 fas fa-layer-group';
            control.addEventListener('input', function () { setAt(path, control.value); touched(); });
        }

        if (isImageKey(key) || control.tagName === 'TEXTAREA') wrap.classList.add('fld--wide');
        if (!control.id && control.tagName !== 'DIV') control.id = id;
        wrap.appendChild(control);
        return wrap;
    }

    function buildImageField(value, path, id) {
        var box = document.createElement('div');
        box.className = 'image-field';

        var thumb = document.createElement('div');
        thumb.className = 'image-thumb';
        thumb.innerHTML = value ? '<img src="' + esc(resolveImage(value)) + '" alt="">' : '<span>无图片</span>';

        var input = document.createElement('input');
        input.type = 'text';
        input.value = value || '';
        input.id = id;
        input.placeholder = '粘贴图片链接，或选择本地图片';
        input.addEventListener('input', function () {
            setAt(path, input.value);
            thumb.innerHTML = input.value ? '<img src="' + esc(resolveImage(input.value)) + '" alt="">' : '<span>无图片</span>';
            touched();
        });

        var actions = document.createElement('div');
        actions.className = 'image-actions';

        var fileLabel = document.createElement('button');
        fileLabel.type = 'button';
        fileLabel.className = 'btn btn-ghost btn-sm';
        fileLabel.innerHTML = '<i class="fa-solid fa-upload" aria-hidden="true"></i> 更换图片';
        var fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/*';
        fileInput.hidden = true;
        fileLabel.addEventListener('click', function () {
            if (!state.token) {
                toast('发布凭据未能解锁。可以填写已有图片链接。', 'error');
                return;
            }
            fileInput.click();
        });
        fileInput.addEventListener('change', function () {
            var file = fileInput.files && fileInput.files[0];
            if (!file) return;
            var container = getAt(path.slice(0, -1));
            var property = path[path.length - 1];
            var previousValue = container[property];
            var config = state.config;
            fileLabel.disabled = true;
            fileLabel.textContent = '正在上传…';
            state.uploading = (state.uploading || 0) + 1;
            updateSaveState();
            uploadImage(file).then(function (url) {
                if (state.config !== config ||
                    getAt(path.slice(0, -1)) !== container || container[property] !== previousValue) {
                    toast('图片已上传。原字段已变动，请重新选择图片。');
                    return;
                }
                container[property] = url;
                input.value = url;
                thumb.innerHTML = '<img src="' + esc(resolveImage(url)) + '" alt="">';
                touched();
                if (!input.isConnected) {
                    if ($('#moduleDialog').open && state.previewModule.keys.includes(path[0])) renderModuleDialog();
                    else if (state.view === path[0]) renderPanel();
                    if (!$('#moduleDialog').open) sendPreviewDraft();
                }
                toast('图片已加入草稿，发布后会显示在官网。', 'success');
            }).catch(function (err) {
                toast('上传失败：' + err.message, 'error');
            }).then(function () {
                state.uploading--;
                updateSaveState();
                fileLabel.disabled = false;
                fileLabel.textContent = '更换图片';
                fileInput.value = '';
            });
        });
        actions.appendChild(fileLabel);
        actions.appendChild(fileInput);

        var wrapRow = document.createElement('div');
        wrapRow.className = 'image-row';
        wrapRow.appendChild(input);
        wrapRow.appendChild(actions);
        box.appendChild(thumb);
        box.appendChild(wrapRow);
        return box;
    }

    function touched() {
        state.dirty = JSON.stringify(state.config) !== state.baseline;
        if (!state.conflict) state.publishError = '';
        updateSaveState();
    }

    /* ------------------------------------------------------------------
     * GitHub publish
     * ---------------------------------------------------------------- */
    function uploadImage(file) {
        var safeName = file.name.toLowerCase().replace(/[^a-z0-9.\-_]/g, '-');
        var path = UPLOAD_DIR + '/' + Date.now() + '-' + safeName;

        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () {
                var base64 = String(reader.result).split(',')[1];
                fetch(ghUrl(path), {
                    method: 'PUT',
                    headers: ghHeaders(),
                    body: JSON.stringify({
                        message: 'assets: upload ' + file.name,
                        content: base64,
                        branch: GITHUB_PUBLISH.branch
                    })
                }).then(function (res) {
                    return res.json().then(function (data) {
                        if (!res.ok) throw new Error(data.message || ('HTTP ' + res.status));
                        resolve(data.content.download_url);
                    });
                }).catch(reject);
            };
            reader.onerror = function () { reject(new Error('无法读取文件')); };
            reader.readAsDataURL(file);
        });
    }

    function save() {
        if (!reviewMatchesDraft() || state.uploading > 0 || state.syncing || state.loading || state.publishing) return;
        var review = state.review;
        if (!review.language && state.conflict) return;
        if (!state.token) return;

        state.publishing = true;
        state.publishError = '';
        $('#reviewMessage').textContent = '正在提交发布…';
        updateSaveState();

        if (review.language) {
            saveI18nFile(review.language).then(function () {
                state.translationDirty.delete(review.language);
                if (state.mode === 'translation') state.publishedLanguages.add(review.language);
                $('#previewDialog').close();
                renderPanel();
                toast('译文已提交发布，GitHub Pages 部署完成后，刷新官网即可看到更新。', 'success');
            }).catch(function () {
                $('#reviewMessage').textContent = '译文发布失败，草稿仍在，可以重试。';
            }).finally(function () {
                state.publishing = false;
                updateSaveState();
            });
            return;
        }

        var ready = state.sha ? Promise.resolve() : readRemoteConfig().then(function (result) {
            if (JSON.stringify(result.config) !== state.baseline) {
                var error = new Error('Content changed');
                error.status = 409;
                throw error;
            }
            state.sha = result.sha;
            state.remoteOk = true;
        });

        var published = Object.assign({}, state.config, {
            meta: Object.assign({}, state.config.meta, { updatedAt: new Date().toISOString().slice(0, 10) })
        });
        ready.then(function () {
            return putContent(SITE_PATH, JSON.stringify(published, null, 2) + '\n', 'content: update site data');
        }).then(function (data) {
            state.sha = data.content.sha;
            state.config.meta = published.meta;
            state.baseline = JSON.stringify(state.config);
            state.dirty = false;
            state.lastSaved = new Date();
            $('#previewDialog').close();
            if (review.continueToTranslation) {
                state.editLang = '';
                state.syncResult = '';
                state.publishedLanguages = new Set();
                setEditMode('translation', true);
            }
            toast('已提交发布，GitHub Pages 部署完成后，刷新官网即可看到更新。', 'success');
        }).catch(function (err) {
            console.error(err);
            state.conflict = err.status === 409;
            state.publishError = state.conflict
                ? '网站内容已由他人更新。请下载草稿备份，再用「通用设置」重新读取网站内容。'
                : '发布失败，草稿仍在。请稍后重试，或联系网站维护人员。';
            $('#reviewMessage').textContent = state.publishError;
        }).finally(function () {
            state.publishing = false;
            updateSaveState();
        });
    }

    function putContent(path, text, message) {
        var body = {
            message: message,
            content: toB64(text),
            branch: GITHUB_PUBLISH.branch
        };
        if (state.sha) body.sha = state.sha;

        return fetch(ghUrl(path), {
            method: 'PUT',
            headers: ghHeaders(),
            body: JSON.stringify(body)
        }).then(function (res) {
            return res.json().then(function (data) {
                if (!res.ok) {
                    var err = new Error(data.message || ('HTTP ' + res.status));
                    err.status = res.status;
                    throw err;
                }
                state.remoteOk = true;
                return data;
            });
        });
    }

    function downloadJson() {
        var blob = new Blob([JSON.stringify(state.config, null, 2) + '\n'], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'site.json';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    }

    /* ------------------------------------------------------------------
     * Test lead delivery
     * ---------------------------------------------------------------- */
    function testCard() {
        var card = document.createElement('section');
        card.className = 'card';
        card.innerHTML =
            '<div class="card-head"><h3>测试发送</h3></div>' +
            '<p class="muted">用当前配置发送一封测试线索。首次使用新的 FormSubmit 收件邮箱时，请在邮箱里点击激活链接，再测试是否收到线索。</p>' +
            '<div class="row-actions"><button class="btn btn-primary btn-sm" id="testSend">发送测试线索</button>' +
            '<span class="muted" id="testResult" role="status"></span></div>';

        $('#testSend', card).addEventListener('click', function () {
            var btn = this;
            var out = $('#testResult', card);
            btn.classList.add('is-loading');
            btn.disabled = true;
            out.textContent = '正在发送…';

            sendTest().then(function (msg) {
                out.textContent = msg;
                toast('测试发送成功', 'success');
            }).catch(function (err) {
                out.textContent = '失败：' + err.message;
                toast('测试发送失败：' + err.message, 'error');
            }).then(function () {
                btn.classList.remove('is-loading');
                btn.disabled = false;
            });
        });

        return card;
    }

    function sendTest() {
        var s = state.config.leadSettings || {};
        var provider = s.provider || 'formsubmit';
        var payload = {
            name: 'TSJ Test Lead',
            phone: '+1 555 000 0000',
            country: 'United States',
            region: 'Test City',
            email: s.recipientEmail || '',
            interest: 'Kitchen cabinetry',
            message: 'This is a test lead from the admin panel.',
            source: 'admin-test',
            page: location.href,
            submittedAt: new Date().toLocaleString('en-GB')
        };
        var subject = 'New cabinetry enquiry — TEST';

        if (provider === 'none') return Promise.reject(new Error('发送方式为「关闭」'));

        if (provider === 'formsubmit') {
            if (!s.recipientEmail) return Promise.reject(new Error('未配置接收邮箱'));
            return postJSON('https://formsubmit.co/ajax/' + encodeURIComponent(s.recipientEmail), {
                _subject: subject,
                _template: 'table',
                _captcha: 'false',
                Name: payload.name,
                Phone: payload.phone,
                Country: payload.country,
                Email: payload.email,
                Source: 'admin-test'
            }).then(function (res) {
                var ok = res.json && (res.json.success === true || res.json.success === 'true');
                if (res.json && res.json.success !== undefined && !ok) {
                    throw new Error((res.json.message || 'FormSubmit 拒绝了请求') + '（首次使用请先在邮箱点击激活链接）');
                }
                return '已发送到 ' + s.recipientEmail;
            });
        }

        if (provider === 'emailjs') {
            if (!s.emailjsServiceId || !s.emailjsTemplateId || !s.emailjsPublicKey) {
                return Promise.reject(new Error('EmailJS 参数不完整'));
            }
            return postJSON('https://api.emailjs.com/api/v1.0/email/send', {
                service_id: s.emailjsServiceId,
                template_id: s.emailjsTemplateId,
                user_id: s.emailjsPublicKey,
                template_params: {
                    to_email: s.recipientEmail,
                    subject: subject,
                    name: payload.name,
                    phone: payload.phone,
                    country: payload.country,
                    email: payload.email,
                    message: payload.message,
                    source: 'admin-test'
                }
            }).then(function () { return '已通过 EmailJS 发送'; });
        }

        if (provider === 'web3forms') {
            if (!s.web3formsKey) return Promise.reject(new Error('未配置 Web3Forms Key'));
            return postJSON('https://api.web3forms.com/submit', {
                access_key: s.web3formsKey,
                subject: subject,
                name: payload.name,
                email: s.recipientEmail || 'test@example.com',
                message: JSON.stringify(payload, null, 2)
            }).then(function () { return '已通过 Web3Forms 发送'; });
        }

        if (provider === 'webhook') {
            if (!s.webhookUrl) return Promise.reject(new Error('未配置 Webhook 地址'));
            return postJSON(s.webhookUrl, payload).then(function () { return 'Webhook 已接收'; });
        }

        return Promise.reject(new Error('未知的发送方式'));
    }

    function postJSON(url, body) {
        return fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify(body)
        }).then(function (res) {
            return res.text().then(function (text) {
                var json = null;
                try { json = JSON.parse(text); } catch (e) { /* ignore */ }
                if (!res.ok) throw new Error((json && json.message) || text || ('HTTP ' + res.status));
                return { json: json, text: text };
            });
        });
    }

    /* ------------------------------------------------------------------
     * Multi-language
     * ---------------------------------------------------------------- */
    var I18N_DIR = 'data/i18n/';

    function fnv(str) {
        var h = 0x811c9dc5;
        for (var i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 0x01000193) >>> 0;
        }
        var hex = h.toString(16);
        return '00000000'.slice(hex.length) + hex;
    }

    function langList() {
        var cfg = state.config && state.config.i18n;
        var list = (cfg && cfg.languages) || [];
        return list.length ? list : [{ code: 'en', label: 'English' }];
    }

    function sourceLang() {
        var cfg = state.config && state.config.i18n;
        return (cfg && cfg.source) || 'en';
    }

    var SKIP_I18N_KEYS = /^(_meta|i18n|icon|image|email|phone|whatsapp|code|mark|provider|frequency|retail|tsj|save|dir|recipientEmail|updatedAt|webhook|web3formsKey)$|(?:href|url|id|key)$/i;

    function collectText(node, keys, out) {
        if (Array.isArray(node)) {
            node.forEach(function (v, i) { collectText(v, keys.concat(i), out); });
            return;
        }
        if (node && typeof node === 'object') {
            Object.keys(node).forEach(function (k) {
                if (SKIP_I18N_KEYS.test(k)) return;
                collectText(node[k], keys.concat(k), out);
            });
            return;
        }
        if (typeof node === 'string' && node.trim() && node.trim().length > 1) {
            out.push({ keys: keys, text: node });
        }
    }

    function textPaths(config = state.config) {
        var out = [];
        collectText(config, [], out);
        return out;
    }

    function getDeep(obj, keys) {
        var cur = obj;
        for (var i = 0; i < keys.length; i++) {
            if (cur === null || cur === undefined) return undefined;
            cur = cur[keys[i]];
        }
        return cur;
    }

    function setDeep(obj, keys, value) {
        var cur = obj;
        for (var i = 0; i < keys.length - 1; i++) {
            var k = keys[i];
            if (cur[k] === undefined || cur[k] === null || typeof cur[k] !== 'object') {
                cur[k] = typeof keys[i + 1] === 'number' ? [] : {};
            }
            cur = cur[k];
        }
        cur[keys[keys.length - 1]] = value;
        return obj;
    }

    function translationEntry(code) {
        if (!state.i18n[code]) state.i18n[code] = { json: {}, sha: null };
        return state.i18n[code];
    }

    function loadI18nFiles() {
        var langs = langList().filter(function (l) { return l.code !== sourceLang(); });
        var remote = state.remoteOk;
        var entries = state.i18n;
        state.i18nLoading = true;
        return Promise.all(langs.map(function (l) {
            var path = I18N_DIR + l.code + '.json';
            var req;
            if (remote) {
                req = fetch(ghUrl(path) + '?ref=' + encodeURIComponent(GITHUB_PUBLISH.branch) + '&t=' + Date.now(), {
                    headers: ghHeaders(), cache: 'no-store'
                }).then(function (res) {
                    return res.ok ? res.json() : null;
                }).then(function (data) {
                    return { json: data ? JSON.parse(fromB64(data.content)) : {}, sha: data ? data.sha : null };
                });
            } else {
                req = fetch('../' + path + '?v=' + Date.now(), { cache: 'no-store' })
                    .then(function (res) { return res.ok ? res.json() : {}; })
                    .then(function (json) { return { json: json || {}, sha: null }; });
            }
            return req.catch(function () { return { json: {}, sha: null }; }).then(function (r) {
                entries[l.code] = { json: r.json, sha: r.sha };
            });
        })).then(function () { if (state.i18n === entries) state.i18nLoading = false; });
    }

    function i18nText(code) {
        return JSON.stringify(translationEntry(code).json, null, 2) + '\n';
    }

    function saveI18nFile(code) {
        var text = i18nText(code);
        if (!state.token) {
            return Promise.reject(new Error('发布凭据未能解锁，译文草稿仍在。'));
        }
        return putFile(I18N_DIR + code + '.json', text, 'content: update ' + code + ' translations');
    }

    function coverage(code) {
        var entry = state.i18n[code];
        if (!entry) return 0;
        var paths = textPaths();
        if (!paths.length) return 0;
        var done = 0;
        paths.forEach(function (item) {
            var v = getDeep(entry.json, item.keys);
            if (typeof v === 'string' && v.trim()) done++;
        });
        return Math.round((done / paths.length) * 100);
    }

    /* one request carries up to 20 strings (client=dict-chrome-ex returns an array) */
    function translateBatch(texts, tl) {
        var query = texts.map(function (t) { return '&q=' + encodeURIComponent(t); }).join('');
        var url = 'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=' +
            encodeURIComponent(sourceLang()) + '&tl=' + encodeURIComponent(tl) + query;
        return fetch(url).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        }).then(function (data) {
            if (!Array.isArray(data) || data.length !== texts.length) throw new Error('翻译服务返回格式异常');
            return data.map(function (v) { return String(Array.isArray(v) ? v[0] : v); });
        });
    }

    function syncTranslations(force, onProgress, target) {
        var langs = langList().filter(function (l) { return l.code !== sourceLang() && (!target || l.code === target); });
        var paths = textPaths();
        var stats = { done: 0, failed: 0 };

        function runLang(i) {
            if (i >= langs.length) return Promise.resolve(stats);
            var l = langs[i];
            var entry = translationEntry(l.code);
            var draft = structuredClone(entry.json);
            var auto = (draft._meta && draft._meta.auto) || {};
            var todo = [];
            var translated = 0;

            paths.forEach(function (item) {
                var p = item.keys.join('.');
                var cur = getDeep(entry.json, item.keys);
                var h = fnv(item.text);
                if (force || !cur || (auto[p] && auto[p] !== h)) todo.push({ item: item, p: p, h: h });
            });

            onProgress('正在翻译 ' + l.label + '（' + todo.length + ' 条）…');
            if (!todo.length) return runLang(i + 1);

            var idx = 0;
            function step() {
                if (idx >= todo.length) return Promise.resolve();
                var chunk = todo.slice(idx, idx + 20);
                idx += 20;
                return translateBatch(chunk.map(function (c) { return c.item.text; }), l.code)
                    .then(function (out) {
                        chunk.forEach(function (c, k) {
                            if (typeof out[k] !== 'string' || !out[k].trim()) {
                                stats.failed++;
                                return;
                            }
                            setDeep(draft, c.item.keys, out[k]);
                            auto[c.p] = c.h;
                            translated++;
                        });
                    })
                    .catch(function (err) {
                        console.warn('[i18n] batch failed', l.code, err);
                        stats.failed += chunk.length;
                    })
                    .then(function () {
                        onProgress('正在翻译 ' + l.label + '：' + Math.min(idx, todo.length) + ' / ' + todo.length);
                        return new Promise(function (r) { setTimeout(r, 200); }).then(step);
                    });
            }

            return step().then(function () {
                if (!translated) return;
                draft._meta = Object.assign({}, draft._meta, {
                    lang: l.code, source: sourceLang(), auto: auto, generatedAt: new Date().toISOString()
                });
                entry.json = draft;
                state.translationDirty.add(l.code);
                stats.done += translated;
            }).then(function () { return runLang(i + 1); });
        }

        return runLang(0);
    }

    function renderI18n(panel) {
        if (state.i18nLoading) {
            panel.innerHTML = '<div class="card"><p role="status">正在读取各语言的译文…</p></div>';
            return;
        }
        if (state.editLang) {
            renderI18nEditor(panel);
            return;
        }

        var source = sourceLang();
        var langs = langList();
        var publishingFlow = state.mode === 'translation';

        var card = document.createElement('section');
        card.className = 'card';
        var rows = langs.map(function (l) {
            var isSource = l.code === source;
            var pct = isSource ? 100 : coverage(l.code);
            var color = pct >= 95 ? '#2f7d4f' : (pct >= 60 ? '#a15c1f' : '#b3402f');
            return '<tr>' +
                '<td><b>' + esc(l.label) + '</b> <span class="chip">' + esc(l.code) + '</span>' +
                (isSource ? ' <span class="chip chip--brand">编辑母版</span>' : '') +
                (l.code === 'en' ? ' <span class="chip">官网默认</span>' : '') +
                (publishingFlow && state.publishedLanguages.has(l.code) && !state.translationDirty.has(l.code)
                    ? ' <span class="chip">已提交</span>' : '') + '</td>' +
                '<td style="color:' + color + ';font-weight:700">' + pct + '%</td>' +
                '<td>' + (isSource ? '<span class="muted">在「编辑网页」中修改</span>' :
                    '<div class="translation-actions"><button class="btn btn-ghost btn-sm" data-edit="' + esc(l.code) + '">编辑译文</button>' +
                    (state.translationDirty.has(l.code) ? '<button class="btn btn-primary btn-sm" data-review-lang="' + esc(l.code) + '"' +
                        (state.dirty ? ' disabled' : '') + '>预览并审核</button>' : '') + '</div>') + '</td>' +
                '</tr>';
        }).join('');

        card.innerHTML =
            '<div class="card-head"><h3>语言与译文覆盖率</h3></div>' +
            '<p class="muted">官网默认显示英文，访客可在右上角选择其他语言。点击「编辑译文」可以手动调整各语言文案。</p>' +
            '<table class="price-table" style="min-width:0"><thead><tr><th>语言</th><th style="width:90px">完成度</th><th>操作</th></tr></thead>' +
            '<tbody>' + rows + '</tbody></table>';

        panel.appendChild(card);
        $$('[data-edit]', card).forEach(function (btn) {
            btn.addEventListener('click', function () {
                state.editLang = btn.getAttribute('data-edit');
                renderPanel();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        });

        $$('[data-review-lang]', card).forEach(function (btn) {
            btn.addEventListener('click', function () { openReview(this.dataset.reviewLang); });
        });

        if (state.dirty) {
            var warning = document.createElement('p');
            warning.className = 'card';
            warning.textContent = '中文母版有未发布的修改。请先回到内容编辑，预览审核并发布母版。';
            panel.prepend(warning);
        }
        var syncCard = document.createElement('section');
        syncCard.className = 'card';
        syncCard.innerHTML =
            '<div class="card-head"><h3>一键更新译文</h3></div>' +
            '<p class="muted">只改母版（比如英文或中文），点下面的按钮，系统会把<b>新增或改动过的字段</b>自动翻译成草稿。生成后，请在对应语言行点击「预览并审核」。' +
            '已经人工改过的译文不会被覆盖。</p>' +
            '<div class="row-actions">' +
            (source !== 'en' && langs.some(function (lang) { return lang.code === 'en'; })
                ? '<button class="btn btn-primary btn-sm" data-sync="en">生成英文草稿</button>' : '') +
            '<button class="btn btn-ghost btn-sm" id="i18nSync" data-sync="">生成所有语言草稿</button>' +
            '<label class="check"><input type="checkbox" id="i18nForce"> 全部重译（会覆盖人工修改）</label>' +
            '</div>' +
            '<p class="hint" id="i18nProgress" role="status"></p>';

        panel.prepend(syncCard);
        if (publishingFlow) {
            var progress = document.createElement('section');
            progress.className = 'card translation-progress';
            progress.innerHTML = '<div><strong>母版已提交发布</strong>' +
                '<p class="muted">选择生成英文或所有语言草稿，再预览并发布译文。</p></div>' +
                '<button type="button" class="btn btn-ghost btn-sm">返回编辑网页</button>';
            $('button', progress).addEventListener('click', function () { setEditMode(state.editorMode, true); });
            panel.prepend(progress);
        }

        var buttons = $$('[data-sync]', syncCard);
        var note = $('#i18nProgress');
        buttons.forEach(function (button) { button.disabled = state.dirty || Boolean(state.syncing); });
        note.textContent = state.syncResult || '认证、尺寸和报价等重要译文可在「编辑译文」中人工校对。';
        syncCard.addEventListener('click', function (event) {
            var btn = event.target.closest('[data-sync]');
            if (!btn || btn.disabled) return;
            var force = $('#i18nForce').checked;
            var target = btn.dataset.sync;
            if (force && !confirm('确定要重新翻译所选语言？人工修改的译文会被覆盖。')) return;
            btn.disabled = true;
            btn.classList.add('is-loading');
            state.syncing = true;
            updateSaveState();
            note.textContent = '准备中…';
            var nextLanguage = '';
            syncTranslations(force, function (msg) { note.textContent = msg; }, target)
                .then(function (stats) {
                    state.syncResult = stats.failed
                        ? '已生成 ' + stats.done + ' 条草稿，另有 ' + stats.failed + ' 条失败，可重试。'
                        : stats.done ? '已生成 ' + stats.done + ' 条译文草稿。' : '译文已是最新。';
                    note.textContent = state.syncResult;
                    toast(state.syncResult, stats.failed ? 'error' : 'success');
                    if (publishingFlow && target && !stats.failed && state.translationDirty.has(target)) nextLanguage = target;
                })
                .catch(function (err) {
                    state.syncResult = '同步失败，请稍后重试。';
                    note.textContent = state.syncResult;
                    toast('同步失败：' + err.message, 'error');
                })
                .then(function () {
                    state.syncing = false;
                    updateSaveState();
                    if (state.view === 'i18n' && !state.editLang) renderPanel();
                    if (state.mode === 'translation' && nextLanguage) openReview(nextLanguage);
                });
        });
    }

    function renderI18nEditor(panel) {
        var code = state.editLang;
        var entry = translationEntry(code);
        var info = null;
        langList().forEach(function (l) { if (l.code === code) info = l; });
        var paths = textPaths();

        var head = document.createElement('section');
        head.className = 'card';
        head.innerHTML =
            '<div class="card-head"><h3>' + esc(info ? info.label : code) + ' 译文</h3>' +
            '<div><button class="btn btn-ghost btn-sm" id="i18nBack">返回语言列表</button></div></div>' +
            '<p class="muted">左侧是母版原文，右侧填写译文。留空时沿用母版。' +
            (state.dirty ? '请先预览并发布中文母版，再审核译文。' : '编辑完成后，先预览整站译文，再确认发布。') + '</p>' +
            '<div class="row-actions"><button class="btn btn-primary btn-sm" id="i18nSave">预览并审核</button>' +
            '<label class="check"><input type="checkbox" id="i18nOnlyEmpty"> 只看未翻译</label></div>';
        panel.appendChild(head);

        $('#i18nBack').addEventListener('click', function () {
            state.editLang = '';
            renderPanel();
        });

        var reviewButton = $('#i18nSave', head);
        reviewButton.disabled = state.dirty || !state.translationDirty.has(code);
        reviewButton.addEventListener('click', function () { openReview(code); });

        var list = document.createElement('section');
        list.className = 'card';
        panel.appendChild(list);

        function draw(onlyEmpty) {
            list.innerHTML = '';
            var groups = {};
            paths.forEach(function (item) {
                var top = String(item.keys[0]);
                var cur = getDeep(entry.json, item.keys) || '';
                if (onlyEmpty && typeof cur === 'string' && cur.trim()) return;
                groups[top] = groups[top] || [];
                groups[top].push({ item: item, cur: cur });
            });

            Object.keys(groups).forEach(function (top) {
                var block = document.createElement('div');
                block.className = 'i18n-block';
                var title = document.createElement('h4');
                title.textContent = labelFor(top);
                block.appendChild(title);

                groups[top].forEach(function (row) {
                    var wrap = document.createElement('div');
                    wrap.className = 'i18n-row';
                    var src = document.createElement('div');
                    src.className = 'i18n-src';
                    src.textContent = row.item.text;
                    var input = document.createElement(row.item.text.length > 70 ? 'textarea' : 'input');
                    if (input.tagName === 'TEXTAREA') input.rows = 2;
                    input.className = 'i18n-input';
                    input.value = typeof row.cur === 'string' ? row.cur : '';
                    input.placeholder = row.item.text;
                    input.setAttribute('aria-label', '译文：' + row.item.text);
                    input.addEventListener('input', function () {
                        state.translationDirty.add(code);
                        reviewButton.disabled = state.dirty;
                        setDeep(entry.json, row.item.keys, input.value);
                        var meta = entry.json._meta = entry.json._meta || {};
                        meta.lang = code;
                        meta.source = sourceLang();
                        if (meta.auto) delete meta.auto[row.item.keys.join('.')];
                    });
                    wrap.appendChild(src);
                    wrap.appendChild(input);
                    block.appendChild(wrap);
                });

                if (block.querySelector('.i18n-row')) list.appendChild(block);
            });
        }

        draw(false);

        $('#i18nOnlyEmpty').addEventListener('change', function () {
            draw(this.checked);
        });


    }

    /* ------------------------------------------------------------------
     * Init
     * ---------------------------------------------------------------- */
    window.addEventListener('beforeunload', function (e) {
        if (!hasEdits() && !state.publishing && !state.syncing) return;
        e.preventDefault();
        e.returnValue = '';
    });

    document.addEventListener('DOMContentLoaded', initLogin);
})();
