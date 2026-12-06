import { useDeferredValue, useMemo, useState } from 'react';
import { CATEGORY_GROUPS, CATEGORY_MAP } from '../lib/categories';
import { Input } from "@/components/ui/input";

export default function CategoryBrowser() {
    const [query, setQuery] = useState('');
    const filter = useDeferredValue(query);

    const groups = useMemo(() => {
        const q = filter.toLowerCase().trim();
        return Object.entries(CATEGORY_GROUPS)
            .map(([groupName, ids]) => [
                groupName,
                q ? ids.filter(id => `${CATEGORY_MAP[id]} ${id}`.toLowerCase().includes(q)) : ids,
            ] as const)
            .filter(([, ids]) => ids.length > 0);
    }, [filter]);

    return (
        <div>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl sm:text-4xl font-medium tracking-[-0.025em]">Categories</h1>
                    <p className="mt-1 text-muted-foreground">Browse any category. Add the ones you want to follow to your stream.</p>
                </div>
                <Input
                    type="search"
                    aria-label="Filter categories"
                    placeholder="Filter, e.g. “learning” or “hep”"
                    className="sm:w-72"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
            </div>

            <div className="mt-10 space-y-10">
                {groups.map(([groupName, ids]) => (
                    <section key={groupName} aria-labelledby={`group-${groupName}`}>
                        <h2 id={`group-${groupName}`} className="border-b border-border pb-2 text-xl font-medium tracking-[-0.01em]">
                            {groupName}
                            <span className="ml-2 font-sans text-sm font-normal text-muted-foreground">{ids.length}</span>
                        </h2>
                        <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8">
                            {ids.map(id => (
                                <li key={id}>
                                    <a href={`/discover?cat=${encodeURIComponent(id)}`} className="group flex items-baseline gap-3 py-1.5 text-sm">
                                        <span className="w-28 shrink-0 text-muted-foreground tabular">{id}</span>
                                        <span className="group-hover:underline underline-offset-2">{CATEGORY_MAP[id]}</span>
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}

                {groups.length === 0 && (
                    <p className="py-12 text-center text-muted-foreground">No categories match “{filter}”.</p>
                )}
            </div>
        </div>
    );
}
