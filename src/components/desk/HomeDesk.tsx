import { useStreamSources } from '@/hooks/use-stream-sources';
import { streamQuery } from '@/lib/stream';
import ReadingDesk from './ReadingDesk';
import StreamBuilder from './StreamBuilder';

export default function HomeDesk() {
  const { sources, loaded, save } = useStreamSources();
  if (!loaded || !sources) return null;

  if (sources.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 justify-center overflow-y-auto px-5 py-12">
        <div className="w-full max-w-2xl">
          <h1 className="text-[40px] leading-[1.05] font-medium tracking-[-0.03em]">Build your stream.</h1>
          <p className="text-[40px] leading-[1.05] font-medium tracking-[-0.03em] text-muted-foreground/60">Follow what you read; skip the rest.</p>
          <p className="mt-4 max-w-lg text-sm text-muted-foreground">
            Pick categories, keywords or authors. Your desk then shows only their newest papers, and you set aside the ones worth reading.
          </p>
          <div className="mt-8 flex max-h-[640px] flex-col overflow-hidden rounded-3xl bg-surface ring-1 ring-border">
            <StreamBuilder initial={[]} saveLabel="Start reading" onSave={save}
              secondary={<a href="/discover" className="rounded-full px-3 py-2 text-sm text-muted-foreground hover:text-foreground">Just browse</a>} />
          </div>
        </div>
      </div>
    );
  }

  const query = streamQuery(sources);
  return <ReadingDesk key={query} source={{ kind: 'stream', sources }} query={query} initialPapers={[]} totalResults={Infinity} />;
}
