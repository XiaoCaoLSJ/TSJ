import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../admin-worker/login.js', import.meta.url), 'utf8');
const ok = { loggedIn: true, account: 'staff' };

async function simulate(login, session = null) {
    const calls = [];
    let submit, opened;
    const button = {};
    const fields = {
        loginError: {}, loginPass: { type: 'password', value: 'example' },
        togglePassword: {
            addEventListener(name, handler) { this[name] = handler; },
            setAttribute(name, value) { this[name] = value; }
        },
        loginForm: { querySelector: () => button, addEventListener: (_, fn) => { submit = fn; } }
    };
    const timers = new Map();
    await runInNewContext('(async () => {' + source.replace("await import('./admin.js?v=20261212.9')", 'editor') + '\n})()', {
        document: { getElementById: key => fields[key] },
        location: { search: '' }, URLSearchParams, AbortController, TypeError,
        editor: { openAdmin: account => { opened = account; } },
        FormData: class { get(key) { return key === 'user' ? 'staff' : 'example'; } },
        setTimeout(fn, ms) { timers.set(ms, fn); return ms; },
        clearTimeout(ms) { timers.delete(ms); },
        async fetch(path, options) {
            calls.push(path);
            if (path === '/api/session') return Response.json(calls.length === 1 ? {} : session);
            return login(options.signal, timers);
        }
    });
    const { togglePassword, loginPass } = fields;
    togglePassword.click();
    assert.equal(loginPass.type, 'text');
    assert.equal(togglePassword['aria-label'], '隐藏密码');
    togglePassword.click();
    assert.equal(loginPass.type, 'password');
    assert.equal(togglePassword['aria-label'], '显示密码');
    assert.equal(loginPass.value, 'example');
    togglePassword.click();
    await submit({ preventDefault() {} });
    assert.equal(loginPass.type, 'password');
    assert.equal(calls.filter(path => path === '/api/login').length, 1);
    assert.equal(timers.size, 0);
    return { opened, calls, message: fields.loginError.textContent, button };
}

test('slow login works without AbortSignal.timeout', async () => {
    const result = await simulate((signal, timers) => {
        timers.get(6000)();
        assert.equal(timers.has(12000), false);
        assert.equal(signal.aborted, false);
        return Response.json(ok);
    });
    assert.equal(result.opened, 'staff');
});

test('interrupted response recovers only the requested account', async () => {
    const disconnect = () => { throw new TypeError('network'); };
    assert.equal((await simulate(disconnect, ok)).opened, 'staff');
    const other = await simulate(disconnect, { ...ok, account: 'other' });
    assert.equal(other.opened, undefined);
    assert.match(other.message, /连接中断/);
});

test('timeout reports the deadline and restores the login button', async () => {
    const result = await simulate((signal, timers) => {
        timers.get(30000)();
        signal.throwIfAborted();
    });
    assert.match(result.message, /30 秒/);
    assert.equal(result.button.disabled, false);
});

test('explicit authentication failures never recover an existing session', async () => {
    for (const status of [401, 429]) {
        const result = await simulate(() => Response.json({ message: '拒绝' }, { status }), ok);
        assert.equal(result.calls.length, 2);
        assert.equal(result.message, '拒绝');
    }
});
