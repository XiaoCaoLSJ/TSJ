import { storefrontLabel } from './storefront-labels.js?v=20261212.9';
import { homeBlockKinds, homeBlockLabel, orderedHome } from './storefront-home.js?v=20261212.9';
import { productVideoControl, videoPlayer } from './storefront-media.js?v=20261210.4';
import { byPriority, catalogForDisplay } from './storefront-draft.js?v=20261212.9';
import { currentStorefrontLanguage, localizeStorefront, storefrontLanguages } from './storefront-i18n.js?v=20261212.9';

const viewport = document.getElementById('storefront');
const params = new URLSearchParams(location.search);
const editing = params.get('preview') === '1' && params.get('storefront-edit') === '1';
let savedLanguage = '';
try { savedLanguage = localStorage.getItem('tsj_lang') || ''; } catch { /* Use the URL or English. */ }
let storefrontLanguage = currentStorefrontLanguage(new URL(location.href), savedLanguage);
const pageNames = new Set(['home', 'products', 'company', 'cases']);
const copy = key => storefrontLabel(storefrontLanguage, key);

function make(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
}

function icon(className) {
    const symbol = make('i', '', className);
    symbol.setAttribute('aria-hidden', 'true');
    return symbol;
}

function picture(src, alt, eager = false) {
    const image = make('img');
    image.alt = alt;
    image.loading = eager ? 'eager' : 'lazy';
    image.decoding = 'async';
    if (src) image.src = src;
    return image;
}

function link(label, href) {
    const a = make('a', label);
    a.href = href;
    return a;
}

function quote(label) {
    const button = make('button', label);
    button.type = 'button';
    button.dataset.openLead = '';
    return button;
}

function viewUrl(view, value) {
    const query = new URLSearchParams({ view });
    if (value?.group) query.set('group', value.group);
    if (value?.search) query.set('q', value.search);
    if (value?.item) query.set('item', value.item);
    if (value?.top) query.set('top', '1');
    if (params.has('lang')) query.set('lang', params.get('lang'));
    if (params.get('storefront-preview') === '1') {
        for (const key of ['preview', 'storefront-preview', 'storefront-edit', 'storefront-source', 'draft-token']) {
            if (params.has(key)) query.set(key, params.get(key));
        }
    }
    return '?' + query.toString();
}

function destination(target) {
    if (target.startsWith('group:')) return viewUrl('products', { group: target.slice(6) });
    return viewUrl(target);
}

function searchForm() {
    const form = make('form', '', 'store-search');
    form.method = 'get';
    for (const [name, value] of new URLSearchParams(viewUrl('products'))) {
        const option = make('input');
        option.type = 'hidden';
        option.name = name;
        option.value = value;
        form.append(option);
    }
    const input = make('input');
    input.type = 'search';
    input.name = 'q';
    input.value = params.get('q') ?? '';
    input.placeholder = 'Search in this store';
    input.setAttribute('aria-label', 'Search in this store');
    const button = make('button');
    button.setAttribute('aria-label', 'Search');
    button.append(icon('fa-solid fa-magnifying-glass'));
    form.append(input, button);
    return form;
}

function languageSelect() {
    const selector = make('select', '', 'store-language');
    selector.setAttribute('aria-label', 'Language');
    for (const [code, name] of storefrontLanguages) selector.add(new Option(name, code));
    selector.value = storefrontLanguage;
    selector.addEventListener('change', () => {
        try { localStorage.setItem('tsj_lang', selector.value); } catch { /* The URL still applies the language. */ }
        const url = new URL(location.href);
        url.searchParams.set('lang', selector.value);
        location.assign(url);
    });
    return selector;
}

function groupTree(groups, active) {
    const list = make('ul');
    groups.forEach(group => {
        const item = make('li');
        const entry = link(group.name, viewUrl('products', { group: group.id }));
        if (group.id === active) entry.setAttribute('aria-current', 'page');
        if (group.children.length && active !== undefined) {
            const children = make('details');
            children.open = group.id === active || group.children.some(child => child.id === active);
            const summary = make('summary', group.name);
            const branch = groupTree(group.children, active);
            const all = make('li');
            all.append(entry);
            branch.prepend(all);
            children.append(summary, branch);
            item.append(children);
        } else {
            item.append(entry);
            if (group.children.length) item.append(groupTree(group.children));
        }
        list.append(item);
    });
    return list;
}

function header(data, section) {
    const head = make('header', '', 'store-header');
    const supplier = make('div', '', 'store-supplier');
    const identity = make('div', '', 'store-identity');
    const badge = make('span', '', 'store-identity-badge');
    const stars = make('span', '', 'store-identity-stars');
    stars.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 3; i++) stars.append(icon('fa-solid fa-star'));
    const brandLabel = make('span', (window.TSJ_SITE?.brand?.name || 'TSJ') + ' Official Store');
    brandLabel.id = 'storeBrandLabel';
    badge.append(stars, brandLabel);
    const supplierMenu = make('details', '', 'store-supplier-menu');
    supplierMenu.append(make('summary', data.company.name));
    const supplierLinks = make('div');
    supplierLinks.append(link(copy('overview'), viewUrl('company')), link(copy('contactSupplier'), viewUrl('contact')));
    supplierMenu.append(supplierLinks);
    identity.append(badge, supplierMenu);
    supplier.append(identity, make('span', 'OEM / ODM', 'store-supplier-service'));
    const brand = link('', viewUrl('home'));
    brand.className = 'store-brand';
    brand.append(picture(data.sign, 'Taoshuoju Furniture', true));
    const bar = make('div', '', 'store-nav-inner');
    const nav = make('nav', '', 'store-nav');
    nav.setAttribute('aria-label', 'Store navigation');
    pageNames.forEach(key => {
        const label = copy(key);
        const entry = link(label, viewUrl(key));
        if (key === section) entry.setAttribute('aria-current', 'page');
        if (key === 'products' || key === 'company') {
            const item = make('div', '', 'store-dropdown');
            const submenu = key === 'products' ? groupTree(data.groups) : make('ul');
            if (key === 'company') {
                for (const [text, href] of [[copy('overview'), viewUrl('company')], ['Contact', viewUrl('contact')]]) {
                    const row = make('li');
                    row.append(link(text, href));
                    submenu.append(row);
                }
            }
            const expand = make('button', '⌄');
            expand.type = 'button';
            expand.setAttribute('aria-label', 'Show ' + label);
            expand.setAttribute('aria-expanded', 'false');
            expand.addEventListener('click', () => {
                expand.setAttribute('aria-expanded', String(item.classList.toggle('is-open')));
            });
            item.append(entry, expand, submenu);
            nav.append(item);
        } else nav.append(entry);
    });
    const controls = make('div', '', 'store-nav-controls');
    controls.append(searchForm());
    if (params.get('preview') !== '1') controls.append(languageSelect());
    bar.append(nav, controls);
    head.append(supplier, brand, bar);
    return head;
}

function carousel(sections, display) {
    const wrap = make('section', '', sections.wide ? 'store-carousel store-wide' : 'store-carousel store-wrap');
    const isHome = display === 'home';
    wrap.setAttribute('aria-label', isHome ? 'Store promotions' : 'Project Cases');
    if (isHome) wrap.classList.add('store-home-carousel');
    const track = make('div', '', 'store-slide-track');
    const firstImage = sections.items[0];
    if (firstImage.width && firstImage.height) track.style.setProperty('--store-slide-ratio', firstImage.width + ' / ' + firstImage.height);
    const slides = sections.items.map((entry, i) => {
        const img = picture('', (isHome ? 'TSJ promotion ' : 'Project cases ') + (i + 1), true);
        if (entry.width && entry.height) {
            img.width = entry.width;
            img.height = entry.height;
        }
        if (isHome && i === 0) img.fetchPriority = 'high';
        const slide = entry.target ? link('', destination(entry.target)) : make('div');
        if (entry.target === 'contact') {
            slide.dataset.quoteLink = '';
            slide.setAttribute('aria-label', 'Contact the supplier');
        }
        slide.classList.add('store-slide');
        slide.append(img);
        return slide;
    });
    const end = slides.length - 1;
    const clone = slide => {
        const copy = slide.cloneNode(true);
        copy.inert = true;
        copy.setAttribute('aria-hidden', 'true');
        return copy;
    };
    const lastClone = clone(slides[end]);
    const firstClone = clone(slides[0]);
    track.append(lastClone, ...slides, firstClone);
    wrap.append(track);
    const dots = make('div', '', 'store-dots');
    let selected = 0;
    let position = 1;
    let timer;
    let wrapTimer;
    let inView = false;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    function loadSlide(index) {
        const entry = sections.items[index];
        const images = [slides[index].firstElementChild];
        if (index === 0) images.push(firstClone.firstElementChild);
        if (index === end) images.push(lastClone.firstElementChild);
        for (const image of images) {
            if (image.hasAttribute('src')) continue;
            if (entry.smallImage) {
                image.sizes = '100vw';
                image.srcset = entry.smallImage + ' 960w, ' + entry.image + ' ' + entry.width + 'w';
            }
            image.src = entry.image;
        }
    }
    function move(target, animate) {
        track.classList.toggle('is-moving', animate && !reducedMotion.matches);
        track.style.transform = 'translate3d(' + (-100 * target) + '%,0,0)';
        position = target;
    }
    function settle() {
        if (position === 0 || position === slides.length + 1) move(selected + 1, false);
    }
    function show(index, animate = true) {
        clearTimeout(wrapTimer);
        if (position !== selected + 1) {
            settle();
            track.getBoundingClientRect();
        }
        selected = (index + slides.length) % slides.length;
        loadSlide(selected);
        const target = animate && !reducedMotion.matches && (index === -1 || index === slides.length) ? index + 1 : selected + 1;
        move(target, animate);
        if (target !== selected + 1) wrapTimer = setTimeout(settle, 520);
        slides.forEach((slide, i) => {
            slide.inert = selected !== i;
            slide.setAttribute('aria-hidden', String(selected !== i));
        });
        Array.from(dots.children).forEach((dot, i) => dot.setAttribute('aria-pressed', String(selected === i)));
    }
    const stop = () => clearInterval(timer);
    function start() {
        stop();
        if (inView && sections.delay > 0 && !reducedMotion.matches) {
            const next = (selected + 1) % slides.length;
            loadSlide(next);
            timer = setInterval(() => {
                if (document.hidden || wrap.matches(':has(:focus-visible)')) return;
                const upcoming = slides[(selected + 1) % slides.length].firstElementChild;
                if (!upcoming.complete || !upcoming.naturalWidth) return;
                show(selected + 1);
                loadSlide((selected + 1) % slides.length);
            }, sections.delay * 1000);
        }
    }
    slides.forEach((_, i) => {
        const dot = make('button');
        dot.type = 'button';
        dot.setAttribute('aria-label', 'Go to slide ' + (i + 1) + ' of ' + slides.length);
        dot.addEventListener('click', () => { show(i); start(); });
        dots.append(dot);
    });
    let touchX;
    wrap.addEventListener('touchstart', event => { touchX = event.changedTouches[0].clientX; }, { passive: true });
    wrap.addEventListener('touchend', event => {
        const delta = event.changedTouches[0].clientX - touchX;
        if (Math.abs(delta) > 45) { show(selected + (delta < 0 ? 1 : -1)); start(); }
    }, { passive: true });
    let mouseX;
    let dragged = false;
    track.addEventListener('pointerdown', event => {
        if (event.pointerType === 'mouse' && event.button === 0) mouseX = event.clientX;
    });
    track.addEventListener('pointerup', event => {
        if (mouseX === undefined || event.pointerType !== 'mouse') return;
        const delta = event.clientX - mouseX;
        mouseX = undefined;
        if (Math.abs(delta) <= 45) return;
        dragged = true;
        show(selected + (delta < 0 ? 1 : -1));
        start();
        setTimeout(() => { dragged = false; }, 0);
    });
    track.addEventListener('pointerleave', () => { mouseX = undefined; });
    track.addEventListener('click', event => {
        if (!dragged) return;
        event.preventDefault();
        event.stopPropagation();
    }, true);
    reducedMotion.addEventListener('change', start);
    wrap.append(dots);
    show(0, false);
    attachEditor(wrap, isHome ? 'banner' : 'case-banner', () => selected, '编辑当前轮播图');
    observeVisibility(wrap, visible => {
        inView = visible;
        const first = slides[selected].firstElementChild;
        if (!visible || first.complete) start();
        else first.addEventListener('load', start, { once: true });
    });
    return wrap;
}

const visibilityCallbacks = new WeakMap();
const storefrontVisibility = new IntersectionObserver(entries => {
    for (const entry of entries) visibilityCallbacks.get(entry.target)(entry.isIntersecting);
});

function observeVisibility(element, callback) {
    visibilityCallbacks.set(element, callback);
    storefrontVisibility.observe(element);
}

const marqueeSpeeds = new WeakMap();
const marqueeLayout = new ResizeObserver(entries => {
    for (const entry of entries) {
        const { image, ratio, speed } = marqueeSpeeds.get(entry.target);
        const distance = entry.contentRect.width * ratio;
        const duration = Math.max(1, Math.round(distance / speed * 1000)) + 'ms';
        if (image.style.getPropertyValue('--store-motion-duration') !== duration) {
            image.style.setProperty('--store-motion-duration', duration);
        }
    }
});

function marqueeSpeed(clip, image, ratio, speed) {
    marqueeSpeeds.set(clip, { image, ratio, speed });
    marqueeLayout.observe(clip);
    observeVisibility(clip, visible => clip.classList.toggle('is-in-view', visible));
}

function artPanel(section, names, page) {
    const frame = make('div', '', section.floating ? 'store-banner-cta' : section.wide ? 'store-wide' : 'store-wrap');
    if (section.layout === 'category-showcase') frame.classList.add('store-category-showcase');
    const art = make('div', '', 'store-art');
    const image = picture(section.image, section.strip ? '' : 'Taoshuoju Furniture showroom');
    if (section.width && section.height) {
        image.width = section.width;
        image.height = section.height;
    }
    if (section.action) {
        const action = section.action === 'contact' ? quote('') : link('', destination(section.action));
        action.setAttribute('aria-label', section.action === 'contact' ? 'Click to Ask for a Surprise' : 'Company profile');
        action.append(image);
        art.append(action);
    } else art.append(image);
    if (section.strip) {
        const window = make('div', '', 'store-wall-window');
        const strip = make('div', '', 'store-wall-strip');
        strip.append(picture(section.strip, 'Taoshuoju project photos'), picture(section.strip, ''));
        window.append(strip);
        art.append(window);
        marqueeSpeed(window, strip, 1, 50);
    }
    for (const area of section.regions ?? []) {
        const name = area.target?.startsWith('group:') ? names.get(Number(area.target.slice(6))) : area.target === 'contact' ? 'Contact the supplier' : 'Products';
        const hit = area.target === 'contact' && page === 'home' ? quote('') : area.target ? link('', destination(area.target)) : make('span');
        if (area.target === 'contact' && page === 'cases') hit.dataset.quoteLink = '';
        hit.className = 'store-region';
        if (area.target) hit.setAttribute('aria-label', name || 'View products');
        hit.style.left = area.x / section.width * 100 + '%';
        hit.style.top = area.y / section.height * 100 + '%';
        hit.style.width = area.width / section.width * 100 + '%';
        hit.style.height = area.height / section.height * 100 + '%';
        if (area.image) {
            const image = picture(area.image, name || '');
            if (area.motion === 'alternate') {
                hit.classList.add('store-moving-region');
                image.style.setProperty('--store-band-width', area.naturalWidth / area.width * 100 + '%');
                image.style.setProperty('--store-band-travel', (area.width / area.naturalWidth - 1) * 100 + '%');
                marqueeSpeed(hit, image, area.naturalWidth / area.width - 1, 60);
            }
            hit.append(image);
        }
        art.append(hit);
    }
    frame.append(art);
    return frame;
}

function productCard(product) {
    const card = make('article', '', 'store-product-card');
    const href = viewUrl('products', { item: product.id });
    const media = make('div', '', 'store-product-media');
    const cover = link('', href);
    cover.setAttribute('aria-label', product.title);
    cover.className = 'store-product-cover';
    cover.append(picture(product.image, ''));
    media.append(cover);
    if (product.video) media.append(productVideoControl(media, product));
    const item = link('', href);
    item.className = 'store-product-link';
    item.append(make('h3', product.title), make('strong', product.price), make('span', 'Min. Order: ' + product.moq));
    card.append(media, item);
    return card;
}

function productGrid(items) {
    const grid = make('div', '', 'store-product-grid');
    grid.append(...items.map(productCard));
    return grid;
}

function videoPanel(section, data) {
    const panel = make('section', '', 'store-wrap store-video');
    panel.append(videoPlayer(section.video || data.video, section.image, 'Taoshuoju Furniture'));
    if (section.introduction) {
        panel.classList.add('store-video-introduction');
        const article = make('article');
        article.append(make('h2', section.introduction.title));
        for (const paragraph of section.introduction.paragraphs) article.append(make('p', paragraph));
        panel.append(article);
    }
    if (section.recommend) {
        const sidebar = make('aside');
        sidebar.append(make('h2', copy('recommendations')), make('p', 'TAOSHUOJU FURNITURE'));
        for (const item of data.featured.slice(0, 5)) {
            const entry = link('', viewUrl('products', { item: item.id }));
            entry.append(picture(item.image, ''), make('span', item.price + '/' + item.moq.replace(/^\d+\s+/, '').replace(/s$/, '')), make('small', item.moq));
            sidebar.append(entry);
        }
        panel.append(sidebar);
    }
    return panel;
}

function showSections(data, page, names) {
    const sections = page === 'home' ? orderedHome(data.home) : data[page].map((section, id) => ({ section, id }));
    const body = make('div', '', 'store-front-content');
    const available = new Map([...data.products, ...data.featured].map(product => [product.id, product]));
    sections.forEach(({ section, id: index }) => {
        if (section.hidden && !editing) return;
        let block;
        const kind = (page === 'cases' ? 'case-' : 'home-') + section.kind;
        if (section.kind === 'slides') block = carousel(section, page);
        if (section.kind === 'art') block = artPanel(section, names, page);
        if (section.kind === 'video') block = videoPanel(section, data);
        if (section.kind === 'shelf') {
            const items = byPriority(section.products.map(id => available.get(id)).filter(Boolean));
            if (items.length || editing && page === 'home') {
                block = make('section', '', 'store-wrap store-shelf');
                if (items.length) block.append(productGrid(items));
                else block.append(make('p', '这个推荐区还没有商品。'));
            }
        }
        if (!block) return;
        if (Object.hasOwn(homeBlockKinds, kind) && kind !== 'case-banner') {
            block.dataset.homeBlock = index;
            attachEditor(block, kind, index, '编辑' + (page === 'cases' ? '案例图片 ' + index : homeBlockLabel(section, index, names.get(section.group))));
            if (editing && section.hidden) block.classList.add('store-hidden-block');
        }
        body.append(block);
    });
    return body;
}

function productDetail(product) {
    const view = make('div', '', 'store-wrap store-detail');
    const info = make('div');
    info.append(link(copy('allProducts'), viewUrl('products')), make('h1', product.title), make('strong', product.price), make('p', 'Min. Order: ' + product.moq));
    if (editing && product.published === false) info.append(make('p', '已下架，访客无法查看此商品。'));
    if (product.unit) info.append(make('p', 'Price unit: ' + product.unit));
    const contact = quote(copy('contactSupplier'));
    contact.className = 'store-action';
    info.append(contact);
    const gallery = make('div', '', 'store-detail-media');
    const stage = make('div', '', 'store-detail-stage');
    const primary = picture(product.image, product.title, true);
    stage.append(primary);
    const toolbar = make('div', '', 'store-detail-thumbnails');
    for (const [index, src] of (product.gallery?.length ? product.gallery : [product.image]).entries()) {
        const option = make('button');
        option.type = 'button';
        option.setAttribute('aria-label', 'View product image ' + (index + 1));
        option.setAttribute('aria-pressed', String(index === 0));
        option.append(picture(src, ''));
        option.addEventListener('click', () => {
            if (stage.querySelector('.store-inline-close')) {
                stage.querySelector('.store-inline-close').click();
                option.focus({ preventScroll: true });
            }
            primary.src = src;
            toolbar.querySelectorAll('[aria-pressed]').forEach(button => button.setAttribute('aria-pressed', String(button === option)));
        });
        toolbar.append(option);
    }
    if (product.video) toolbar.append(productVideoControl(stage, product, true));
    gallery.append(stage, toolbar);
    view.append(gallery, info);
    attachEditor(view, 'product', product.id, '编辑此商品');
    if (product.specifications?.length || product.packaging?.length) {
        const specifications = make('section', '', 'store-detail-specifications');
        if (product.specifications?.length) {
            specifications.append(make('h2', 'Specifications'), storeFacts(product.specifications));
        }
        if (product.packaging?.length) {
            specifications.append(make('h2', 'Packaging and delivery'), storeFacts(product.packaging));
        }
        view.append(specifications);
    }
    return view;
}

function catalog(data, names, draft) {
    const selected = params.get('item');
    const product = data.featured.find(item => String(item.id) === selected) || data.products.find(item => String(item.id) === selected);
    if (product) return productDetail(product);
    if (selected) {
        const hidden = editing && draft.products.find(item => String(item.id) === selected);
        if (hidden) return productDetail(hidden);
        const unavailable = make('section', '', 'store-wrap store-catalog-heading');
        unavailable.append(make('h1', copy('unavailable')), link(copy('browse'), viewUrl('products')));
        return unavailable;
    }
    const group = Number(params.get('group'));
    const isTop = params.get('top') === '1';
    const query = (params.get('q') ?? '').trim();
    const groupInfo = data.groups.find(entry => entry.id === group);
    const keys = [group, ...(groupInfo?.children.map(entry => entry.id) ?? [])];
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const items = (isTop ? data.featured : data.products).filter(item => (!group || keys.includes(item.group)) &&
        terms.every(word => (item.title + ' ' + names.get(item.group)).toLowerCase().includes(word)));
    const panel = make('section', '', 'store-wrap store-catalog');
    const filters = make('aside', '', 'store-filters');
    const top = link(copy('top'), viewUrl('products', { top: true }));
    top.className = 'store-top-picks';
    top.prepend(icon('fa-solid fa-store'));
    if (isTop) top.setAttribute('aria-current', 'page');
    filters.append(top);
    if (isTop || group || query) filters.append(link(copy('allProducts'), viewUrl('products')));
    filters.append(make('h2', copy('categories')), groupTree(data.groups, group));
    const listing = make('div');
    const listingHeader = make('div', '', 'store-catalog-heading');
    listingHeader.append(make('h1', isTop ? copy('top') : names.get(group) || copy('allProducts')));
    if (names.has(group)) attachEditor(listingHeader, 'category', group, '编辑此分类');
    if (query) listingHeader.append(make('p', 'Search results for “' + query + '”'));
    if (!items.length) listingHeader.append(make('p', copy('noMatches')));
    const controls = make('div', '', 'store-controls');
    const grid = productGrid([]);
    const pages = make('div', '', 'store-pages');
    const pageButtons = make('div', '', 'store-page-buttons');
    const pageForm = make('form', '', 'store-go-page');
    const jump = make('input');
    jump.type = 'number';
    jump.min = '1';
    jump.required = true;
    jump.setAttribute('aria-label', 'Go to page');
    pageForm.append(make('label', 'Go to page '), make('button', 'Go'));
    pageForm.firstChild.append(jump);
    pages.append(pageButtons, pageForm);
    const sort = make('select');
    sort.setAttribute('aria-label', 'Sort products');
    sort.append(new Option('New', 'new'), new Option('Price: low to high', 'low'), new Option('Price: high to low', 'high'));
    function render(page = 0) {
        const price = item => Number((item.price || '').match(/\d+(?:\.\d+)?/)?.[0] ?? 0);
        const ordered = [...items];
        if (sort.value !== 'new') ordered.sort((a, b) => (price(a) - price(b)) * (sort.value === 'low' ? 1 : -1));
        grid.replaceChildren(...ordered.slice(page * 16, page * 16 + 16).map(productCard));
        const total = Math.ceil(ordered.length / 16);
        pageButtons.replaceChildren();
        pages.hidden = total < 2;
        jump.max = String(total);
        jump.value = String(page + 1);
        const addPage = (label, target, description) => {
            const button = make('button', label);
            button.type = 'button';
            button.setAttribute('aria-label', description);
            if (target === page) button.setAttribute('aria-current', 'page');
            button.disabled = target < 0 || target >= total;
            button.addEventListener('click', () => { render(target); listing.scrollIntoView({ block: 'start' }); });
            pageButtons.append(button);
        };
        const first = Math.max(0, Math.min(page - 2, total - 5));
        addPage('‹', page - 1, 'Previous page');
        for (let i = first; i < Math.min(total, first + 5); i++) {
            addPage(String(i + 1), i, 'Go to page ' + (i + 1));
        }
        addPage('›', page + 1, 'Next page');
    }
    pageForm.addEventListener('submit', event => {
        event.preventDefault();
        render(Number(jump.value) - 1);
        listing.scrollIntoView({ block: 'start' });
    });
    sort.addEventListener('change', () => render());
    const layout = make('div', '', 'store-layout');
    const listView = make('button', '☰');
    const galleryView = make('button', '▦');
    for (const [button, list, description] of [[listView, true, 'List view'], [galleryView, false, 'Gallery view']]) {
        button.type = 'button';
        button.title = description;
        button.setAttribute('aria-label', description);
        button.setAttribute('aria-pressed', String(!list));
        button.addEventListener('click', () => {
            grid.classList.toggle('is-list', list);
            listView.setAttribute('aria-pressed', String(list));
            galleryView.setAttribute('aria-pressed', String(!list));
        });
        layout.append(button);
    }
    controls.append(sort, layout);
    listingHeader.append(controls);
    listing.append(listingHeader, grid, pages);
    panel.append(filters, listing);
    render();
    return panel;
}

function storeFacts(fields) {
    const facts = make('dl', '', 'store-facts');
    for (const field of fields) {
        const row = make('div');
        row.append(make('dt', field.label), make('dd', field.value));
        facts.append(row);
    }
    return facts;
}

function company(data) {
    const panel = make('section', '', 'store-wrap store-company');
    attachEditor(panel, 'company', 0, '编辑公司介绍');
    const sectionNav = make('nav', '', 'store-company-nav');
    sectionNav.setAttribute('aria-label', 'Company profile');
    sectionNav.append(link(copy('overview'), '#company-overview'), link('Selected products', '#selected-products'), link('Main Markets', '#main-markets'), link('Trade Capacity', '#trade-capacity'));
    const overview = make('h1', 'COMPANY OVERVIEW');
    overview.id = 'company-overview';
    panel.append(sectionNav, overview, make('h2', 'Company Album'));
    const album = make('div', '', 'store-album');
    const media = make('div', '', 'store-album-media');
    const options = make('div', '', 'store-album-options');
    const poster = data.home.find(section => section.kind === 'video')?.image;
    const entries = [{ src: poster, label: 'Company video', video: data.video }, ...data.company.album.map((src, i) => ({ src, label: 'Company photo ' + (i + 1) }))];
    entries.forEach((entry, i) => {
        const option = make('button');
        option.type = 'button';
        option.setAttribute('aria-label', entry.label);
        option.setAttribute('aria-pressed', String(i === 0));
        option.append(picture(entry.src, ''));
        if (entry.video) option.append(make('span', '▶'));
        function show() {
            media.querySelector('video')?.pause();
            media.replaceChildren(entry.video ? videoPlayer(entry.video, entry.src, data.company.name) : picture(entry.src, entry.label, true));
            options.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button === option)));
        }
        option.addEventListener('click', show);
        options.append(option);
        if (i === 0) show();
    });
    album.append(media, options);
    panel.append(album, make('h2', 'Introduction'));
    data.company.text.forEach(paragraph => panel.append(make('p', paragraph)));
    const facts = storeFacts([...data.company.facts, { label: 'Main Products', value: data.company.mainProducts.join(', ') }]);
    const selected = make('h2', 'Selected products');
    selected.id = 'selected-products';
    const markets = make('h2', 'Main Markets');
    markets.id = 'main-markets';
    const regions = make('ul', '', 'store-company-markets');
    for (const region of data.company.markets) regions.append(make('li', region.name + ' · ' + region.share + '%'));
    const trade = make('h2', 'Trade Capacity');
    trade.id = 'trade-capacity';
    panel.append(make('h2', 'Basic Information'), facts, selected, productGrid(data.featured.slice(0, 5)), markets, regions,
        trade, storeFacts(data.company.trade), make('h2', 'Business Terms'), storeFacts(data.company.terms));
    return panel;
}

function contactRail() {
    const rail = make('aside', '', 'store-contact');
    rail.setAttribute('aria-label', 'Contact TSJ');
    const contact = quote(copy('contactSupplier'));
    const chat = link('WhatsApp', '#contact');
    chat.href = document.getElementById('mobileWhatsapp')?.href || '#contact';
    chat.target = '_blank';
    chat.rel = 'noopener';
    for (const [el, icon] of [[contact, 'fa-regular fa-envelope'], [chat, 'fa-brands fa-whatsapp']]) {
        const symbol = make('i', '', icon);
        symbol.setAttribute('aria-hidden', 'true');
        el.prepend(symbol);
    }
    rail.append(contact, chat);
    return rail;
}

function updateContact() {
    const chat = viewport.querySelector('.store-contact a');
    const current = document.getElementById('mobileWhatsapp');
    if (chat && current?.href.startsWith('https://wa.me/')) chat.href = current.href;
}

async function loadStorefront() {
    const response = await fetch('data/storefront.json');
    if (!response.ok) throw new Error('Storefront data could not be loaded.');
    return response.json();
}

function attachEditor(element, kind, id, label) {
    if (!editing || window.parent === window) return;
    const button = make('button', label, 'store-visual-edit');
    button.type = 'button';
    button.addEventListener('click', () => window.parent.postMessage({
        type: 'tsj-storefront-edit', token: params.get('draft-token'), kind, view: params.get('view'),
        id: typeof id === 'function' ? id() : id
    }, location.origin));
    element.classList.add('store-editable-section');
    element.append(button);
}

async function init(draft) {
    await window.TSJ_SITE_READY;
    const settingsPreview = params.get('draft') === '1';
    if (!settingsPreview) storefrontLanguage = window.TSJ_SITE_LANGUAGE || storefrontLanguage;
    const showSource = params.get('preview') === '1' && params.get('storefront-source') === '1';
    const data = catalogForDisplay(editing || showSource ? draft : localizeStorefront(draft, storefrontLanguage));
    const target = params.get('view');
    const section = target === 'contact' || pageNames.has(target) ? target : 'home';
    const names = new Map(data.groups.flatMap(group => [group, ...group.children]).map(group => [group.id, group.name]));
    viewport.append(header(data, section));
    if (section === 'company') viewport.append(company(data));
    else if (section === 'products') viewport.append(catalog(data, names, draft));
    else if (section !== 'contact') viewport.append(showSections(data, section, names));
    viewport.append(contactRail());
    const focus = params.get('focus');
    window.TSJ_RENDER_EDITORIAL?.(draft, focus === 'popup' && params.get('preview') === '1');
    const editTargets = [
        ['.store-header', 'brand', '编辑品牌标识'], ['#craftDetails', 'craft', '编辑做工细节'],
        ['#pricingDetails', 'pricing', '编辑价格优势'], ['#contact', 'contactSection', '编辑联系区与表单文案'],
        ['.lead-modal-card', 'popup', '编辑询盘弹窗'], ['.site-footer', 'footer', '编辑页脚'],
    ];
    for (const [selector, kind, title] of editTargets) {
        const target = document.querySelector(selector);
        if (!target || target.hidden) continue;
        attachEditor(target, kind, 0, title);
        if (focus === kind && kind !== 'popup') target.scrollIntoView({ block: 'start' });
    }
    const whatsapp = document.getElementById('mobileWhatsapp');
    if (whatsapp) new MutationObserver(updateContact).observe(whatsapp, { attributes: true, attributeFilter: ['href'] });
    document.body.classList.add('storefront-ready');
    document.body.classList.toggle('storefront-editing', editing);
    viewport.hidden = false;
    updateContact();
    const homeBlock = params.get('home-block');
    if (params.get('preview') === '1' && /^\d+$/.test(homeBlock || '')) {
        viewport.querySelector('[data-home-block="' + homeBlock + '"]')?.scrollIntoView({ block: 'start' });
    }
    if (location.hash === '#contact') document.getElementById('contact').scrollIntoView();
}

if (viewport && params.get('storefront-preview') !== '1') {
    loadStorefront().then(init).catch(error => {
        viewport.textContent = 'The storefront is temporarily unavailable. Please try again.';
        console.warn('[TSJ storefront]', error);
    });
} else if (viewport && params.get('storefront-preview') === '1' && window.parent !== window) {
    const token = params.get('draft-token');
    window.addEventListener('message', function receive(event) {
        if (event.origin !== location.origin || event.source !== window.parent ||
            event.data?.type !== 'tsj-storefront-draft' || event.data?.token !== token || !event.data?.data) return;
        window.removeEventListener('message', receive);
        init(event.data.data).then(() => window.parent.postMessage({
            type: 'tsj-storefront-rendered', token
        }, location.origin)).catch(error => console.warn('[TSJ storefront draft]', error));
    });
    window.parent.postMessage({ type: 'tsj-storefront-ready', token }, location.origin);
}
