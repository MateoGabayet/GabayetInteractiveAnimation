import readline from 'node:readline';

const required = ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'OBJECTS_FOUNDER_USER_ID'];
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

const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(process.env.OBJECTS_FOUNDER_USER_ID)}`, {
    method: 'PUT',
    headers: {
        apikey: process.env.SUPABASE_SECRET_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
        'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password }),
});
if (!response.ok) throw Error('Supabase rejected the password update.');
console.log('Founder password updated securely. No password was stored or displayed.');
