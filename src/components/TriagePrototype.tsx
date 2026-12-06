// Direction 3 comparison prototype. Other visual directions live on separate
// branches; persistence is intentional to demonstrate the local reading flow.
import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRight, ArrowUpRight, BookOpen, Bookmark, Check, CheckCheck, ChevronDown, ChevronRight, CircleHelp, Clock3, Coffee, ExternalLink, FileText, FolderOpen, Inbox, Keyboard, Layers3, LockKeyhole, Moon, NotebookPen, Plus, Search, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Sun, Trash2, Undo2, Upload, X } from 'lucide-react';
import { useReadingShelf, useStorage } from '../hooks/use-storage';
import { useNotes } from '../hooks/use-notes';
import { demoPapers, demoShelf, type DeckPaper } from '../lib/triage-demo';
import type { SettingsSchema } from '../lib/storage';
import '../styles/triage-prototype.css';

type View = 'deck' | 'shelf' | 'notes' | 'settings';
type ShelfStatus = SettingsSchema['readingShelf'][string]['status'];

function PaperNotes({ paper }: { paper: DeckPaper }) {
  const { notes, add, update, remove } = useNotes(paper.id, paper.title);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  return <section className="paper-notes">
    <div className="section-label"><NotebookPen size={16} /> Your notes <span className="count">{notes.length}</span><LockKeyhole size={13} /></div>
    <p className="muted small">A place for the ideas you want to come back to. Only on this device.</p>
    {notes.map(note => <div className="saved-note" key={note.id}>
      {editing === note.id ? <><textarea aria-label="Edit note" value={editText} onChange={e => setEditText(e.target.value)} /><button className="btn small-btn" onClick={async () => { if (editText.trim()) { await update(note.id, editText.trim()); setEditing(null); } }}>Save changes</button></> : <><p>{note.content}</p><div className="note-tools"><button onClick={() => { setEditing(note.id); setEditText(note.content); }}>Edit</button><button onClick={() => remove(note.id)} aria-label="Delete note"><Trash2 size={13} /></button></div></>}
    </div>)}
    <textarea aria-label="New note" placeholder="What’s interesting about this paper?" value={draft} onChange={e => setDraft(e.target.value)} />
    <button className="btn small-btn" disabled={!draft.trim()} onClick={async () => { await add(draft.trim()); setDraft(''); }}>Save note <Plus size={14} /></button>
  </section>;
}

export default function TriagePrototype({ initialView = 'deck' }: { initialView?: View }) {
  const storage = useStorage();
  const { shelf, saveShelf, ready, error } = useReadingShelf(demoShelf);
  const [view, setView] = useState<View>(initialView);
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('All topics');
  const [filter, setFilter] = useState('All papers');
  const [selected, setSelected] = useState<DeckPaper | null>(null);
  const [appearance, setAppearance] = useState(false);
  const [help, setHelp] = useState(false);
  const [toast, setToast] = useState('');
  const [lastShelf, setLastShelf] = useState<SettingsSchema['readingShelf'] | null>(null);
  const [keyDraft, setKeyDraft] = useState('');
  const [showKey, setShowKey] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const dark = storage.theme !== 'swiss';
  const matches = (p: DeckPaper) => `${p.title} ${p.authors} ${p.topic}`.toLowerCase().includes(query.toLowerCase()) && (topic === 'All topics' || p.topic === topic);
  const deck = demoPapers.filter(p => !shelf[p.id] && matches(p));
  const current = deck[0];
  const saved = demoPapers.filter(p => shelf[p.id] && shelf[p.id].status !== 'skip' && matches(p));
  const reading = saved.filter(p => shelf[p.id].status === 'reading');
  const queue = saved.filter(p => shelf[p.id].status === 'queue');
  const completed = saved.filter(p => shelf[p.id].status === 'done');
  const visibleShelf = filter === 'Reading' ? reading : filter === 'Queued' ? queue : filter === 'Finished' ? completed : filter === 'Skipped' ? demoPapers.filter(p => shelf[p.id]?.status === 'skip' && matches(p)) : saved;

  useEffect(() => { if (!localStorage.getItem('theme')) storage.setTheme('swiss'); }, []);
  useEffect(() => { setKeyDraft(storage.apiCredentials.find(c => c.provider === 'openrouter')?.key || ''); }, [storage.apiCredentials]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 4500); return () => clearTimeout(timer); }, [toast]);
  function notify(message: string) { setToast(message); }
  function movePaper(paper: DeckPaper, status: ShelfStatus) {
    if (!ready) return;
    setLastShelf(shelf);
    saveShelf({ ...shelf, [paper.id]: { status, progress: status === 'done' ? 100 : shelf[paper.id]?.progress || 0 } });
    notify(status === 'queue' ? 'Added to your reading queue' : status === 'skip' ? 'Paper skipped. You can always undo.' : status === 'done' ? 'Another paper, another perspective. Finished!' : 'Added to Read now');
  }
  function undo() { if (lastShelf) { saveShelf(lastShelf); setLastShelf(null); notify('Last decision undone'); } }
  function navigate(next: View) { setView(next); setQuery(''); setTopic('All topics'); window.history.replaceState({}, '', next === 'settings' ? '/settings' : next === 'deck' ? '/' : `/?view=${next}`); }
  useEffect(() => { const requested = new URLSearchParams(window.location.search).get('view'); if (requested === 'shelf' || requested === 'notes') setView(requested); }, []);
  useEffect(() => {
    const titles: Record<View, string> = { deck: 'The deck', shelf: 'Your shelf', notes: 'Your notes', settings: 'Your space' };
    document.title = `${titles[view]} · marXiv`;
  }, [view]);
  useEffect(() => {
    if (!selected && !help && !appearance) return;
    const panel = document.querySelector<HTMLElement>(help ? '.shortcuts-modal' : selected ? '.paper-drawer' : '.appearance-popover');
    if (!panel) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const backgrounds = document.querySelectorAll<HTMLElement>('.app-sidebar, .app-workspace');
    backgrounds.forEach(element => { element.inert = Boolean(selected || help); });
    panel.tabIndex = -1;
    panel.focus({ preventScroll: true });
    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const controls = Array.from(panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex="0"]')).filter(element => element.offsetParent !== null);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel)) { event.preventDefault(); first.focus(); }
    };
    const containFocus = (event: FocusEvent) => { if (event.target instanceof Node && !panel.contains(event.target)) panel.focus({ preventScroll: true }); };
    document.addEventListener('keydown', trapTab, true);
    document.addEventListener('focusin', containFocus);
    return () => {
      document.removeEventListener('keydown', trapTab, true);
      document.removeEventListener('focusin', containFocus);
      backgrounds.forEach(element => { element.inert = false; });
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [selected, help, appearance]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Never consume browser/system shortcuts such as Ctrl+R or Cmd+S.
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (event.key === 'Escape') { setSelected(null); setHelp(false); setAppearance(false); return; }
      if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable]')) return;
      if (event.key === '/') { event.preventDefault(); searchRef.current?.focus(); }
      if (event.key === '?') setHelp(v => !v);
      if (selected || help || appearance) return;
      if (event.key.toLowerCase() === 'z') undo();
      if (view === 'deck' && current && ready) {
        if (event.key.toLowerCase() === 'q') movePaper(current, 'queue');
        if (event.key.toLowerCase() === 's') movePaper(current, 'skip');
        if (event.key.toLowerCase() === 'r') { movePaper(current, 'reading'); setSelected(current); }
        if (event.key.toLowerCase() === 'n') setSelected(current);
      }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [view, current, shelf, lastShelf, selected, help, appearance, ready]);
  async function exportBackup() {
    const blob = new Blob([await storage.exportData()], { type: 'application/json' }); const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'marxiv-local-backup.json'; a.click(); URL.revokeObjectURL(url); notify('Local backup downloaded');
  }
  const cover = (paper: DeckPaper) => <div className={`paper-cover ${paper.color}`}><span>{paper.category} <ArrowUpRight size={15} /></span><div className="cover-drawing"><i /><i /><i /><i /><i /></div><strong>{paper.title.split(':')[0]}</strong><span>{paper.year} <span>arXiv</span></span></div>;

  return <div className={`triage-app ${dark ? 'night' : 'day'} font-${storage.font}`}>
    <aside className="app-sidebar">
      <a className="brand" href="/" aria-label="marXiv home"><span className="brand-mark"><Layers3 size={23} strokeWidth={1.8} /></span>marXiv<span className="brand-dot">.</span></a>
      <div className="workspace"><span className="workspace-avatar">Y</span><div>Your reading space<small>No account needed</small></div><ChevronDown size={15} /></div>
      <div className="nav-label">Your library</div>
      <nav><button className={view === 'deck' ? 'active' : ''} onClick={() => navigate('deck')}><Inbox size={18} />Triage deck<span className="nav-count">{demoPapers.filter(p => !shelf[p.id]).length}</span></button><button className={view === 'shelf' ? 'active' : ''} onClick={() => navigate('shelf')}><BookOpen size={18} />Reading shelf<span className="nav-count">{Object.values(shelf).filter(p => p.status !== 'skip').length}</span></button><button className={view === 'notes' ? 'active' : ''} onClick={() => navigate('notes')}><NotebookPen size={18} />My notes</button></nav>
      <div className="nav-label topic-label">Explore your interests</div><nav className="topics">{['All topics', 'Neural architectures', 'Efficient learning', 'Alignment', 'Generative models'].map((t, i) => <button className={topic === t && view === 'deck' ? 'topic-active' : ''} key={t} onClick={() => { navigate('deck'); setTopic(t); }}><span className={`topic-dot dot-${i}`} />{t}</button>)}</nav>
      <div className="sidebar-bottom"><div className="privacy-card"><ShieldCheck size={20} /><strong>A little space, just for you.</strong><p>Your notes, keys and reading history stay on this device.</p><span><i /> Local & private</span></div><button className={`settings-nav ${view === 'settings' ? 'active' : ''}`} onClick={() => navigate('settings')}><Settings2 size={17} />Settings & data<ChevronRight size={14} /></button><button className="help-nav" onClick={() => setHelp(true)}><CircleHelp size={16} />Make yourself at home<kbd>?</kbd></button></div>
    </aside>
    <div className="app-workspace">
      <header className="topbar"><div className="breadcrumb">Your library <ChevronRight size={13} /><strong>{view === 'deck' ? 'Triage deck' : view === 'shelf' ? 'Reading shelf' : view === 'notes' ? 'My notes' : 'Settings & data'}</strong></div><div className="topbar-actions"><span className="demo-label">Direction 03 · Demo collection</span><button aria-label="Appearance" className="icon-button" onClick={() => setAppearance(!appearance)}>{dark ? <Moon size={18} /> : <Sun size={18} />}</button><button className="local-avatar" onClick={() => navigate('settings')} aria-label="Your local settings">Y</button></div></header>
      <main className="main-content">
        {view !== 'settings' && <><div className="page-heading"><div><div className="eyebrow"><span className="tiny-rule" />Less collecting. More connecting.</div><h1>{view === 'deck' ? 'Find your next rabbit hole.' : view === 'shelf' ? 'Good ideas, within reach.' : 'Leave a little of your thinking.'}</h1><p>{view === 'deck' ? 'A few papers. A fresh perspective. Make room for what matters.' : view === 'shelf' ? 'Pick up a thread, follow an idea, or start something new.' : 'Your private notebook, one paper at a time.'}</p></div><div className="heading-stamp"><Coffee size={25} strokeWidth={1.4} /><span>A good day<br />to be curious.</span></div></div><div className="view-toolbar"><div className="view-tabs"><button className={view === 'deck' ? 'selected' : ''} onClick={() => navigate('deck')}><Layers3 size={16} />The deck <span>{deck.length}</span></button><button className={view === 'shelf' ? 'selected' : ''} onClick={() => navigate('shelf')}><BookOpen size={16} />Your shelf <span>{saved.length}</span></button>{view === 'notes' && <button className="selected"><NotebookPen size={16} />Notes</button>}</div><label className="search-field"><Search size={16} /><input ref={searchRef} value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a paper or idea…" aria-label="Find a paper or idea" /><kbd>/</kbd></label></div></>}
        {view === 'deck' && <div className="deck-layout"><section className="deck-section"><div className="section-header"><div><span className="status-dot" /><strong>Your next discovery</strong><span className="muted">{topic === 'All topics' ? 'Curated arXiv papers' : topic}</span></div><button className="text-button" disabled={!lastShelf} onClick={undo}><Undo2 size={14} />Undo</button></div>
          {current ? <><div className="deck-stack"><div className="stack-layer layer-two" /><div className="stack-layer layer-one" /><article className="discovery-card" key={current.id}><div className="card-topline"><span className={`category-tag ${current.color}`}>{current.category}</span><span>{current.topic}</span><span className="paper-number">{String(demoPapers.indexOf(current) + 1).padStart(2, '0')} <span>/ {String(demoPapers.length).padStart(2, '0')}</span></span></div><div className="card-art"><div className="network-art"><span /><span /><span /><span /><span /><span /><span /><span /><span /></div><div><span className="art-caption">Different paths.<br />New possibilities.</span><span className="art-footnote">{current.topic}</span></div><ArrowUpRight size={28} strokeWidth={1} /></div><div className="discovery-body"><div className="paper-meta">arXiv:{current.id} <span>•</span> {current.year} <span>•</span> <Clock3 size={13} /> ~{current.minutes} min read</div><h2>{current.title}</h2><p className="authors">{current.authors}</p><div className="abstract-label">The abstract</div><p className="paper-abstract">{current.summary}</p><div className="card-links"><button onClick={() => setSelected(current)}><NotebookPen size={15} />Take a closer look <ArrowRight size={15} /></button><a href={`https://arxiv.org/abs/${current.id}`} target="_blank" rel="noreferrer">View on arXiv <ExternalLink size={13} /></a></div></div></article></div><div className="triage-actions"><button className="skip-action" disabled={!ready} onClick={() => movePaper(current, 'skip')}><X size={18} /><span>Not for me</span><kbd>S</kbd></button><button className="queue-action" disabled={!ready} onClick={() => movePaper(current, 'queue')}><Bookmark size={18} /><span>Queue for later</span><kbd>Q</kbd></button><button className="read-action" disabled={!ready} onClick={() => { movePaper(current, 'reading'); setSelected(current); }}><BookOpen size={18} /><span>Read now</span><kbd>R</kbd></button></div><div className="deck-caption"><Keyboard size={14} />A small decision is all it takes. <button onClick={() => setHelp(true)}>Try the keyboard shortcuts <ArrowUpRight size={12} /></button></div></> : <div className="empty-state"><CheckCheck size={45} /><h2>{query || topic !== 'All topics' ? 'No papers in this corner.' : 'A clear deck. A curious mind.'}</h2><p>{query ? 'Try another title, author, or idea.' : 'Your next read is waiting on your shelf.'}</p><button className="btn" onClick={() => navigate('shelf')}>Visit your shelf <ArrowRight size={16} /></button></div>}
        </section><aside className="right-rail"><section className="session-card"><span className="mini-label">A little momentum</span><div className="session-numbers"><strong>{Object.values(shelf).filter(p => p.status !== 'skip').length}<span>papers on your shelf</span></strong><div className="mini-books"><i /><i /><i /><i /></div></div><div className="mini-progress"><i style={{ width: `${Math.round(Object.keys(shelf).length / demoPapers.length * 100)}%` }} /></div><div className="progress-caption">{Object.keys(shelf).length} of {demoPapers.length} sorted <span>No rush.</span></div></section><section className="continue-card"><div className="section-header"><strong>Pick up where you left off</strong><BookOpen size={16} /></div>{reading[0] ? <button className="continue-paper" onClick={() => setSelected(reading[0])}><div className={`mini-cover ${reading[0].color}`}><Layers3 size={26} strokeWidth={1} /></div><span><small>{reading[0].topic}</small><strong>{reading[0].title.split(':')[0]}</strong><span className="progress-line"><i style={{ width: `${shelf[reading[0].id].progress}%` }} /></span><small>{shelf[reading[0].id].progress}% explored <ArrowRight size={13} /></small></span></button> : <p className="muted small">Choose “Read now” to start your first paper.</p>}</section><section className="up-next"><div className="section-header"><strong>Still in the deck</strong><span className="count">{Math.max(deck.length - 1, 0)}</span></div>{deck.slice(1, 4).map((p, i) => <button key={p.id} onClick={() => setSelected(p)}><span className={`next-number ${p.color}`}>{String(i + 2).padStart(2, '0')}</span><span><strong>{p.title.split(':')[0]}</strong><small>{p.topic} · {p.year}</small></span><ChevronRight size={14} /></button>)}</section><section className="thought-card"><span className="quote-mark">“</span><p>The best paper is the one<br />you actually read.</p><span>Your queue can wait. Your curiosity can’t.</span></section><a className="browse-link" href="/search">Explore more on arXiv <ArrowUpRight size={15} /></a></aside></div>}
        {view === 'shelf' && <section className="shelf-view"><div className="shelf-overview"><div><span className="mini-label">Your reading rhythm</span><h2>One idea leads to another.</h2><p>Keep the interesting ones close.</p></div><div className="shelf-stats"><div><strong>{reading.length}</strong><span>Reading now</span></div><div><strong>{queue.length}</strong><span>In the queue</span></div><div><strong>{completed.length}</strong><span>Finished</span></div></div></div><div className="shelf-filter">{['All papers', 'Reading', 'Queued', 'Finished', 'Skipped'].map(f => <button className={filter === f ? 'selected' : ''} onClick={() => setFilter(f)} key={f}>{f}{f === 'All papers' && <span>{saved.length}</span>}</button>)}<span className="shelf-sort"><SlidersHorizontal size={14} />Your collection</span></div><div className="books-grid">{visibleShelf.map(p => <article className="shelf-book" key={p.id}><button className="cover-button" onClick={() => setSelected(p)} aria-label={`Read ${p.title}`}>{cover(p)}</button><div className="book-details"><div className="book-status">{shelf[p.id].status === 'reading' ? <><span className="status-dot" />Reading now</> : shelf[p.id].status === 'done' ? <><CheckCheck size={13} />Finished</> : shelf[p.id].status === 'skip' ? 'Skipped' : <><Bookmark size={12} />Up next</>}<span>{p.minutes} min</span></div><button className="book-title" onClick={() => setSelected(p)}>{p.title}</button><p>{p.authors.split(',')[0]}{p.authors.includes(',') ? ' et al.' : ''}</p>{shelf[p.id].status === 'reading' ? <><div className="progress-line"><i style={{ width: `${shelf[p.id].progress}%` }} /></div><button className="resume-link" onClick={() => setSelected(p)}>Continue reading <span>{shelf[p.id].progress}% <ArrowRight size={14} /></span></button></> : <button className="resume-link" onClick={() => setSelected(p)}>{shelf[p.id].status === 'done' ? 'Revisit paper' : 'Open paper'}<ArrowUpRight size={14} /></button>}</div></article>)}</div>{!visibleShelf.length && <div className="empty-state"><BookOpen size={36} /><h2>A little room for something good.</h2><p>Sort a paper from the deck to give it a home here.</p><button className="btn" onClick={() => navigate('deck')}>Back to the deck</button></div>}<div className="shelf-footer"><LockKeyhole size={14} /> Your shelf lives on this device. <button onClick={() => navigate('settings')}>Make a backup <ArrowRight size={13} /></button></div></section>}
        {view === 'notes' && <div className="notebook-grid"><div className="notebook-intro"><NotebookPen size={25} /><h2>Ideas worth keeping.</h2><p>Open any paper to add a note. Your thoughts will find a home here.</p><button className="text-button" onClick={() => navigate('shelf')}>Browse your shelf <ArrowRight size={14} /></button></div>{demoPapers.map(p => <NotebookCard key={p.id} paper={p} onOpen={() => setSelected(p)} />)}</div>}
        {view === 'settings' && <section className="settings-view"><div className="page-heading"><div><div className="eyebrow"><span className="tiny-rule" />Make room for your way of reading.</div><h1>Your space. Your preferences.</h1><p>A few small adjustments. Everything stays on this device.</p></div><Settings2 size={33} strokeWidth={1.2} /></div><div className="settings-layout"><div><section className="settings-panel"><div className="settings-title"><Sun size={20} /><div><h2>A comfortable place to read</h2><p>Settle into a look that feels like you.</p></div></div><label className="field-label">Appearance</label><div className="appearance-options"><button className={!dark ? 'selected' : ''} onClick={() => storage.setTheme('swiss')}><div className="theme-sample light-sample"><i /><span /><span /></div><span>Daylight <Sun size={15} />{!dark && <Check size={15} />}</span></button><button className={dark ? 'selected' : ''} onClick={() => storage.setTheme('research')}><div className="theme-sample dark-sample"><i /><span /><span /></div><span>After hours <Moon size={15} />{dark && <Check size={15} />}</span></button></div><label className="field-label" htmlFor="reading-font">Reading typeface</label><select id="reading-font" value={storage.font} onChange={e => storage.setFont(e.target.value as typeof storage.font)}><option value="research">Clear sans · Everyday reading</option><option value="editorial">Literary serif · Longer reads</option><option value="raw">Monospace · A measured pace</option><option value="modern-art">Modern sans · A fresh start</option></select></section><section className="settings-panel"><div className="settings-title"><Sparkles size={20} /><div><h2>Bring your own intelligence</h2><p>Your OpenRouter key, under your control.</p></div><span className="optional-tag">Optional</span></div><label className="field-label" htmlFor="openrouter-key">OpenRouter API key</label><div className="key-input"><input id="openrouter-key" type={showKey ? 'text' : 'password'} placeholder="sk-or-…" value={keyDraft} onChange={e => setKeyDraft(e.target.value)} autoComplete="off" /><button onClick={() => setShowKey(!showKey)}>{showKey ? 'Hide' : 'Show'}</button></div><p className="small muted">Stored in your browser. Your browser connects directly to OpenRouter for AI features. This mockup does not make AI requests.</p><div className="settings-actions"><button className="btn small-btn" onClick={() => { storage.setApiCredentials(keyDraft.trim() ? [{ provider: 'openrouter', key: keyDraft.trim() }] : []); notify(keyDraft.trim() ? 'OpenRouter key saved on this device' : 'OpenRouter key removed'); }}>Save key <LockKeyhole size={13} /></button><a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">Get a key <ArrowUpRight size={13} /></a></div></section><section className="settings-panel"><div className="settings-title"><FolderOpen size={20} /><div><h2>A shelf you can take with you</h2><p>Export or restore a local JSON backup.</p></div></div><p className="small muted">Includes notes, reading progress, your queue, preferences and API credentials. Keep your backup private. Import replaces existing local data.</p><div className="settings-actions"><button className="btn" onClick={exportBackup}><ArrowDownToLine size={16} />Export backup</button><button className="btn secondary" onClick={() => importRef.current?.click()}><Upload size={16} />Import backup</button></div><input ref={importRef} type="file" accept="application/json,.json" hidden onChange={async e => { const file = e.target.files?.[0]; if (!file) return; if (!window.confirm('Replace the notes, shelf and settings on this device with this backup?')) return; try { await storage.importData(await file.text()); window.location.reload(); } catch { notify('This backup could not be imported. Choose a valid marXiv JSON file.'); } e.target.value = ''; }} /></section></div><aside className="settings-aside"><ShieldCheck size={32} strokeWidth={1.3} /><h2>Private by nature.<br />Not by permission.</h2><p>No account. No tracking. No sync server. Your reading life belongs to you.</p><ul><li><Check size={14} />Notes stay in your browser</li><li><Check size={14} />Keys never touch our server</li><li><Check size={14} />Backups are local files</li></ul><div className="aside-divider" /><Keyboard size={21} /><h3>Find your flow.</h3><p>Keep your hands on the keyboard, and your mind on the ideas.</p><button className="text-button" onClick={() => setHelp(true)}>See all shortcuts <ArrowRight size={14} /></button></aside></div></section>}
        <footer className="app-footer"><span>marXiv <span>·</span> A home for your curiosity.</span><span><ShieldCheck size={13} />Local-first. Always.</span></footer>
      </main>
    </div>
    {appearance && <div className="appearance-popover"><div className="section-header"><strong>Make yourself comfortable</strong><button className="icon-button" aria-label="Close appearance" onClick={() => setAppearance(false)}><X size={15} /></button></div><div className="quick-theme"><button className={!dark ? 'selected' : ''} onClick={() => storage.setTheme('swiss')}><Sun size={17} />Daylight</button><button className={dark ? 'selected' : ''} onClick={() => storage.setTheme('research')}><Moon size={17} />After hours</button></div><label className="field-label" htmlFor="quick-font">Reading font</label><select id="quick-font" value={storage.font} onChange={e => storage.setFont(e.target.value as typeof storage.font)}><option value="research">Clear sans</option><option value="editorial">Literary serif</option><option value="raw">Monospace</option><option value="modern-art">Modern sans</option></select><button className="text-button" onClick={() => { navigate('settings'); setAppearance(false); }}>All settings & data <ArrowRight size={14} /></button></div>}
    {selected && <div className="modal-backdrop" onClick={() => setSelected(null)}><section className="paper-drawer" role="dialog" aria-modal="true" aria-label={selected.title} onClick={e => e.stopPropagation()}><div className="drawer-header"><span><FileText size={16} />Paper workspace</span><button className="icon-button" aria-label="Close paper workspace" onClick={() => setSelected(null)}><X size={20} /></button></div><div className="drawer-content"><span className={`category-tag ${selected.color}`}>{selected.category}</span><h2>{selected.title}</h2><p className="authors">{selected.authors}</p><p className="paper-meta">arXiv:{selected.id} · {selected.year}</p><div className="drawer-actions"><a className="btn" href={`https://arxiv.org/pdf/${selected.id}`} target="_blank" rel="noreferrer">Read the PDF <ArrowUpRight size={15} /></a><button className="btn secondary" onClick={() => movePaper(selected, 'queue')}><Bookmark size={15} />Queue</button></div><div className="abstract-label">The abstract</div><p className="paper-abstract">{selected.summary}</p><section className="reading-progress"><div className="section-header"><strong>Your reading progress</strong><span>{shelf[selected.id]?.progress || 0}%</span></div><input type="range" min="0" max="100" step="1" aria-label="Reading progress" value={shelf[selected.id]?.progress || 0} disabled={!ready} onChange={e => { const progress = Number(e.target.value); saveShelf({ ...shelf, [selected.id]: { status: progress === 100 ? 'done' : 'reading', progress } }); }} /><div className="progress-options"><span>Just starting</span><button onClick={() => movePaper(selected, 'done')}><CheckCheck size={14} />Mark as finished</button></div></section><PaperNotes key={selected.id} paper={selected} /></div></section></div>}
    {help && <div className="modal-backdrop" onClick={() => setHelp(false)}><section className="shortcuts-modal" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={e => e.stopPropagation()}><div className="section-header"><Keyboard size={24} /><button className="icon-button" aria-label="Close keyboard shortcuts" onClick={() => setHelp(false)}><X size={19} /></button></div><h2>A little less clicking.<br />A little more reading.</h2><p className="muted">Your shortcuts for moving through the deck.</p>{[['R', 'Read the current paper'], ['Q', 'Queue for later'], ['S', 'Skip this paper'], ['N', 'Open notes & details'], ['Z', 'Undo your last decision'], ['/', 'Find a paper or idea'], ['?', 'Show keyboard shortcuts'], ['Esc', 'Close a panel']].map(([key, label]) => <div className="shortcut-row" key={key}><span>{label}</span><kbd>{key}</kbd></div>)}<p className="small muted">Shortcuts pause while you’re typing. Your notes deserve your full attention.</p></section></div>}
    {(toast || error) && <div className="toast" role="status"><Check size={16} />{error || toast}<button aria-label="Dismiss message" onClick={() => setToast('')}><X size={14} /></button></div>}
  </div>;
}

function NotebookCard({ paper, onOpen }: { paper: DeckPaper; onOpen: () => void }) {
  const { notes } = useNotes(paper.id, paper.title);
  if (!notes.length) return null;
  return <button className="notebook-card" onClick={onOpen}><span className={`category-tag ${paper.color}`}>{paper.category}</span><h2>{paper.title}</h2><p>{notes[notes.length - 1].content}</p><span className="resume-link">{notes.length} {notes.length === 1 ? 'note' : 'notes'}<ArrowUpRight size={14} /></span></button>;
}
