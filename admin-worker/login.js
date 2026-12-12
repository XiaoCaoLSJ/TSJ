const form = document.getElementById('loginForm');
const feedback = document.getElementById('loginError');
const submit = form.querySelector('button[type="submit"]');
const password = document.getElementById('loginPass');
let signingIn = false;
let loadingEditor = false;
let signedIn = false;

const prior = new URLSearchParams(location.search).get('login');
if (prior === 'failed') feedback.textContent = '账号或密码错误。';
if (prior === 'rate-limit') feedback.textContent = '尝试次数过多，请一分钟后重试。';

async function loadEditor(account) {
    if (loadingEditor) return;
    loadingEditor = true;
    submit.disabled = true;
    submit.textContent = '正在打开后台…';
    try {
        const { openAdmin } = await import('./admin.js?v=20261212.5');
        openAdmin(account);
    } catch {
        document.getElementById('loginView').hidden = false;
        document.getElementById('appView').hidden = true;
        feedback.textContent = '登录已成功，后台页面暂未加载。请刷新页面后重试。';
        submit.disabled = false;
        submit.textContent = '刷新后台';
    } finally {
        loadingEditor = false;
    }
}

form.addEventListener('submit', async event => {
    event.preventDefault();
    if (loadingEditor || signingIn) return;
    if (signedIn) {
        location.reload();
        return;
    }
    signingIn = true;
    submit.disabled = true;
    submit.textContent = '正在登录…';
    feedback.textContent = '';
    try {
        const data = new FormData(form);
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user: String(data.get('user') || '').trim(), password: data.get('password') }),
            signal: AbortSignal.timeout(12000)
        });
        const result = await response.json();
        if (!response.ok || result.loggedIn !== true) throw new Error(result.message || '登录暂未完成，请重试。');
        password.value = '';
        form.noValidate = true;
        signedIn = true;
        await loadEditor(result.account);
    } catch (error) {
        feedback.textContent = error.name === 'TimeoutError' || error instanceof TypeError
            ? '连接后台超时，请再点一次登录。' : error.message;
        submit.disabled = false;
        submit.textContent = '登录';
    } finally {
        signingIn = false;
    }
});

try {
    const response = await fetch('/api/session', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    const current = response.ok ? await response.json() : null;
    if (current?.loggedIn && !signingIn && !signedIn) {
        signedIn = true;
        form.noValidate = true;
        await loadEditor(current.account);
    }
} catch {
    // A slow session check must not prevent users from submitting credentials.
}
