'use client';

import { useState } from 'react';
import { objectsPreviewOnly } from '../../lib/objects-release-mode';
import type { Draft } from './design';
import ObjectsStudio from './studio';
import ObjectsWelcome from './welcome';

export default function ObjectsEntry() {
    const [mode, setMode] = useState<'welcome' | 'editor'>('welcome');
    const [resumeDraft, setResumeDraft] = useState<Draft>();
    const previewOnly = objectsPreviewOnly();

    if (mode === 'welcome') {
        return <ObjectsWelcome
            resumeDraft={resumeDraft}
            onStart={(draft) => { setResumeDraft(draft); setMode('editor'); }}
        />;
    }
    return <ObjectsStudio
        key={resumeDraft ? 'resumed' : 'blank'}
        initialDraft={resumeDraft}
        previewOnly={previewOnly}
        onWelcome={(draft) => { setResumeDraft(draft); setMode('welcome'); }}
    />;
}
