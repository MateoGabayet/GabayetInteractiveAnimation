'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ASSET_IDS } from '../../../lib/assets';
import { DRAFT_KEY, LOCAL_DESIGNS_KEY, PRODUCTS, publicationSnapshot, readLocalDesigns } from '../design';
import type { LocalDesign, PublicEntry } from '../design';
import { mergeFounderCollection } from '../founder-collection';
import SavedDesignThumbnail from '../saved-design-thumbnail';
import ManufacturingPreview from '../manufacturing-preview';
import styles from '../studio.module.css';

type Session = 'loading' | 'unconfigured' | 'signed-out' | 'signed-in' | 'error';

export default function FounderPublisher() {
    const [session, setSession] = useState<Session>('loading');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [recoveryToken, setRecoveryToken] = useState('');
    const [passwordOpen, setPasswordOpen] = useState(false);
    const [entries, setEntries] = useState<LocalDesign[]>([]);
    const [selected, setSelected] = useState<LocalDesign | null>(null);
    const [consent, setConsent] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [published, setPublished] = useState<PublicEntry | null>(null);
    const [inspectionOpen, setInspectionOpen] = useState(false);
    const [collectionImporting, setCollectionImporting] = useState(false);
    const inFlight = useRef(false);

    async function checkSession() {
        try {
            const response = await fetch('/api/objects/auth', { cache: 'no-store' });
            if (!response.ok) throw Error('Sign-in could not be checked.');
            const result = await response.json();
            setSession(!result.configured ? 'unconfigured' : result.authenticated ? 'signed-in' : 'signed-out');
        } catch { setSession('error'); }
    }

    useEffect(() => {
        void checkSession();
        const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        if (hash.get('type') === 'recovery' && hash.get('access_token')) {
            setRecoveryToken(hash.get('access_token')!);
            setPasswordOpen(true);
            setMessage('Choose a new founder password. This link is single-use.');
            window.history.replaceState(null, '', '/objects/founder');
        }
        if (new URLSearchParams(window.location.search).has('signin')) {
            setMessage('The sign-in link expired or was opened in a different browser. Request a new link here.');
            window.history.replaceState(null, '', '/objects/founder');
        }
    }, []);

    async function passwordSignIn(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setBusy(true);
        setMessage('');
        try {
            const response = await fetch('/api/objects/auth/password', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
            });
            const result = await response.json();
            if (!response.ok) throw Error(result.error);
            setPassword(''); setSession('signed-in'); setMessage('Signed in securely.');
        } catch (error) { setMessage(error instanceof Error ? error.message : 'Sign-in failed. Please try again.'); }
        finally { setBusy(false); }
    }

    async function recoverPassword(event?: React.FormEvent<HTMLFormElement>) {
        event?.preventDefault();
        setBusy(true);
        setMessage('');
        try {
            const response = await fetch('/api/objects/auth/recover', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
            });
            const result = await response.json();
            if (!response.ok) throw Error(result.error);
            setMessage('Check your email for a secure password recovery link.');
        } catch (error) { setMessage(error instanceof Error ? error.message : 'Recovery could not be started.'); }
        finally { setBusy(false); }
    }

    async function setFounderPassword(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setBusy(true);
        setMessage('');
        try {
            const response = await fetch('/api/objects/auth/set-password', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, ...(recoveryToken ? { accessToken: recoveryToken } : {}) }),
            });
            const result = await response.json();
            if (!response.ok) throw Error(result.error);
            setPassword(''); setRecoveryToken(''); setPasswordOpen(false); setSession('signed-out');
            setMessage('Password updated. Sign in with your founder email and password.');
        } catch (error) { setMessage(error instanceof Error ? error.message : 'The password could not be updated.'); }
        finally { setBusy(false); }
    }

    function importFounderCollection() {
        if (!window.confirm('Add the 20 private Founder’s Collection drafts to this browser? Existing drafts and published objects will not change.')) return;
        setCollectionImporting(true);
        try {
            const current = readLocalDesigns(localStorage.getItem(LOCAL_DESIGNS_KEY), localStorage.getItem(DRAFT_KEY), ASSET_IDS);
            const result = mergeFounderCollection(current);
            if (result.entries.length > 100) throw Error('There is not enough private library space for all 20 drafts. Remove an unused private draft first.');
            localStorage.setItem(LOCAL_DESIGNS_KEY, JSON.stringify({ version: 1, entries: result.entries }));
            setEntries(result.entries);
            setMessage(result.added ? `${result.added} Founder’s Collection drafts added privately. ${result.skipped ? `${result.skipped} already existed.` : ''}` : 'The Founder’s Collection is already in this browser.');
        } catch (error) { setMessage(error instanceof Error ? error.message : 'The Founder’s Collection could not be imported. Existing drafts were not changed.'); }
        finally { setCollectionImporting(false); }
    }

    useEffect(() => {
        if (session !== 'signed-in') return;
        function load() {
            try { setEntries(readLocalDesigns(localStorage.getItem(LOCAL_DESIGNS_KEY), localStorage.getItem(DRAFT_KEY), ASSET_IDS)); }
            catch { setMessage('Your saved designs could not be read. They have not been changed.'); }
        }
        load();
        window.addEventListener('focus', load);
        return () => window.removeEventListener('focus', load);
    }, [session]);

    async function signOut() {
        setBusy(true);
        try {
            const response = await fetch('/api/objects/auth', { method: 'DELETE' });
            if (!response.ok) throw Error('Sign-out failed. Please try again.');
            setSession('signed-out'); setSelected(null); setConsent(false); setPublished(null); setMessage('Signed out.');
        } catch (error) { setMessage(error instanceof Error ? error.message : 'Sign-out failed.'); }
        finally { setBusy(false); }
    }

    async function publish() {
        if (!selected || !consent || inFlight.current) return;
        inFlight.current = true;
        setBusy(true);
        setMessage('');
        try {
            const response = await fetch('/api/objects/publish', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ localDesignId: selected.id, consent: true, composition: { ...selected.draft, version: 1 } }),
            });
            const result = await response.json();
            if (!response.ok) {
                if (response.status === 401 || response.status === 403) { setSession('signed-out'); setConsent(false); }
                throw Error(result.error);
            }
            setPublished(result.entry);
            setConsent(false);
            setMessage(result.alreadyPublished ? 'This saved snapshot is already in the Collective Archive.' : 'Published. Your private saved design is unchanged.');
        } catch (error) { setMessage(error instanceof Error ? error.message : 'Publication could not be confirmed. You can safely retry this same design.'); }
        finally { setBusy(false); inFlight.current = false; }
    }

    return <main className={styles.shell}>
        <header className={styles.header}>
            <nav className={styles.archiveNav} aria-label="Objects navigation">
                <Link href="/objects">← My designs & studio</Link><Link href="/objects/archive">Collective Archive</Link>
            </nav>
            {session === 'signed-in' && <button disabled={busy} onClick={signOut}>Sign out</button>}
        </header>
        <div className={styles.title}><h1>Founder <em>publishing</em></h1>
            <p>Select a saved composition, review it, and choose whether to share it publicly.</p></div>
        <p role="status" className={styles.saveStatus}>{message}</p>
        {session === 'loading' && <p>Checking sign-in…</p>}
        {session === 'unconfigured' && <p>Founder publishing is not available in this environment yet. Your designs remain private.</p>}
        {session === 'error' && <div role="alert"><p>Sign-in could not be checked.</p><button onClick={checkSession}>Retry</button></div>}
        {session === 'signed-out' && !recoveryToken && <>
            <form className={styles.founderForm} onSubmit={passwordSignIn}>
                <label>Founder email<input type="email" required autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} /></label>
                <label>Password<input type="password" required minLength={8} autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} /></label>
                <button disabled={busy} type="submit">{busy ? 'Signing in…' : 'Sign in'}</button>
                <button type="button" disabled={busy} onClick={() => void recoverPassword()}>Send password recovery email</button>
                <p>Only the authorized founder can publish. Visitors can remix without signing in.</p>
            </form>
        </>}
        {(recoveryToken || (session === 'signed-in' && passwordOpen)) && <form className={styles.founderForm} onSubmit={setFounderPassword}>
            <label>New password<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /></label>
            <button disabled={busy} type="submit">{busy ? 'Updating…' : 'Set founder password'}</button>
        </form>}
        {session === 'signed-in' && <section aria-label="Choose a saved composition" className={styles.publicArchive}>
            <h2>My saved compositions</h2>
            <p>Nothing is shared until you select a design and explicitly publish it.</p>
            <button type="button" disabled={busy || collectionImporting} onClick={importFounderCollection}>{collectionImporting ? 'Preparing drafts…' : 'Add Founder’s Collection · 20 private drafts'}</button>
            {!entries.length && <p>No saved designs in this browser yet. <Link href="/objects">Create and save a composition</Link>.</p>}
            <ul className={styles.publicGrid}>{entries.map((entry, index) => <li key={entry.id}>
                <button className={styles.designCard} disabled={busy} aria-pressed={selected?.id === entry.id}
                    onClick={() => { setSelected(entry); setConsent(false); setPublished(null); setInspectionOpen(false); setMessage(''); }}>
                    <SavedDesignThumbnail draft={entry.draft} />
                                    <span className={styles.designMeta}><strong>{entry.name ?? PRODUCTS[entry.draft.product].label} · Local draft {String(index + 1).padStart(3, '0')}</strong>
                        <span className={styles.designOpen}>{selected?.id === entry.id ? 'Selected for review' : 'Select for publication'}</span></span>
                </button>
            </li>)}</ul>
            {selected && <section className={styles.publicationReview} aria-label="Review publication">
                <h2>Review this {PRODUCTS[selected.draft.product].label.toLowerCase()}</h2>
                <SavedDesignThumbnail draft={publicationSnapshot({ ...selected.draft, version: 1 }, ASSET_IDS).composition} />
                <p>Both sides and any continuous wrap for this product will be public and available for others to remix. Other products in this saved draft stay private.</p>
                {selected.draft.remixOf && <p>This will be a new numbered composition linked to its original.</p>}
                {published ? <div role="status"><h3>OBJECT No. {published.number.padStart(6, '0')}</h3>
                    <Link href="/objects/archive">View in the Collective Archive ↗</Link></div> : <>
                    <label className={styles.consent}><input type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)} />
                        I consent to publish this composition publicly and allow visitors to remix a copy.</label>
                    <button className={styles.primary} disabled={!consent || busy} onClick={publish}>{busy ? 'Publishing…' : 'Publish this composition'}</button>
                    <button type="button" onClick={() => setInspectionOpen(true)} disabled={busy}>Inspect manufacturing files</button>
                </>}
            </section>}
        </section>}
        {session === 'signed-in' && selected && inspectionOpen && <ManufacturingPreview draft={selected.draft} onClose={() => setInspectionOpen(false)} />}
    </main>;
}
