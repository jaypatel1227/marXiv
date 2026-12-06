import { useState } from 'react';
import type { DragControls } from 'framer-motion';
import { GripVertical } from 'lucide-react';
import type { Note } from '../lib/storage';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';

interface NoteCardProps {
    note: Note;
    onUpdate: (id: string, content: string) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
    dragControls?: DragControls;
}

export function NoteCard({ note, onUpdate, onDelete, dragControls }: NoteCardProps) {
    const [isEditing, setIsEditing] = useState(false);
    const [editContent, setEditContent] = useState(note.content);
    const [isSaving, setIsSaving] = useState(false);

    const handleSave = async () => {
        if (!editContent.trim()) return;
        setIsSaving(true);
        try {
            await onUpdate(note.id, editContent);
            setIsEditing(false);
        } finally {
            setIsSaving(false);
        }
    };

    const handleCancel = () => {
        setEditContent(note.content);
        setIsEditing(false);
    };

    const timestamp = new Date(note.updatedAt).toLocaleString(undefined, {
        day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });

    return (
        <div className="group flex gap-2 rounded-md border border-border bg-surface py-3 pr-4 pl-1">
            <button
                type="button"
                aria-label="Drag to reorder"
                className="flex w-6 shrink-0 cursor-grab touch-none items-start justify-center pt-0.5 text-muted-foreground/50 hover:text-muted-foreground active:cursor-grabbing"
                onPointerDown={(e) => dragControls?.start(e)}
            >
                <GripVertical className="h-4 w-4" />
            </button>

            <div className="min-w-0 flex-1">
                {isEditing ? (
                    <div className="space-y-2">
                        <Textarea
                            value={editContent}
                            onChange={(e) => setEditContent(e.target.value)}
                            aria-label="Edit note"
                            autoFocus
                        />
                        <div className="flex justify-end gap-2">
                            <Button variant="ghost" size="sm" onClick={handleCancel} disabled={isSaving}>Cancel</Button>
                            <Button size="sm" onClick={handleSave} disabled={isSaving || !editContent.trim()}>Save</Button>
                        </div>
                    </div>
                ) : (
                    <>
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{note.content}</p>
                        <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
                            <span className="tabular">{timestamp}{note.updatedAt !== note.createdAt && ' · edited'}</span>
                            <button onClick={() => setIsEditing(true)} className="hover:text-foreground hover:underline underline-offset-2">Edit</button>
                            <button onClick={() => onDelete(note.id)} className="hover:text-destructive hover:underline underline-offset-2">Delete</button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
