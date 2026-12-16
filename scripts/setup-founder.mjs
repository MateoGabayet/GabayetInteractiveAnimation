import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import nextEnv from '@next/env';

nextEnv.loadEnvConfig(process.cwd(), true);

async function setup() {
    const email = process.argv[2]?.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Pass the founder email as the only argument.');
    const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(projectUrl ?? '')) throw Error('Configure the development Supabase URL first.');
    const contents = fs.readFileSync('.env.local', 'utf8');
    if (process.env.OBJECTS_FOUNDER_EMAIL && process.env.OBJECTS_FOUNDER_EMAIL.toLowerCase() !== email) {
        throw Error('A different founder email is already configured. No configuration was changed.');
    }
    let secretKey = process.env.SUPABASE_SECRET_KEY;
    if (!secretKey) {
        let clipboard;
        try { clipboard = execFileSync('/usr/bin/pbpaste', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
        catch { throw Error('The clipboard is unavailable. Copy the development secret API key and retry.'); }
        const keys = [...new Set(clipboard.match(/sb_secret_[A-Za-z0-9_-]+/g) ?? [])];
        if (keys.length !== 1) throw Error('Copy exactly one Supabase secret API key to the clipboard and retry.');
        secretKey = keys[0];
    }
    if (!/^sb_secret_[A-Za-z0-9_-]+$/.test(secretKey)) throw Error('Use the development project secret API key.');
    async function admin(path, init = {}) {
        const response = await fetch(new URL(path, projectUrl), {
            ...init, headers: { apikey: secretKey, 'Content-Type': 'application/json' },
            redirect: 'error', signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw Error(`Supabase account setup failed (HTTP ${response.status}). No credentials were displayed.`);
        return response.json();
    }
    let user;
    for (let page = 1; page <= 100; page++) {
        const result = await admin(`/auth/v1/admin/users?page=${page}&per_page=100`);
        if (!Array.isArray(result.users)) throw Error('Supabase returned an unexpected user list.');
        user = result.users.find(entry => entry.email?.toLowerCase() === email);
        if (user || result.users.length < 100) break;
        if (page === 100) throw Error('Too many accounts to configure automatically.');
    }
    if (!user) {
        if (process.env.OBJECTS_FOUNDER_USER_ID) throw Error('The configured founder account does not match this email.');
        user = await admin('/auth/v1/admin/users', { method: 'POST', body: JSON.stringify({ email, email_confirm: false }) });
        console.log('Created the founder authentication account; email ownership still requires sign-in verification.');
    } else console.log('Using the existing founder authentication account.');
    if (typeof user.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(user.id)) throw Error('Supabase did not return a valid account identity.');
    const values = {
        SUPABASE_SECRET_KEY: secretKey,
        OBJECTS_FOUNDER_USER_ID: user.id,
        OBJECTS_FOUNDER_EMAIL: email,
        OBJECTS_APP_ORIGIN: 'http://localhost:3000',
    };
    const additions = [];
    for (const [name, value] of Object.entries(values)) {
        if (process.env[name]) {
            if (name !== 'OBJECTS_APP_ORIGIN' && process.env[name] !== value) throw Error(`Existing ${name} differs. Configuration was preserved.`);
            continue;
        }
        if (new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`, 'm').test(contents)) throw Error(`${name} already has an empty assignment. No values were overwritten.`);
        const escaped = value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('$', '\\$');
        additions.push(`${name}="${escaped}"`);
    }
    if (fs.readFileSync('.env.local', 'utf8') !== contents) throw Error('Configuration changed during setup. Retry without overwriting it.');
    if (additions.length) fs.appendFileSync('.env.local', `${contents.endsWith('\n') ? '' : '\n'}${additions.join('\n')}\n`, { mode: 0o600 });
    fs.chmodSync('.env.local', 0o600);
    console.log('Founder configuration is ready. Existing environment variables were preserved; no credentials were displayed.');
    console.log('Open http://localhost:3000/objects/founder and request a sign-in link.');
}

setup().catch(error => {
    console.error(error instanceof Error && !error.message.includes('sb_secret_') && !error.message.includes('sb_publishable_')
        ? error.message : 'Founder setup failed. No credentials were displayed.');
    process.exitCode = 1;
});
