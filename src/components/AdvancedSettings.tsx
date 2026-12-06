import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useStorage, type Theme, type Font } from '@/hooks/use-storage';
import type { ApiProvider } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { normalizeArxivEndpoint } from '@/lib/arxiv-client';

const themes: { id: Theme; name: string }[] = [
  { id: 'light', name: 'Light' },
  { id: 'dark', name: 'Dark' },
];

const fonts: { id: Font; name: string; sample: string }[] = [
  { id: 'serif', name: 'Serif', sample: 'font-serif' },
  { id: 'sans', name: 'Sans-serif', sample: 'font-sans' },
];

function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: { id: T; name: string; className?: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full bg-muted p-1">
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'rounded-full px-3 py-1 text-sm transition-colors',
            o.className,
            value === o.id ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}

function Row({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-5 border-b border-border last:border-b-0">
      <div>
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function AdvancedSettings() {
  const { theme, setTheme, font, setFont, exportData, importData, apiCredentials, setApiCredentials, getSettingValue, updateSetting } = useStorage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [revealed, setRevealed] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [endpoint, setEndpoint] = useState('');
  const [endpointStatus, setEndpointStatus] = useState('');
  const [endpointReady, setEndpointReady] = useState(false);

  useEffect(() => {
    getSettingValue('arxivEndpoint').then((value) => {
      setEndpoint(normalizeArxivEndpoint(value) ?? '');
      setEndpointReady(true);
    }).catch(() => setEndpointStatus('Could not load the endpoint setting.'));
  }, [getSettingValue]);

  const saveEndpoint = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = normalizeArxivEndpoint(endpoint);
    if (endpoint.trim() && !value) {
      setEndpointStatus('Enter an HTTPS URL without credentials, query parameters, or a fragment.');
      return;
    }
    try {
      await updateSetting('arxivEndpoint', value ?? '');
      setEndpoint(value ?? '');
      setEndpointStatus(value ? 'Custom endpoint saved.' : 'Using the marXiv proxy.');
    } catch {
      setEndpointStatus('Could not save the endpoint setting.');
    }
  };

  const provider: ApiProvider = 'openrouter';
  const apiKey = apiCredentials?.find(c => c.provider === provider)?.key || '';

  const handleKeyChange = (key: string) => {
    const others = (apiCredentials || []).filter(c => c.provider !== provider);
    setApiCredentials(key ? [...others, { provider, key }] : others);
  };

  const handleDownload = async () => {
    try {
      const json = await exportData();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `marxiv-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Export failed", e);
      setStatus('Export failed.');
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      await importData(await file.text());
      setEndpoint(normalizeArxivEndpoint(await getSettingValue('arxivEndpoint')) ?? '');
      setEndpointStatus('');
      setStatus(`Imported ${file.name}.`);
    } catch (e) {
      console.error("Import failed", e);
      setStatus('Import failed. Is this a marXiv backup file?');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div>
      <h1 className="text-3xl sm:text-4xl font-medium tracking-[-0.025em]">Settings</h1>
      <p className="mt-1 text-muted-foreground">
        Your settings, notes and API keys are stored only in this browser and are never sent to the marXiv server.
      </p>

      <section className="mt-10" aria-labelledby="appearance">
        <h2 id="appearance" className="text-xl font-medium tracking-[-0.01em]">Appearance</h2>
        <div className="mt-2">
          <Row title="Theme" description="Light or dark interface.">
            <Segmented label="Theme" value={theme} options={themes} onChange={setTheme} />
          </Row>
          <Row title="Reading font" description="Used for abstracts and paper text.">
            <Segmented
              label="Reading font"
              value={font}
              options={fonts.map(f => ({ id: f.id, name: f.name, className: f.sample }))}
              onChange={setFont}
            />
          </Row>
        </div>
      </section>

      <section className="mt-10" aria-labelledby="arxiv-connection">
        <h2 id="arxiv-connection" className="text-xl font-medium tracking-[-0.01em]">arXiv connection</h2>
        <p id="arxiv-endpoint-help" className="mt-1 text-sm text-muted-foreground">
          The arXiv API blocks browser requests from other sites. To bypass marXiv, enter a trusted HTTPS endpoint that accepts arXiv API parameters, returns Atom XML, and allows cross-origin requests from this site. Leave it blank to use the marXiv proxy. If the browser cannot reach your endpoint, marXiv falls back to its proxy.
        </p>
        <form onSubmit={saveEndpoint} className="mt-4 space-y-2">
          <label htmlFor="arxiv-endpoint" className="text-sm font-medium">Custom arXiv endpoint</label>
          <div className="flex flex-wrap gap-2">
            <Input id="arxiv-endpoint" type="url" autoComplete="off" spellCheck={false} aria-describedby="arxiv-endpoint-help"
              className="min-w-0 flex-1" disabled={!endpointReady} value={endpoint}
              onChange={(event) => { setEndpoint(event.target.value); setEndpointStatus(''); }} />
            <Button type="submit" variant="outline" disabled={!endpointReady}>Save endpoint</Button>
          </div>
          {endpointStatus && <p role="status" className="text-sm text-muted-foreground">{endpointStatus}</p>}
        </form>
      </section>

      <section className="mt-10" aria-labelledby="api-keys">
        <h2 id="api-keys" className="text-xl font-medium tracking-[-0.01em]">API keys</h2>
        <div className="mt-4 space-y-2">
          <div className="flex items-baseline justify-between">
            <label htmlFor="openrouter-key" className="text-sm font-medium">OpenRouter</label>
            <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer" className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground">
              Get a key
            </a>
          </div>
          <div className="flex gap-2">
            <Input
              id="openrouter-key"
              type={revealed ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              value={apiKey}
              onChange={(e) => handleKeyChange(e.target.value)}
              placeholder="sk-or-…"
              className="font-mono"
            />
            <Button variant="outline" onClick={() => setRevealed(r => !r)} disabled={!apiKey} className="w-20">
              {revealed ? 'Hide' : 'Show'}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">Used for AI features. Saved as you type.</p>
        </div>
      </section>

      <section className="mt-10" aria-labelledby="data">
        <h2 id="data" className="text-xl font-medium tracking-[-0.01em]">Your data</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Back up your settings and notes to a JSON file, or restore from one. Importing replaces what is stored now.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={handleDownload}>Export backup</Button>
          <Button variant="outline" onClick={() => fileInputRef.current?.click()}>Import backup</Button>
          <input type="file" accept=".json,application/json" ref={fileInputRef} className="hidden" onChange={handleFileChange} />
          {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
        </div>
      </section>
    </div>
  );
}
