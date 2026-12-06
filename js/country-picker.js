const copy = {
    en: ['Search country or region', 'No matching region', 'Other / not listed'],
    zh: ['输入国家或地区名称', '没有匹配的地区', '其他地区'],
    es: ['Buscar país o región', 'No hay regiones que coincidan', 'Otra región'],
    ar: ['ابحث عن البلد أو المنطقة', 'لا توجد مناطق مطابقة', 'منطقة أخرى'],
    fr: ['Rechercher un pays ou une région', 'Aucune région correspondante', 'Autre région'],
    de: ['Land oder Region suchen', 'Keine passende Region', 'Andere Region'],
    ru: ['Найти страну или регион', 'Подходящих регионов нет', 'Другой регион'],
    pt: ['Pesquisar país ou região', 'Nenhuma região correspondente', 'Outra região']
};

function searchable(value) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function countryChoices(entries, language) {
    const labels = copy[language] || copy.en;
    const regions = typeof Intl.DisplayNames === 'function' && new Intl.DisplayNames(language, { type: 'region' });
    const chinese = typeof Intl.DisplayNames === 'function' && new Intl.DisplayNames('zh', { type: 'region' });
    return entries.map(entry => {
        const [value, dial, code] = entry.split('|');
        const label = code ? (language === 'en' ? value : regions?.of(code) || value) : labels[2];
        const terms = [value, label, code, dial, code ? chinese?.of(code) : copy.zh[2]];
        return { value, dial, label, search: searchable(terms.filter(Boolean).join(' ')) };
    });
}

export function createCountryPicker(select, onChange) {
    const wrap = document.createElement('div');
    const input = document.createElement('input');
    const menu = document.createElement('div');
    const list = document.createElement('ul');
    const empty = document.createElement('p');
    wrap.className = 'country-picker';
    menu.className = 'country-menu';
    menu.hidden = true;
    input.type = 'text';
    input.id = select.id + 'Search';
    input.autocomplete = 'off';
    input.enterKeyHint = 'done';
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-required', 'true');
    list.id = select.id + 'Countries';
    list.setAttribute('role', 'listbox');
    input.setAttribute('aria-controls', list.id);
    empty.setAttribute('role', 'status');
    menu.append(list, empty);
    wrap.append(input, menu);

    let entries = [];
    let matches = [];
    let active = -1;

    function close() {
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
        menu.hidden = true;
    }

    function activate(index, scroll = false) {
        list.children[active]?.setAttribute('aria-selected', 'false');
        active = index;
        const option = list.children[active];
        if (!option) {
            input.removeAttribute('aria-activedescendant');
            return;
        }
        option.setAttribute('aria-selected', 'true');
        input.setAttribute('aria-activedescendant', option.id);
        if (scroll && option.offsetTop < menu.scrollTop) menu.scrollTop = option.offsetTop;
        else if (scroll && option.offsetTop + option.offsetHeight > menu.scrollTop + menu.clientHeight) {
            menu.scrollTop = option.offsetTop + option.offsetHeight - menu.clientHeight;
        }
    }

    function show(searching) {
        const words = searching ? searchable(input.value.trim()).split(/\s+/).filter(Boolean) : [];
        matches = entries.filter(choice => words.every(word => choice.search.includes(word)));
        list.replaceChildren(...matches.map((choice, i) => {
            const option = document.createElement('li');
            option.id = list.id + '-' + i;
            option.dataset.choice = i;
            option.tabIndex = -1;
            option.textContent = choice.label;
            option.setAttribute('role', 'option');
            option.setAttribute('aria-selected', 'false');
            return option;
        }));
        active = -1;
        empty.hidden = matches.length > 0;
        menu.hidden = false;
        menu.scrollTop = 0;
        input.setAttribute('aria-expanded', 'true');
        activate(words.length && matches.length ? 0 : matches.findIndex(choice => choice.value === select.value), true);
    }

    function sync() {
        input.value = entries.find(choice => choice.value === select.value)?.label || '';
        onChange();
        close();
    }

    function choose(index) {
        if (!matches[index]) return;
        select.value = matches[index].value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function open() {
        if (select.value) input.select();
        show(!select.value);
    }

    input.addEventListener('focus', open);
    input.addEventListener('click', () => { if (menu.hidden) open(); });
    wrap.addEventListener('focusout', event => {
        if (!wrap.contains(event.relatedTarget)) close();
    });
    input.addEventListener('input', () => {
        select.value = '';
        onChange();
        show(true);
    });
    input.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (menu.hidden) show(!select.value);
            if (matches.length) {
                const next = event.key === 'ArrowDown' ? active + 1 : active < 0 ? matches.length - 1 : active - 1;
                activate(Math.min(matches.length - 1, Math.max(0, next)), true);
            }
        } else if (event.key === 'Enter' && !menu.hidden) {
            event.preventDefault();
            choose(active);
        } else if (event.key === 'Escape' && !menu.hidden) {
            event.preventDefault();
            event.stopPropagation();
            close();
        }
    });
    list.addEventListener('pointerdown', event => {
        if (event.pointerType === 'mouse') event.preventDefault();
    });
    list.addEventListener('click', event => {
        const option = event.target.closest('[data-choice]');
        if (option) choose(Number(option.dataset.choice));
    });
    select.addEventListener('change', sync);
    select.form.addEventListener('reset', () => queueMicrotask(sync));
    const label = select.labels[0];
    if (label) label.htmlFor = input.id;
    select.hidden = true;
    select.after(wrap);

    return (choices, language) => {
        entries = choices;
        const labels = copy[language] || copy.en;
        input.placeholder = labels[0];
        list.setAttribute('aria-label', label?.textContent.trim() || labels[0]);
        empty.textContent = labels[1];
        sync();
    };
}
