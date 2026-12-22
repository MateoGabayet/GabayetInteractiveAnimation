import readline from 'node:readline';
import { createClient } from '@supabase/supabase-js';

const required = ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'OBJECTS_FOUNDER_USER_ID', 'OBJECTS_FOUNDER_EMAIL'];
for (const name of required) {
    if (!process.env[name]) throw Error(`${name} is not configured.`);
}

function readHidden(prompt) {
    return new Promise((resolve, reject) => {
        process.stdout.write(prompt);
        const input = process.stdin;
        let value = '';
        const onData = chunk => {
            for (const character of String(chunk)) {
                if (character === '\u0003') {
                    cleanup();
                    reject(new Error('Cancelled.'));
                } else if (character === '\r' || character === '\n') {
                    cleanup();
                    process.stdout.write('\n');
                    resolve(value);
                } else if (character === '\u007f') {
                    value = value.slice(0, -1);
                } else {
                    value += character;
                }
            }
        };
        const cleanup = () => {
            input.off('data', onData);
            if (input.isTTY) input.setRawMode(false);
            input.pause();
        };
        if (input.isTTY) input.setRawMode(true);
        input.resume();
        input.on('data', onData);
    });
}

const password = await readHidden('New founder password (8+ characters): ');
const confirmation = await readHidden('Confirm founder password: ');
if (password.length < 8 || password.length > 256) throw Error('Password must contain 8 to 256 characters.');
if (password !== confirmation) throw Error('Passwords do not match.');

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
});
const { data: userData, error: userError } = await supabase.auth.admin.getUserById(process.env.OBJECTS_FOUNDER_USER_ID);
if (userError || !userData.user || userData.user.email?.toLowerCase() !== process.env.OBJECTS_FOUNDER_EMAIL.toLowerCase()) {
    throw Error('The configured founder account could not be verified.');
}
const { error: updateError } = await supabase.auth.admin.updateUserById(process.env.OBJECTS_FOUNDER_USER_ID, { password });
if (updateError) throw Error('Supabase rejected the password update.');
console.log('Founder password updated securely. No password was stored or displayed.');
