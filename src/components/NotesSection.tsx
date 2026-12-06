import { useState } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { useNotes } from '../hooks/use-notes';
import type { Note } from '../lib/storage';
import { NoteCard } from './NoteCard';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';

interface NotesSectionProps {
    paperId: string;
    paperTitle: string;
}

export function NotesSection({ paperId, paperTitle }: NotesSectionProps) {
    const { notes, isLoading, add, update, remove, reorder } = useNotes(paperId, paperTitle);
    const [draft, setDraft] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    const handleAdd = async () => {
        if (!draft.trim()) return;
        setIsSaving(true);
        try {
            await add(draft);
            setDraft('');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <section aria-labelledby="notes-heading">
            <div className="flex items-baseline justify-between gap-4">
                <h2 id="notes-heading" className="font-serif text-xl font-semibold">
                    Notes
                    {notes.length > 0 && <span className="ml-2 font-sans text-sm font-normal text-muted-foreground">{notes.length}</span>}
                </h2>
                <p className="text-xs text-muted-foreground">Private to this browser</p>
            </div>

            <div className="mt-4">
                <Textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                            e.preventDefault();
                            handleAdd();
                        }
                    }}
                    aria-label="New note"
                    placeholder="Write a note about this paper…"
                />
                {draft.trim() && (
                    <div className="mt-2 flex items-center justify-end gap-3">
                        <span className="text-xs text-muted-foreground">Ctrl + Enter to save</span>
                        <Button variant="ghost" size="sm" onClick={() => setDraft('')} disabled={isSaving}>Discard</Button>
                        <Button size="sm" onClick={handleAdd} disabled={isSaving}>Save note</Button>
                    </div>
                )}
            </div>

            {!isLoading && notes.length > 0 && (
                <Reorder.Group axis="y" values={notes} onReorder={reorder} className="mt-6 space-y-3">
                    {notes.map(note => (
                        <NoteItem key={note.id} note={note} onUpdate={update} onDelete={remove} />
                    ))}
                </Reorder.Group>
            )}
        </section>
    );
}

interface NoteItemProps {
    note: Note;
    onUpdate: (id: string, content: string) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
}

function NoteItem({ note, onUpdate, onDelete }: NoteItemProps) {
    const dragControls = useDragControls();

    return (
        <Reorder.Item value={note} dragListener={false} dragControls={dragControls} className="relative">
            <NoteCard note={note} onUpdate={onUpdate} onDelete={onDelete} dragControls={dragControls} />
        </Reorder.Item>
    );
}
