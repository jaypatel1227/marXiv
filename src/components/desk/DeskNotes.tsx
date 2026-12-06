import { useState, type Ref } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { Lock } from 'lucide-react';
import { useNotes } from '@/hooks/use-notes';
import type { Note } from '@/lib/storage';
import { NoteCard } from '../NoteCard';
import { Button } from '../ui/button';
import { Textarea } from '../ui/textarea';

interface DeskNotesProps {
  paperId: string;
  paperTitle: string;
  inputRef?: Ref<HTMLTextAreaElement>;
}

export default function DeskNotes({ paperId, paperTitle, inputRef }: DeskNotesProps) {
  const { notes, isLoading, add, update, remove, reorder } = useNotes(paperId, paperTitle);
  const [draft, setDraft] = useState('');

  const save = async () => {
    if (!draft.trim()) return;
    await add(draft);
    setDraft('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-baseline justify-between px-4 pt-4">
        <h2 className="text-sm font-semibold">
          Notes{notes.length > 0 && <span className="ml-1.5 font-normal text-muted-foreground">{notes.length}</span>}
        </h2>
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <Lock className="h-3 w-3" aria-hidden /> Only in this browser
        </span>
      </div>

      <div className="px-4 pt-3">
        <Textarea
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              save();
            }
          }}
          aria-label="New note"
          placeholder="A thought, a question, an equation to check…"
          className="min-h-[84px] bg-background text-sm"
        />
        <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Ctrl + Enter to save</span>
          <Button size="sm" onClick={save} disabled={!draft.trim()}>Save note</Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {!isLoading && notes.length === 0 && (
          <p className="text-sm text-muted-foreground">No notes yet. Press <kbd className="font-mono">n</kbd> to start one.</p>
        )}
        {notes.length > 0 && (
          <Reorder.Group axis="y" values={notes} onReorder={reorder} className="space-y-2">
            {notes.map((note) => <NoteItem key={note.id} note={note} onUpdate={update} onDelete={remove} />)}
          </Reorder.Group>
        )}
      </div>
    </div>
  );
}

function NoteItem({ note, onUpdate, onDelete }: {
  note: Note;
  onUpdate: (id: string, content: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const dragControls = useDragControls();
  return (
    <Reorder.Item value={note} dragListener={false} dragControls={dragControls}>
      <NoteCard note={note} onUpdate={onUpdate} onDelete={onDelete} dragControls={dragControls} />
    </Reorder.Item>
  );
}
