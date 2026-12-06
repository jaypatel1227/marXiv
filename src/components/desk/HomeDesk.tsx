import { useStreamSources } from '@/hooks/use-stream-sources';
import { streamQuery } from '@/lib/stream';
import ReadingDesk from './ReadingDesk';
import StreamStudio from './StreamStudio';

export default function HomeDesk() {
  const { sources, match, loaded } = useStreamSources();
  if (!loaded || !sources) return null;

  if (sources.length === 0) return <StreamStudio onboarding />;

  const query = streamQuery(sources, match);
  return <ReadingDesk key={query} source={{ kind: 'stream', sources }} query={query} initialPapers={[]} totalResults={Infinity} />;
}
