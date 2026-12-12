/**
 * TSJ Admin — static content manager
 * Password gate + GitHub Contents API publishing (data/site.json).
 */
import { postDeliveryJson, requireAcceptance, sendFormSubmit } from '../js/enquiry.js?v=20261206';
import { bindAnalytics } from './analytics.js?v=20261212.5';
import { bindInquiries } from './inquiries.js?v=20261212.5';
import { bindStorefrontEditor } from './storefront-editor.js?v=20261212.5';
import { translateBatch as requestTranslations } from './translate.js?v=20261212.2';

export const openAdmin = (function () {
    'use strict';

    /* ------------------------------------------------------------------
     * Config
     * ---------------------------------------------------------------- */
    var DRAFT_KEY = 'tsj_editor_draft_v1';
    var RELEASE_KEY = 'tsj_editor_releases_v1';
    var ESTIMATED_RELEASE_MINUTES = 5;
    var chineseLanguageNames = { zh: '中文', en: '英语', es: '西班牙语', ar: '阿拉伯语',
        fr: '法语', de: '德语', ru: '俄语', pt: '葡萄牙语' };
    var releaseDateFormat = new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    });
    var versionDateFormat = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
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
    var SETTINGS_KEYS = ['contact', 'leadSettings', 'i18n', 'meta'];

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
        social: '社交账号', tiktokUrl: 'TikTok 链接', facebookUrl: 'Facebook 链接', instagramUrl: 'Instagram 链接',
        address: '地址', hours: '服务时间',
        recipientEmail: '接受客户询价的邮箱', provider: '发送方式',
        webhookUrl: 'Webhook 地址', emailjsServiceId: 'EmailJS Service ID',
        emailjsTemplateId: 'EmailJS Template ID', emailjsPublicKey: 'EmailJS Public Key',
        web3formsKey: 'Web3Forms Access Key',
        successMessage: '客户提交成功提示', errorMessage: '发送失败提示',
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
        mode: 'dashboard',
        moduleView: 'hero',
        editorMode: 'page',
        settingsView: 'leadSettings',
        reviewSequence: 0,
        baseline: null,
        loading: false,
        publishing: false,
        publishError: '',
        conflict: false,
        openRows: new Set(),
        arrayTemplates: new Map(),
        pendingDraft: null,
        releases: {},
        authExpired: false,
        i18n: {},
        editLang: '',
        translationDirty: new Set(),
        dirty: false,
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
    async function api(route, options = {}) {
        var response;
        try {
            response = await fetch('/api/' + route, {
                cache: 'no-store', method: options.method || 'GET',
                headers: options.json ? { 'Content-Type': 'application/json' } : undefined,
                body: options.json ? JSON.stringify(options.json) : options.body
            });
        } catch {
            throw new Error('无法连接发布服务，请稍后重试。');
        }
        var data;
        try { data = await response.json(); }
        catch { throw new Error('请通过维护人员提供的新后台地址登录。'); }
        if (!response.ok) {
            var error = new Error(data.message || '操作失败，请稍后重试。');
            error.status = response.status;
            if (response.status === 401 && route !== 'login') {
                state.authExpired = true;
                if (state.config) updateSaveState();
            }
            throw error;
        }
        return data;
    }

    function showApp(account) {
        $('#loginView').hidden = true;
        $('#appView').hidden = false;
        $('#staffLabel').textContent = account || '员工账号';
        if (account === 'TSJ_DSG_2') DRAFT_KEY = 'tsj_editor_draft_v1:' + account;
        state.releases = readStorage(RELEASE_KEY) || {};
        renderSectionMenu();
        bindTopbar(account);
        setEditMode('dashboard');
        loadConfig();
        checkReleases(true);
        loadReleaseHistory();
    }

    function bindTopbar(account) {
        var loadAnalytics = bindAnalytics(api);
        var loadInquiries = bindInquiries(api);
        var loadStorefrontEditor = bindStorefrontEditor(api, function (receipt) {
            var started = Date.now();
            state.releases.storefront = { ...receipt, started: started, group: started, state: 'pending' };
            writeStorage(RELEASE_KEY, state.releases);
            checkReleases();
            loadReleaseHistory();
        }, account);
        $('#dashboardModeBtn').addEventListener('click', function () { setEditMode('dashboard', true); });
        $$('[data-dashboard-link]').forEach(function (button) {
            button.addEventListener('click', function () { $('#' + button.dataset.dashboardLink).click(); });
        });
        $('#storeEditorModeBtn').addEventListener('click', function () {
            setEditMode('storefront', true);
            loadStorefrontEditor();
        });
        $('#inquiriesModeBtn').addEventListener('click', function () {
            setEditMode('inquiries', true);
            loadInquiries();
        });
        $('#dashboardDueButton').addEventListener('click', function () {
            setEditMode('inquiries', true);
            loadInquiries(true);
        });
        $('#analyticsModeBtn').addEventListener('click', function () {
            setEditMode('analytics', true);
            loadAnalytics();
        });
        $('#saveBtn').addEventListener('click', save);
        $('#reviewBtn').addEventListener('click', function () { openReview(); });
        $('#statusReload').addEventListener('click', reloadContent);
        $('#logoutBtn').addEventListener('click', async function () {
            if (state.publishing || state.syncing || state.uploading > 0) return;
            persistDraft();
            if (state.storageFailed && hasEdits()) {
                toast('草稿未能自动保存，请先下载草稿备份。', 'error');
                return;
            }
            try {
                await api('logout', { method: 'POST' });
                state.dirty = false;
                state.translationDirty.clear();
                location.reload();
            } catch (err) { toast(err.message, 'error'); }
        });
        $('#restoreDraft').addEventListener('click', restoreDraft);
        $('#discardDraft').addEventListener('click', function () {
            if (!confirm('放弃这个浏览器保存的草稿？')) return;
            state.pendingDraft = null;
            persistDraft();
            updateSaveState();
        });
        $('#refreshReleases').addEventListener('click', function () { checkReleases(true); });
        $('#retryRelease').addEventListener('click', retryRelease);
        $('#openReleaseProgress').addEventListener('click', function () {
            renderReleases();
            $('#releaseProgress').showModal();
            checkReleases(true);
        });
        $('#openReleaseHistory').addEventListener('click', function () {
            $('#releaseHistory').showModal();
            loadReleaseHistory();
        });
        bindStaff();
        bindVersionRestore();
        $('#fortuneMotion').addEventListener('click', function () {
            var paused = $('#fortuneCard').classList.toggle('is-paused');
            this.title = paused ? '播放招财猫动画' : '暂停招财猫动画';
            this.setAttribute('aria-label', this.title);
            $('span', this).textContent = paused ? '▶' : 'Ⅱ';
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

    function renderSectionMenu() {
        var settings = state.mode === 'settings';
        var keys = settings ? SETTINGS_KEYS : MODULE_GROUPS.flatMap(function (group) { return group.keys; });
        var nav = $(settings ? '#settingsNav' : '#sectionNav');
        nav.innerHTML = keys.filter(function (key) {
            return !state.config || key === 'i18n' || Object.hasOwn(state.config, key);
        }).map(function (key) {
            var section = SECTIONS.find(function (item) { return item.key === key; });
            var icon = settings ? '<i class="' + section.icon + '" aria-hidden="true"></i>' : '';
            return '<button type="button" data-view="' + esc(key) + '">' + icon + '<span>' + esc(section.label) + '</span></button>';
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
        var mode = state.mode === 'settings' && SETTINGS_KEYS.includes(view) ? 'settings' :
            MODULE_GROUPS.some(function (group) { return group.keys.includes(view); }) ? 'module' : 'settings';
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

    async function loadDashboard() {
        var today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', dateStyle: 'short' }).format(new Date());
        var [inquiries, analytics] = await Promise.allSettled([
            api('inquiries?status=new'), api('analytics?' + new URLSearchParams({ start: today, end: today }))
        ]);
        $('#dashboardPending').textContent = inquiries.status === 'fulfilled' ? inquiries.value.pending : '暂不可用';
        $('#dashboardDue').textContent = inquiries.status === 'fulfilled' ? inquiries.value.due : '暂不可用';
        ['views', 'quoteClicks', 'quoteSubmissions', 'whatsappClicks'].forEach(function (key) {
            $('[data-dashboard-metric="' + key + '"]').textContent = analytics.status === 'fulfilled'
                ? analytics.value.totals[key] : '暂不可用';
        });
    }

    function bindStaff() {
        var dialog = $('#staffDialog');
        var form = $('#staffForm');
        var feedback = $('#staffState');
        var submit = form.querySelector('button[type="submit"]');
        $('#staffButton').addEventListener('click', async function () {
            form.hidden = true;
            feedback.textContent = '正在读取员工账号…';
            dialog.showModal();
            try {
                var staff = await api('staff');
                feedback.textContent = '当前登录 ' + staff.account + ' · 第二个账号 ' + staff.colleague + (staff.enabled ? ' 已启用' : ' 待启用');
                form.hidden = staff.enabled || staff.account === staff.colleague;
            } catch (error) { feedback.textContent = error.message; }
        });
        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            submit.disabled = true;
            try {
                await api('staff', { method: 'POST', json: { current: $('#staffCurrentPassword').value, password: $('#staffNewPassword').value } });
                feedback.textContent = '员工账号 TSJ_DSG_2 已启用，可以登录后台。';
                form.hidden = true;
            } catch (error) { feedback.textContent = error.message; }
            finally { form.reset(); submit.disabled = false; }
        });
        dialog.addEventListener('close', function () { form.reset(); });
    }

    function setEditMode(mode, focusHeading, view) {
        state.mode = mode;
        var page = mode === 'page';
        var editing = page || mode === 'module';
        var analytics = mode === 'analytics';
        var inquiries = mode === 'inquiries';
        var storefront = mode === 'storefront';
        var dashboard = mode === 'dashboard';
        if (editing) state.editorMode = mode;
        var activeMenu = mode === 'settings' ? 'settingsModeBtn' : analytics ? 'analyticsModeBtn' :
            inquiries ? 'inquiriesModeBtn' : storefront ? 'storeEditorModeBtn' : dashboard ? 'dashboardModeBtn' : 'editorHomeBtn';
        ['editorHomeBtn', 'analyticsModeBtn', 'settingsModeBtn', 'inquiriesModeBtn', 'storeEditorModeBtn', 'dashboardModeBtn'].forEach(function (id) {
            if (id === activeMenu) $('#' + id).setAttribute('aria-current', 'page');
            else $('#' + id).removeAttribute('aria-current');
        });
        $('#moduleModeBtn').setAttribute('aria-pressed', String(mode === 'module'));
        $('#pageModeBtn').setAttribute('aria-pressed', String(page));
        $('#modeBar').hidden = !editing;
        $('#sectionBar').hidden = mode !== 'module';
        $('#settingsMenu').hidden = mode !== 'settings';
        var standalone = analytics || inquiries || storefront || dashboard;
        $('#moduleHeader').hidden = page || standalone;
        $('#panel').hidden = page || standalone;
        $('#pageWorkspace').hidden = !page;
        $('#analyticsPanel').hidden = !analytics;
        $('#inquiriesPanel').hidden = !inquiries;
        $('#storeEditorPanel').hidden = !storefront;
        $('#dashboardPanel').hidden = !dashboard;
        if (standalone) {
            updateSaveState();
            if (dashboard) loadDashboard();
            if (focusHeading) {
                window.scrollTo(0, 0);
                $(analytics ? '#analyticsTitle' : inquiries ? '#inquiriesTitle' : storefront ? '#storeEditorTitle' : '#dashboardTitle').focus({ preventScroll: true });
            }
        } else if (page) {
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

    function openReview(batch = false) {
        if (!state.config || state.pendingDraft || state.loading || state.uploading > 0 || state.publishing || state.syncing) return;
        if (batch ? !canReviewTranslations() : !state.dirty) return;

        var dialog = $('#previewDialog');
        var drafts = batch ? translationLanguages().filter(function (item) {
            return state.translationDirty.has(item.code);
        }).map(function (item) {
            return { file: item.code, label: item.label, expectedSha: state.i18n[item.code].sha, text: i18nText(item.code) };
        }) : [];
        var textChanged = !batch && JSON.stringify(textPaths()) !== JSON.stringify(textPaths(JSON.parse(state.baseline)));
        state.review = {
            config: JSON.stringify(state.config),
            drafts: drafts,
            sourceSha: state.translationSource ?? state.sha,
            textChanged: textChanged,
            continueToTranslation: textChanged && translationLanguages().length > 0
        };

        var picker = $('#reviewLanguage');
        picker.replaceChildren();
        drafts.forEach(function (draft) { picker.add(new Option(draft.label, draft.file)); });
        $('#reviewControls').hidden = !batch;
        $('#previewTitle').textContent = batch ? '预览所有语言草稿' : '发布前预览';
        dialog.showModal();
        showReviewLanguage(drafts[0]?.file);
    }

    function showReviewLanguage(code) {
        var review = state.review;
        var draft = review.drafts.find(function (item) { return item.file === code; });
        var frame = $('#previewFrame');
        review.id = ++state.reviewSequence;
        review.ready = false;
        review.language = draft?.file;
        review.overlay = draft ? JSON.parse(draft.text) : null;
        var source = langList().find(function (item) { return item.code === sourceLang(); });
        review.label = (draft?.label || source?.label || '') + ' · ';
        if (draft) $('#reviewLanguage').value = draft.file;

        $('#previewStatus').textContent = review.label + '正在载入整站预览…';
        updateReviewMessage();
        frame.hidden = true;
        frame.src = '../?preview=1&draft=1&review=' + review.id;
        clearTimeout(review.timer);
        review.timer = setTimeout(function () {
            if (state.review === review && !review.ready) $('#previewStatus').textContent = '暂时无法加载预览，请返回编辑后重试。';
        }, 12000);
        updateSaveState();
    }

    function updateReviewMessage() {
        var review = state.review;
        if (state.authExpired) {
            $('#reviewMessage').textContent = '登录已过期，草稿已保留。重新登录后即可继续。';
        } else if (state.conflict) {
            $('#reviewMessage').textContent = '官网已有较新的内容。可先下载草稿备份，再返回编辑并读取最新版。';
        } else if (review.drafts.length) {
            $('#reviewMessage').textContent = '可切换语言查看草稿。确认后将统一发布 ' + review.drafts.length + ' 个有改动的语言版本。';
        } else {
            $('#reviewMessage').textContent = review.continueToTranslation
                ? '确认文案后提交发布，接下来生成并审核译文。'
                : review.textChanged ? '确认预览内容后即可发布。'
                    : '确认预览内容后即可发布。本次文字没有改动，无需重新翻译。';
        }
    }

    function reviewMatchesDraft() {
        var review = state.review;
        if (!review || !$('#previewDialog').open || review.config !== JSON.stringify(state.config)) return false;
        if (!review.drafts.length) return review.ready && state.dirty;
        return !state.dirty &&
            review.drafts.length === state.translationDirty.size &&
            review.drafts.every(function (draft) {
                return state.translationDirty.has(draft.file) && draft.text === i18nText(draft.file);
            });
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
        $('#reviewBackup').addEventListener('click', function () {
            downloadJson(state.review?.drafts.length ? state.review.drafts : null);
        });
        $('#reviewLanguage').addEventListener('change', function () { showReviewLanguage(this.value); });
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
            persistDraft();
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
                !state.pendingDraft && !state.loading && !state.publishing && !state.syncing) {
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
    function readStorage(key) {
        try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
    }

    function writeStorage(key, value) {
        try {
            if (value) localStorage.setItem(key, JSON.stringify(value));
            else localStorage.removeItem(key);
            return true;
        } catch {
            return false;
        }
    }

    function persistDraft() {
        if (state.pendingDraft || $('#moduleDialog').open) return;
        var translations = {};
        state.translationDirty.forEach(function (code) { translations[code] = state.i18n[code]; });
        var record = hasEdits() ? {
            site: state.dirty ? { config: state.config, sha: state.sha } : null,
            translations: translations,
            translationSource: state.translationDirty.size ? (state.translationSource ?? state.sha) : null,
            module: state.moduleView,
            editorMode: state.editorMode,
            savedAt: new Date().toISOString()
        } : null;
        state.storageFailed = !writeStorage(DRAFT_KEY, record);
    }

    function restoreDraft() {
        var draft = state.pendingDraft;
        if (!draft || state.loading || state.i18nLoading) return;
        state.pendingDraft = null;
        if (draft.site) {
            state.config = draft.site.config;
            state.conflict = draft.site.sha !== state.sha && JSON.stringify(state.config) !== state.baseline;
            if (state.conflict) state.sha = draft.site.sha;
            if (state.conflict) state.publishError = '官网已有更新版本。请下载草稿备份，再核对最新版。';
        }
        Object.entries(draft.translations || {}).forEach(function (item) {
            var code = item[0];
            var entry = item[1];
            if (Object.hasOwn(state.i18n, code)) {
                state.i18n[code] = entry;
                state.translationDirty.add(code);
            }
        });
        state.translationSource = state.translationDirty.size ? draft.translationSource : undefined;
        if (!draft.site && state.translationDirty.size) {
            state.editLang = '';
            setEditMode('settings', true, 'i18n');
        } else setEditMode(draft.editorMode === 'page' ? 'page' : 'module', true, draft.module);
        touched();
        toast('已恢复上次草稿。', 'success');
    }

    function reloadContent() {
        if (state.loading || state.i18nLoading || state.publishing || state.syncing || state.uploading > 0) return;
        persistDraft();
        if (!state.storageFailed) loadConfig();
    }

    async function loadConfig() {
        state.loading = true;
        state.loadFailed = false;
        updateSaveState();
        try {
            var result = await api('content?file=site');
            state.config = result.config;
            state.baseline = JSON.stringify(result.config);
            state.sha = result.sha;
            state.dirty = false;
            state.translationDirty.clear();
            state.translationSource = undefined;
            state.editLang = '';
            state.openRows.clear();
            state.arrayTemplates.clear();
            state.publishError = '';
            state.conflict = false;
            state.i18n = {};
            state.pendingDraft = readStorage(DRAFT_KEY);
            if (state.mode !== 'dashboard') setEditMode(state.mode);
            await loadI18nFiles();
            if (state.view === 'i18n' && !state.editLang) renderPanel();
        } catch (err) {
            state.publishError = err.message;
            state.loadFailed = true;
        } finally {
            state.loading = false;
            updateSaveState();
        }
    }

    function releaseMessage(state) {
        return ({ pending: '等待生效', live: '已生效', failed: '发布失败', superseded: '已有更新版本',
            delayed: '仍在确认是否生效' })[state] || '等待生效';
    }

    function releaseLanguage(file) {
        if (file === 'site') return '网站内容';
        if (file === 'storefront') return '新版官网';
        return chineseLanguageNames[file] || langList().find(function (lang) { return lang.code === file; })?.label || '其他语言';
    }

    function releaseTime(time) {
        var date = new Date(time);
        return Number.isNaN(date.getTime()) ? '时间未知' : releaseDateFormat.format(date);
    }

    function historyVersionNumber(entry) {
        var date = new Date(entry.time);
        if (Number.isNaN(date.getTime())) return 'V' + entry.version.slice(0, 7);
        var parts = Object.fromEntries(versionDateFormat.formatToParts(date).map(function (part) {
            return [part.type, part.value];
        }));
        return 'V' + parts.year + parts.month + parts.day + '.' + parts.hour + parts.minute + parts.second;
    }

    function releaseEstimate(started) {
        if (!Number.isFinite(started)) return '';
        var expected = started + ESTIMATED_RELEASE_MINUTES * 60000;
        if (Date.now() >= expected) return '原预计生效时间为北京时间 ' + releaseTime(expected) + '，仍在确认生效状态。';
        return '预计 ' + ESTIMATED_RELEASE_MINUTES + ' 分钟内生效（北京时间 ' + releaseTime(expected) + ' 前）。';
    }

    function releaseTitle(title) {
        if (title === 'content: 恢复历史版本') return '恢复历史版本';
        if (title === 'content: 更新新版官网展示') return '更新新版官网展示';
        if (title === 'content: publish reviewed translations') return '更新多语言译文';
        var translation = title?.match(/^content: (?:publish ([\w-]+) translation|update ([\w-]+) translations)$/);
        return translation ? '更新' + releaseLanguage(translation[1] || translation[2]) + '译文' : '更新网站内容';
    }

    async function loadReleaseHistory() {
        if (state.loadingHistory) return;
        state.loadingHistory = true;
        var container = $('#historyVersions');
        var status = document.createElement('p');
        status.setAttribute('role', 'status');
        status.textContent = '正在读取历史版本…';
        container.replaceChildren(status);
        try {
            var entries = await api('history');
            if (!entries.length) {
                status.textContent = '暂时没有发布记录。';
                return;
            }
            var list = document.createElement('div');
            list.className = 'history-versions';
            var versionNumbers = entries.map(historyVersionNumber);
            entries.forEach(function (entry, index) {
                var row = document.createElement('details');
                var summary = document.createElement('summary');
                var title = document.createElement('strong');
                title.textContent = releaseTitle(entry.title);
                var number = document.createElement('span');
                number.className = 'history-version-number';
                var label = versionNumbers[index];
                number.textContent = label + (versionNumbers.indexOf(label) !== versionNumbers.lastIndexOf(label)
                    ? '.' + entry.version.slice(0, 7) : '');
                var time = document.createElement('time');
                time.dateTime = entry.time;
                time.textContent = releaseTime(entry.time);
                summary.append(title, number, time);
                var changes = document.createElement('div');
                changes.className = 'history-changes';
                row.append(summary, changes);
                row.addEventListener('toggle', function () {
                    if (row.open && !changes.dataset.loaded) loadReleaseDetails(entry, changes);
                });
                row.open = index === 0 && $('#releaseHistory').open;
                list.append(row);
            });
            container.replaceChildren(list);
        } catch (err) {
            status.textContent = '暂时无法查看发布历史。';
            var retry = document.createElement('button');
            retry.className = 'btn btn-ghost btn-sm';
            retry.textContent = '重试';
            retry.addEventListener('click', loadReleaseHistory);
            container.append(retry);
        } finally {
            state.loadingHistory = false;
        }
    }

    async function loadReleaseDetails(entry, container) {
        container.dataset.loaded = 'true';
        container.textContent = '正在读取更新内容…';
        try {
            var result = await api('history?version=' + encodeURIComponent(entry.version));
            container.replaceChildren();
            var actor = document.createElement('p');
            actor.textContent = entry.actor ? '发布账号 ' + entry.actor : '该版本未记录发布账号。';
            container.append(actor);
            var site = result.files.find(function (file) { return file.file === 'site'; });
            var storefront = result.files.find(function (file) { return file.file === 'storefront'; });
            var translations = result.files.filter(function (file) { return file.file !== 'site' && file.file !== 'storefront'; });

            function addSummary(title, sections) {
                var heading = document.createElement('h3');
                heading.textContent = title;
                container.append(heading);
                if (!sections?.length) {
                    var note = document.createElement('p');
                    note.textContent = '没有可显示的页面区域变更。';
                    container.append(note);
                    return;
                }
                var changes = document.createElement('ul');
                var labels = sections.map(function (key) {
                    if (key === 'ui') return '导航与按钮文字';
                    if (key === 'i18n') return '网站语言设置';
                    if (key === 'home') return '首页展示';
                    if (key === 'company') return '公司介绍';
                    if (key === 'products' || key === 'featured') return '商品资料';
                    if (key === 'translations') return '新版官网译文';
                    return SECTIONS.find(function (section) { return section.key === key; })?.label || '其他网页内容';
                });
                new Set(labels).forEach(function (label) {
                    var item = document.createElement('li');
                    item.textContent = label;
                    changes.append(item);
                });
                container.append(changes);
            }

            if (site) addSummary('更新了这些网页区域', site.sections);
            if (storefront) addSummary('更新了新版官网内容', storefront.sections);
            if (translations.length) {
                var languages = translations.map(function (file) { return releaseLanguage(file.file); });
                addSummary(languages.join('、') + '译文', translations.flatMap(function (file) { return file.sections || []; }));
            }
            if (result.files.length) {
                var restore = document.createElement('button');
                restore.type = 'button';
                restore.className = 'btn btn-ghost btn-sm';
                restore.textContent = '恢复到此版本';
                restore.addEventListener('click', function () { $('#restoreVersionDialog').dispatchEvent(new CustomEvent('previewrestore', { detail: entry })); });
                container.append(restore);
            }
        } catch (err) {
            container.textContent = '暂时无法查看更新内容。请收起后重新展开。';
            delete container.dataset.loaded;
        }
    }

    function bindVersionRestore() {
        var dialog = $('#restoreVersionDialog');
        var button = $('#restoreVersionPublish');
        var close = $('#restoreVersionClose');
        var feedback = $('#restoreVersionStatus');
        var files = $('#restoreVersionFiles');
        var review;
        dialog.addEventListener('previewrestore', async function (event) {
            var entry = event.detail;
            var current = { version: entry.version };
            review = current;
            button.disabled = true;
            files.replaceChildren();
            $('#restoreVersionSummary').textContent = '恢复到 ' + historyVersionNumber(entry) + ' 时的官网内容。确认后会发布一个新版本。';
            feedback.textContent = '正在核对待恢复的内容…';
            dialog.showModal();
            try {
                var plan = await api('history/restore?version=' + current.version);
                if (review !== current) return;
                current.head = plan.head;
                plan.files.forEach(function (file) {
                    var item = document.createElement('li');
                    item.textContent = file.removed ? '移除此版本之后新增的' + releaseLanguage(file.file) + '译文' : '恢复' + releaseLanguage(file.file);
                    files.append(item);
                });
                button.disabled = !plan.files.length;
                feedback.textContent = plan.files.length ? '请核对上面列出的内容。' : '官网内容已与这个版本一致。';
            } catch (error) { if (review === current) feedback.textContent = error.message; }
        });
        close.addEventListener('click', function () { dialog.close(); });
        dialog.addEventListener('cancel', function (event) { if (close.disabled) event.preventDefault(); });
        dialog.addEventListener('close', function () { review = null; });
        button.addEventListener('click', async function () {
            if (!review?.head) return;
            button.disabled = true;
            close.disabled = true;
            feedback.textContent = '正在恢复并发布…';
            try {
                var result = await api('history/restore', { method: 'POST', json: { version: review.version, expectedHead: review.head } });
                var started = Date.now();
                (result.releases || []).forEach(function (receipt) {
                    state.releases[receipt.file] = { ...receipt, started: started, group: started, state: 'pending' };
                });
                writeStorage(RELEASE_KEY, state.releases);
                dialog.close();
                $('#releaseHistory').close();
                $('#openReleaseProgress').click();
            } catch (error) {
                feedback.textContent = error.message;
                button.disabled = error.status === 409;
            } finally { close.disabled = false; }
        });
    }

    function latestReleaseRecords() {
        var records = Object.values(state.releases);
        var latest = records.reduce(function (result, record) {
            return !result || record.started > result.started ? record : result;
        }, null);
        if (!latest) return [];
        return records.filter(function (record) {
            return latest.group ? record.group === latest.group : !record.group && record.commit === latest.commit;
        });
    }

    function renderReleases() {
        var records = latestReleaseRecords();
        var failed = records.some(function (record) { return record.state === 'failed'; });
        var live = records.length > 0 && records.every(function (record) { return record.state === 'live'; });
        var pending = records.some(function (record) { return record.state === 'pending' || record.state === 'delayed'; });
        var message = '暂时没有发布记录';
        var timing = '';
        if (live) {
            message = '发布已生效';
            var confirmedTimes = records.map(function (record) { return record.liveAt || record.confirmedAt; });
            if (confirmedTimes.every(Number.isFinite)) {
                var label = records.every(function (record) { return Number.isFinite(record.liveAt); }) ? '生效时间 ' : '确认生效时间 ';
                timing = label + releaseTime(Math.max(...confirmedTimes)) + '（北京时间）';
            } else timing = '生效时间暂无记录';
        } else if (failed) message = '发布失败，可重试';
        else if (pending) {
            message = '发布等待生效';
            timing = releaseEstimate(Math.max(...records.map(function (record) { return record.started; })));
        } else if (records.length) message = '已有更新版本';
        $('#releaseStatus').textContent = message;
        $('#releaseTiming').textContent = timing;
        $('#releaseTiming').hidden = !timing;
        $('#refreshReleases').hidden = !pending && !(live && timing === '生效时间暂无记录');
        $('#retryRelease').hidden = !failed;
    }

    async function retryRelease() {
        var records = latestReleaseRecords();
        var failed = records.find(function (record) { return record.state === 'failed'; });
        if (!failed) return;
        var button = $('#retryRelease');
        button.disabled = true;
        try {
            await api('deployment/retry', { method: 'POST', json: { commit: failed.commit } });
            var started = Date.now();
            records.forEach(function (record) {
                if (record.state === 'live') return;
                record.state = 'pending';
                record.started = started;
            });
            writeStorage(RELEASE_KEY, state.releases);
            checkReleases();
        } catch (err) {
            $('#releaseStatus').textContent = '暂时无法重试发布，请稍后再试';
        } finally { button.disabled = false; }
    }

    async function checkReleases(checkOlderTime = false) {
        if (state.checkingReleases) return;
        clearTimeout(state.releaseTimer);
        state.checkingReleases = true;
        $('#refreshReleases').disabled = true;
        renderReleases();
        var pending = Object.values(state.releases).filter(function (record) {
            return record.state === 'pending' || record.state === 'delayed' ||
                (checkOlderTime && record.state === 'live' && !record.liveAt && !record.confirmedAt);
        });
        await Promise.all(pending.map(async function (record) {
            try {
                var query = new URLSearchParams({ file: record.file, sha: record.sha, commit: record.commit });
                if (record.restore) query.set('restore', '1');
                var result = await api('deployment?' + query);
                var liveAt = Date.parse(result.liveAt);
                if (Number.isFinite(liveAt)) record.liveAt = liveAt;
                if (result.state === 'live') {
                    if (record.state !== 'live') record.confirmedAt = Date.now();
                }
                if (record.state !== 'live') record.state = result.state;
            } catch { /* Retry temporary lookup failures. */ }
            if (record.state === 'pending' && Date.now() - record.started > 15 * 60000) record.state = 'delayed';
        }));
        writeStorage(RELEASE_KEY, state.releases);
        renderReleases();
        state.checkingReleases = false;
        $('#refreshReleases').disabled = false;
        updateSaveState();
        if (!state.authExpired && Object.values(state.releases).some(function (record) { return record.state === 'pending'; })) {
            state.releaseTimer = setTimeout(checkReleases, 20000);
        }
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
        var busy = state.loading || state.i18nLoading || state.publishing || state.syncing || state.uploading > 0;
        var siteRelease = state.lastSaved && state.releases.site;
        var reporting = ['analytics', 'inquiries', 'storefront', 'dashboard'].includes(state.mode);
        $('#publishBar').hidden = translation || reporting;
        $('#panel').inert = state.loading || state.publishing || Boolean(state.pendingDraft);
        $('#editingFrame').inert = state.loading || state.publishing || Boolean(state.pendingDraft);
        $('#editorHomeBtn').disabled = state.syncing === true;
        $('#settingsModeBtn').disabled = state.syncing === true;
        $('#analyticsModeBtn').disabled = state.syncing === true;
        $$('#settingsNav button, #panel [data-edit], #panel .translation-progress button').forEach(function (button) {
            button.disabled = state.syncing === true;
        });
        $('#draftPanel').hidden = !state.pendingDraft || reporting;
        $('#restoreDraft').disabled = state.loading || state.i18nLoading;
        $('#draftTime').textContent = state.pendingDraft?.savedAt
            ? '保存于 ' + new Date(state.pendingDraft.savedAt).toLocaleString('zh-CN') : '';
        $('#pageModeBtn').disabled = !state.config || Boolean(state.pendingDraft) || state.loading || state.publishing || Boolean(state.syncing);
        $('#logoutBtn').disabled = state.publishing || Boolean(state.syncing) || state.uploading > 0;
        reviewButton.disabled = !state.dirty || busy;
        saveButton.disabled = busy || state.authExpired || !reviewMatchesDraft() || state.conflict;
        saveButton.textContent = state.publishing ? '正在发布…' :
            state.review?.drafts.length ? '确认发布所有语言' :
                state.review?.continueToTranslation ? '发布并继续翻译' : '确认并发布';
        $('#reviewLanguage').disabled = state.publishing;
        $('#closePreview').disabled = state.publishing;
        $('#reviewBackup').hidden = !state.review || state.publishing;

        $('#saveState').textContent = state.loading ? '正在读取内容…' : state.publishing ? '正在发布…' :
            state.dirty ? (state.storageFailed ? '有未备份的修改' : '草稿已保存') : siteRelease ? releaseMessage(siteRelease.state) : state.config ? '没有待发布的修改' : '内容尚未载入';
        $('#saveHint').textContent = siteRelease && !state.dirty
            ? (siteRelease.state === 'pending' || siteRelease.state === 'delayed' ? releaseEstimate(siteRelease.started) : '可在「发布历史」查看详情。')
            : state.uploading > 0 ? '图片上传中，完成后即可预览审核。'
            : sourceLang() === 'zh' ? '请先预览整站草稿，审核后再发布。' : '预览审核通过后，即可发布各模块的修改。';

        $('#statusReload').hidden = !state.conflict || busy || state.authExpired || state.storageFailed;
        if (state.authExpired) {
            setStatus('warn', '登录已过期，重新登录可继续。', '重新登录', function () {
                persistDraft();
                if (!state.storageFailed) {
                    state.dirty = false;
                    state.translationDirty.clear();
                    location.reload();
                } else toast('请先下载草稿备份。', 'error');
            });
        } else if (state.storageFailed) {
            setStatus('warn', '浏览器无法自动保存，请下载草稿备份。', '下载草稿备份', function () { downloadJson(); });
        } else if (state.loading) {
            setStatus('loading', '正在读取网站内容…');
        } else if (state.conflict) {
            setStatus('error', '官网已有较新的内容。请先备份草稿，再读取最新版核对。', '下载草稿备份', function () { downloadJson(); });
        } else if (state.publishError) {
            setStatus('error', state.publishError, state.loadFailed ? '重新读取' : '', state.loadFailed ? reloadContent : null);
        } else {
            setStatus('', '');
        }
        if (reporting && !state.authExpired) $('#statusBar').hidden = true;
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
        var advice = document.createElement('p');
        advice.className = 'image-advice';
        advice.id = id + '-size';
        var original = getDeep(JSON.parse(state.baseline || '{}'), path);
        var originalSize;
        var replacementSize;
        var newImageUnavailable = false;

        var input = document.createElement('input');
        input.type = 'text';
        input.value = value || '';
        input.id = id;
        input.placeholder = '粘贴图片链接，或选择本地图片';
        input.setAttribute('aria-describedby', advice.id);
        input.addEventListener('input', function () {
            setAt(path, input.value);
            renderImage();
            touched();
        });

        function sizeOf(image) {
            return { width: image.naturalWidth, height: image.naturalHeight };
        }

        function showAdvice() {
            var message = originalSize
                ? '原图 ' + originalSize.width + ' × ' + originalSize.height + ' 像素。建议优先使用同尺寸或相近宽高比例的图片。'
                : '建议使用与原图宽高比例接近的图片，发布前检查桌面和手机效果。';
            var differentRatio = false;
            if (replacementSize) {
                message += ' 新图 ' + replacementSize.width + ' × ' + replacementSize.height + ' 像素。';
                if (originalSize) {
                    var oldRatio = originalSize.width / originalSize.height;
                    var newRatio = replacementSize.width / replacementSize.height;
                    differentRatio = Math.max(oldRatio, newRatio) / Math.min(oldRatio, newRatio) > 1.12;
                    if (differentRatio) message += ' 新图比例差异较大，发布前请检查是否裁掉重要内容。';
                }
            } else if (newImageUnavailable) {
                message += ' 新图暂时无法预览，请检查图片链接。';
            }
            advice.classList.toggle('is-warning', differentRatio || newImageUnavailable);
            advice.textContent = message;
        }

        function renderImage() {
            var url = input.value.trim();
            replacementSize = undefined;
            newImageUnavailable = false;
            showAdvice();
            if (!url) {
                thumb.textContent = '无图片';
                return;
            }
            var image = new Image();
            image.alt = '';
            image.addEventListener('load', function () {
                if (image !== thumb.firstChild || url === original) return;
                replacementSize = sizeOf(image);
                showAdvice();
            });
            image.addEventListener('error', function () {
                if (image !== thumb.firstChild) return;
                newImageUnavailable = url !== original;
                thumb.textContent = '图片暂时无法预览';
                showAdvice();
            });
            thumb.replaceChildren(image);
            image.src = resolveImage(url);
        }

        if (original) {
            var reference = new Image();
            reference.addEventListener('load', function () {
                originalSize = sizeOf(reference);
                showAdvice();
            });
            reference.src = resolveImage(original);
        }
        renderImage();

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
                renderImage();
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
        box.appendChild(advice);
        return box;
    }

    function touched() {
        state.dirty = JSON.stringify(state.config) !== state.baseline;
        if (!state.conflict) state.publishError = '';
        persistDraft();
        updateSaveState();
    }

    /* ------------------------------------------------------------------
     * GitHub publish
     * ---------------------------------------------------------------- */
    async function uploadImage(file) {
        var result = await api('image', { method: 'POST', body: file });
        return result.url;
    }

    async function save() {
        if (!reviewMatchesDraft() || state.uploading > 0 || state.syncing || state.i18nLoading ||
            state.loading || state.publishing || state.authExpired || state.conflict) return;
        var review = state.review;
        state.publishing = true;
        state.publishError = '';
        $('#reviewMessage').textContent = '正在提交发布…';
        updateSaveState();

        try {
            var batch = review.drafts.length > 0;
            var releases;
            if (batch) {
                var batchResult = await api('translations', {
                    method: 'PUT', json: {
                        sourceSha: review.sourceSha,
                        drafts: review.drafts.map(function (draft) {
                            return { file: draft.file, expectedSha: draft.expectedSha, config: JSON.parse(draft.text) };
                        })
                    }
                });
                releases = batchResult.releases;
                releases.forEach(function (result) {
                    state.i18n[result.file].sha = result.sha;
                    state.translationDirty.delete(result.file);
                    if (state.mode === 'translation') state.publishedLanguages.add(result.file);
                });
                if (!state.translationDirty.size) state.translationSource = undefined;
                state.syncResult = '';
            } else {
                var result = await api('content?file=site', {
                    method: 'PUT', json: { expectedSha: state.sha, config: JSON.parse(review.config) }
                });
                releases = [result];
                if (!review.textChanged && state.translationSource === state.sha) state.translationSource = result.sha;
                state.sha = result.sha;
                state.baseline = JSON.stringify(state.config);
                state.dirty = false;
                state.lastSaved = new Date();
            }
            var started = Date.now();
            releases.forEach(function (result) {
                state.releases[result.file] = { ...result, started: started, group: started, state: 'pending' };
            });
            writeStorage(RELEASE_KEY, state.releases);
            persistDraft();
            $('#previewDialog').close();
            if (review.continueToTranslation) {
                state.editLang = '';
                state.syncResult = '';
                state.publishedLanguages = new Set();
                setEditMode('translation', true);
            } else if (batch) renderPanel();
            checkReleases();
            loadReleaseHistory();
            toast((batch ? '译文已提交发布。' : '网站内容已提交发布。') + releaseEstimate(started), 'success');
        } catch (err) {
            if (err.status === 409) state.conflict = true;
            state.publishError = err.message;
            if (state.conflict) updateReviewMessage();
            else $('#reviewMessage').textContent = err.message + ' 草稿已保留，可下载备份。';
        } finally {
            state.publishing = false;
            updateSaveState();
        }
    }

    function downloadJson(drafts) {
        var config = drafts ? Object.fromEntries(drafts.map(function (draft) {
            return [draft.file, JSON.parse(draft.text)];
        })) : state.config;
        if (!config) return;
        var blob = new Blob([JSON.stringify(config, null, 2) + '\n'], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = drafts ? 'translations-draft.json' : 'site.json';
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
            btn.setAttribute('aria-busy', 'true');
            btn.disabled = true;
            out.textContent = '正在发送…';

            sendTest().then(function (msg) {
                out.textContent = msg;
                toast('发送服务已接收测试线索，请检查邮箱', 'success');
            }).catch(function (err) {
                out.textContent = '失败：' + err.message;
                toast('测试发送失败：' + err.message, 'error');
            }).then(function () {
                btn.classList.remove('is-loading');
                btn.removeAttribute('aria-busy');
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
            return sendFormSubmit(s.recipientEmail, subject, payload).then(function () {
                return 'FormSubmit 已接收，请检查 ' + s.recipientEmail + ' 的收件箱。';
            }).catch(function (error) {
                if (/activat/i.test(error.message)) error.message += '（请检查邮箱里的激活链接）';
                throw error;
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
            return postDeliveryJson('https://api.web3forms.com/submit', {
                access_key: s.web3formsKey,
                subject: subject,
                name: payload.name,
                email: s.recipientEmail || 'test@example.com',
                message: JSON.stringify(payload, null, 2)
            }).then(function (res) {
                requireAcceptance(res, 'Web3Forms');
                return 'Web3Forms 已接收，请检查收件箱。';
            });
        }

        if (provider === 'webhook') {
            if (!s.webhookUrl) return Promise.reject(new Error('未配置 Webhook 地址'));
            return postJSON(s.webhookUrl, payload).then(function () { return 'Webhook 已接收'; });
        }

        return Promise.reject(new Error('未知的发送方式'));
    }

    function postJSON(url, body) {
        return postDeliveryJson(url, body).then(function (res) {
            if (!res.ok) throw new Error(res.json?.message || '发送服务返回 HTTP ' + res.status);
            return res;
        });
    }

    /* ------------------------------------------------------------------
     * Multi-language
     * ---------------------------------------------------------------- */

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

    var SKIP_I18N_KEYS = /^(_meta|i18n|icon|image|email|phone|whatsapp|code|mark|provider|frequency|retail|tsj|save|dir|recipientEmail|updatedAt|webhook|web3formsKey)$|(?:href|url|link|id|key)$/i;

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

    async function loadI18nFiles(langs = translationLanguages()) {
        state.i18nLoading = true;
        try {
            await Promise.all(langs.map(async function (item) {
                try {
                    var result = await api('content?file=' + encodeURIComponent(item.code));
                    state.i18n[item.code] = { json: result.config, sha: result.sha };
                } catch (err) {
                    state.i18n[item.code] = { error: err.message };
                }
            }));
        } finally {
            state.i18nLoading = false;
        }
    }

    function i18nText(code) {
        return JSON.stringify(translationEntry(code).json, null, 2) + '\n';
    }

    function coverage(code) {
        var entry = state.i18n[code];
        if (!entry?.json) return 0;
        var paths = textPaths();
        if (!paths.length) return 0;
        var done = 0;
        paths.forEach(function (item) {
            var v = getDeep(entry.json, item.keys);
            if ((typeof v === 'string' && v.trim()) || entry.json._meta?.manual?.[item.keys.join('.')]) done++;
        });
        return Math.round((done / paths.length) * 100);
    }

    /* one request carries up to 20 strings (client=dict-chrome-ex returns an array) */
    function translateBatch(texts, tl) {
        return requestTranslations(texts, tl, sourceLang());
    }

    function translationLanguages() {
        return langList().filter(function (item) { return item.code !== sourceLang(); });
    }

    function translationTasks(config, paths) {
        var auto = config._meta?.auto || {};
        return paths.flatMap(function (item) {
            var p = item.keys.join('.');
            if (config._meta?.manual?.[p]) return [];
            var current = getDeep(config, item.keys);
            var h = fnv(item.text);
            return typeof current !== 'string' || !current.trim() || (auto[p] && auto[p] !== h)
                ? [{ item: item, p: p, h: h }] : [];
        });
    }

    function canReviewTranslations() {
        if (state.dirty || !state.translationDirty.size || state.syncing || !state.config) return false;
        var paths = textPaths();
        return translationLanguages().every(function (item) {
            var config = state.i18n[item.code]?.json;
            return config && !translationTasks(config, paths).length;
        });
    }

    function syncTranslations(onProgress) {
        var langs = translationLanguages();
        var paths = textPaths();
        var stats = { done: 0, failed: 0 };

        function runLang(i) {
            if (i >= langs.length) return Promise.resolve(stats);
            var l = langs[i];
            var entry = translationEntry(l.code);
            if (!entry.json) { stats.failed++; return runLang(i + 1); }
            var draft = structuredClone(entry.json);
            var auto = draft._meta?.auto || {};
            var todo = translationTasks(entry.json, paths);
            var translated = 0;

            onProgress('正在翻译 ' + l.label + '（' + todo.length + ' 条）…');
            if (!todo.length) return runLang(i + 1);

            var idx = 0;
            function step() {
                if (idx >= todo.length) return Promise.resolve();
                var chunk = [];
                var querySize = 0;
                while (idx < todo.length && chunk.length < 20) {
                    var size = encodeURIComponent(todo[idx].item.text).length + 3;
                    if (chunk.length && querySize + size > 6000) break;
                    querySize += size;
                    chunk.push(todo[idx++]);
                }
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
                state.translationSource ??= state.sha;
                state.translationDirty.add(l.code);
                persistDraft();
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
        var langs = langList().slice().sort(function (a, b) {
            return Number(b.code === 'zh') - Number(a.code === 'zh');
        });
        var publishingFlow = state.mode === 'translation';
        var failedLanguages = langs.filter(function (lang) { return lang.code !== source && state.i18n[lang.code]?.error; });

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
                    !state.i18n[l.code]?.json ? '<span class="muted">暂时无法读取</span>' :
                    '<button class="btn btn-ghost btn-sm" data-edit="' + esc(l.code) + '">编辑译文</button>' +
                    (state.translationDirty.has(l.code) ? ' <span class="chip">待发布</span>' : '')) + '</td>' +
                '</tr>';
        }).join('');

        card.innerHTML =
            '<div class="card-head"><h3>语言与译文覆盖率</h3></div>' +
            '<p class="muted">官网默认显示英文，访客可在右上角选择其他语言。点击「编辑译文」可以手动调整各语言文案。</p>' +
            (failedLanguages.length ? '<button type="button" class="btn btn-ghost btn-sm" id="retryI18n">重试读取译文</button>' : '') +
            '<table class="price-table" style="min-width:0"><thead><tr><th>语言</th><th style="width:90px">完成度</th><th>操作</th></tr></thead>' +
            '<tbody>' + rows + '</tbody></table>';

        panel.appendChild(card);
        $('#retryI18n', card)?.addEventListener('click', async function () {
            if (state.i18nLoading || state.publishing || state.syncing) return;
            var loading = loadI18nFiles(failedLanguages);
            renderPanel();
            updateSaveState();
            await loading;
            renderPanel();
            updateSaveState();
        });
        $$('[data-edit]', card).forEach(function (btn) {
            btn.addEventListener('click', function () {
                state.editLang = btn.getAttribute('data-edit');
                renderPanel();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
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
            '<div class="card-head"><h3>更新网站译文</h3></div>' +
            '<p class="muted">根据中文母版翻译新增或改动的文案。翻译完成后，可以在同一个窗口切换语言、核对草稿，再统一发布。</p>' +
            '<p class="hint">如果本次只换了图片或调整了链接，文字没有改动，就无需重新翻译。</p>' +
            '<div class="row-actions translation-actions">' +
            '<button type="button" class="btn btn-primary btn-sm" id="i18nSync">翻译所有语言</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" id="i18nReviewAll">预览并发布所有语言</button>' +
            '</div>' +
            '<p class="hint" id="i18nProgress" role="status"></p>';

        panel.prepend(syncCard);
        if (publishingFlow) {
            var progress = document.createElement('section');
            progress.className = 'card translation-progress';
            progress.innerHTML = '<div><strong>母版已提交发布</strong>' +
                '<p class="muted">翻译所有语言，再预览并统一发布译文。</p></div>' +
                '<button type="button" class="btn btn-ghost btn-sm">返回编辑网页</button>';
            $('button', progress).addEventListener('click', function () { setEditMode(state.editorMode, true); });
            panel.prepend(progress);
        }

        var translateButton = $('#i18nSync', syncCard);
        var preview = $('#i18nReviewAll', syncCard);
        var note = $('#i18nProgress', syncCard);
        translateButton.disabled = state.dirty || state.syncing;
        function setNextAction(canPreview) {
            preview.disabled = !canPreview;
            preview.classList.toggle('btn-primary', canPreview);
            preview.classList.toggle('btn-ghost', !canPreview);
            translateButton.classList.toggle('btn-primary', !canPreview);
            translateButton.classList.toggle('btn-ghost', canPreview);
        }
        setNextAction(canReviewTranslations());
        preview.addEventListener('click', function () { openReview(true); });
        note.textContent = state.syncResult || (state.translationDirty.size && preview.disabled
            ? '请先完成所有语言的翻译，再统一预览。'
            : '认证、尺寸和报价等重要译文可在「编辑译文」中校对。');

        translateButton.addEventListener('click', async function () {
            if (state.syncing) return;
            state.syncing = true;
            setNextAction(false);
            translateButton.disabled = true;
            translateButton.classList.add('is-loading');
            translateButton.setAttribute('aria-busy', 'true');
            translateButton.textContent = '正在翻译所有语言…';
            note.textContent = '准备中…';
            updateSaveState();
            try {
                var stats = await syncTranslations(function (message) { note.textContent = message; });
                state.syncResult = stats.failed
                    ? '已生成 ' + stats.done + ' 条译文，另有 ' + stats.failed + ' 条未完成。请重试后再统一发布。'
                    : stats.done ? '已生成 ' + stats.done + ' 条译文草稿，可以预览并发布。' : '译文已是最新。';
                toast(state.syncResult, stats.failed ? 'error' : 'success');
            } catch (err) {
                state.syncResult = '翻译失败，请稍后重试。';
                toast(state.syncResult, 'error');
            } finally {
                state.syncing = false;
                updateSaveState();
                if (state.view === 'i18n' && !state.editLang) renderPanel();
            }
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
            (state.dirty ? '请先预览并发布中文母版，再审核译文。' : '编辑完成后返回语言列表，和其他译文一起预览发布。') + '</p>' +
            '<div class="row-actions">' +
            '<label class="check"><input type="checkbox" id="i18nOnlyEmpty"> 只看未翻译</label></div>';
        panel.appendChild(head);

        $('#i18nBack').addEventListener('click', function () {
            state.editLang = '';
            renderPanel();
        });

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
                        state.translationSource ??= state.sha;
                        state.translationDirty.add(code);
                        setDeep(entry.json, row.item.keys, input.value);
                        var meta = entry.json._meta = entry.json._meta || {};
                        meta.lang = code;
                        meta.source = sourceLang();
                        var path = row.item.keys.join('.');
                        if (meta.auto) delete meta.auto[path];
                        if (!input.value.trim()) (meta.manual ||= {})[path] = true;
                        else if (meta.manual) delete meta.manual[path];
                        persistDraft();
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
        if (!(hasEdits() && state.storageFailed) && !state.publishing && !state.syncing && !$('#moduleDialog').open) return;
        e.preventDefault();
        e.returnValue = '';
    });

    return showApp;
})();
