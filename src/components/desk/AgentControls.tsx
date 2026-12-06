import { useState } from 'react';
import { AGENT_GRANTS, describeGrants, type AgentGrantId } from '@/lib/agent/grants';

const models = [
  ['openai/gpt-4o-mini', 'GPT-4o mini'],
  ['anthropic/claude-haiku-4.5', 'Claude Haiku 4.5'],
  ['google/gemini-2.5-flash', 'Gemini 2.5 Flash'],
] as const;

export const agentPrimary = 'rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground hover:opacity-90 disabled:opacity-45';
export const agentSecondary = 'rounded-full border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted disabled:opacity-45';
export const agentField = 'w-full rounded-lg border border-input bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground';

export interface AgentConnection {
  isLoading: boolean;
  hasKey: boolean;
}

export function useAgentControls(defaultGrants: readonly AgentGrantId[]) {
  const [grants, setGrants] = useState([...defaultGrants]);
  const [selection, setSelection] = useState<string>(models[0][0]);
  const [customModel, setCustomModel] = useState('');
  return { grants, setGrants, selection, setSelection, customModel, setCustomModel,
    modelId: selection === 'custom' ? customModel.trim() : selection };
}

interface AgentControlsProps {
  settings: ReturnType<typeof useAgentControls>;
  connection: AgentConnection;
  busy: boolean;
  required: readonly AgentGrantId[];
}

export default function AgentControls({ settings, connection, busy, required }: AgentControlsProps) {
  const { grants, setGrants, selection, setSelection, customModel, setCustomModel } = settings;
  return (
    <div className="space-y-3 border-b border-border px-4 py-3">
      <p className="text-xs leading-relaxed text-muted-foreground">Chats stay on this device; prompts and granted context go directly from your browser to OpenRouter.</p>
      <details>
        <summary className="cursor-pointer text-sm font-medium">Access &amp; model <span className="ml-1 text-xs font-normal text-muted-foreground">· {grants.length} selected</span></summary>
        <fieldset disabled={busy} className="mt-3 space-y-3">
          <legend className="sr-only">Access and model</legend>
          <label className="block space-y-1 text-xs font-medium">
            <span>Model</span>
            <select value={selection} onChange={event => setSelection(event.target.value)} className={agentField}>
              {models.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              <option value="custom">Custom model ID</option>
            </select>
          </label>
          {selection === 'custom' && (
            <label className="block space-y-1 text-xs font-medium">
              <span>OpenRouter model ID</span>
              <input value={customModel} onChange={event => setCustomModel(event.target.value)} maxLength={160}
                placeholder="provider/model-name" autoComplete="off" spellCheck={false} className={agentField} />
            </label>
          )}
          <div className="divide-y divide-border border-y border-border">
            {describeGrants(Object.keys(AGENT_GRANTS) as AgentGrantId[]).map(grant => (
              <label key={grant.id} className="flex items-start gap-2 py-2 text-xs">
                <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand" checked={grants.includes(grant.id)}
                  disabled={required.includes(grant.id)} onChange={event => {
                    const checked = event.target.checked;
                    setGrants(current => checked ? [...new Set([...current, grant.id])] : current.filter(id => id !== grant.id));
                  }} />
                <span><span className="font-medium">{grant.label}</span>
                  {required.includes(grant.id) && <span className="text-muted-foreground"> · required here</span>}
                  <span className="mt-0.5 block leading-relaxed text-muted-foreground">{grant.dataExposed.join('. ')}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </details>
      {connection.isLoading ? <p role="status" className="text-xs text-muted-foreground">Checking for an OpenRouter key…</p> : !connection.hasKey && (
        <p className="rounded-lg border border-border bg-note p-3 text-sm leading-snug">
          Add an OpenRouter key to get started. <a href="/settings#api-keys" className="font-medium text-brand underline underline-offset-2">Open settings</a>
        </p>
      )}
    </div>
  );
}
