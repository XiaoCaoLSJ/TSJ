const form = document.getElementById('loginForm');
const feedback = document.getElementById('loginError');
const submit = form.querySelector('button[type="submit"]');
const password = document.getElementById('loginPass');
const togglePassword = document.getElementById('togglePassword');

function showPassword(visible) {
    password.type = visible ? 'text' : 'password';
    togglePassword.title = visible ? '隐藏密码' : '显示密码';
    togglePassword.setAttribute('aria-label', togglePassword.title);
}

togglePassword.addEventListener('mousedown', event => event.preventDefault());
togglePassword.addEventListener('click', () => showPassword(password.type === 'password'));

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
        const { openAdmin } = await import('./admin.js?v=20261212.9');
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

async function requestJson(path, options, timeout) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        const response = await fetch(path, { ...options, cache: 'no-store', signal: controller.signal });
        const result = await response.json().catch(error => {
            if (error.name === 'AbortError' || error instanceof TypeError) throw error;
            return null;
        });
        if (!response.ok || !result) {
            throw new Error(result?.message || '后台暂时无法响应，请稍后重试。');
        }
        return result;
    } finally {
        clearTimeout(timer);
    }
}

async function signIn(data) {
    const user = String(data.get('user') || '').trim();
    const slow = setTimeout(() => { submit.textContent = '连接较慢，正在等待后台响应…'; }, 6000);
    try {
        return await requestJson('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user, password: data.get('password') })
        }, 30000);
    } catch (error) {
        if (error.name !== 'AbortError' && !(error instanceof TypeError)) throw error;
        clearTimeout(slow);
        // The browser may have received the session cookie before the response was interrupted.
        submit.textContent = '正在确认登录状态…';
        const current = await requestJson('/api/session', {}, 6000).catch(() => null);
        if (current?.loggedIn === true && current.account === user) return current;
        throw new Error(error.name === 'AbortError'
            ? '等待后台响应超过 30 秒，请检查网络后重试。'
            : '与后台的连接中断，请检查网络后重新登录。');
    } finally {
        clearTimeout(slow);
    }
}

form.addEventListener('submit', async event => {
    event.preventDefault();
    if (loadingEditor || signingIn) return;
    if (signedIn) {
        location.reload();
        return;
    }
    showPassword(false);
    signingIn = true;
    submit.disabled = true;
    submit.textContent = '正在登录…';
    feedback.textContent = '';
    try {
        const result = await signIn(new FormData(form));
        if (result.loggedIn !== true) throw new Error(result.message || '登录暂未完成，请重试。');
        password.value = '';
        form.noValidate = true;
        signedIn = true;
        await loadEditor(result.account);
    } catch (error) {
        feedback.textContent = error.message;
        submit.disabled = false;
        submit.textContent = '登录';
    } finally {
        signingIn = false;
    }
});

try {
    const current = await requestJson('/api/session', {}, 6000);
    if (current?.loggedIn && !signingIn && !signedIn) {
        signedIn = true;
        form.noValidate = true;
        await loadEditor(current.account);
    }
} catch {
    // A slow session check must not prevent users from submitting credentials.
}
