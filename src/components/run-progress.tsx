'use client';
import { useEffect, useState } from 'react';
import type { Entity } from '@/core/models';

export function RunProgress({ run }: { run: Entity<'run'> }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (run.status !== 'running') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [run.status, run.startedAt]);
  const seconds = run.startedAt
    ? Math.max(0, Math.floor((now - Date.parse(run.startedAt)) / 1000))
    : 0;
  return (
    <>
      <strong>{run.error || run.stage}</strong>
      <span>
        {run.provider === 'codex' ? 'Codex' : 'OpenRouter'} · {run.model || 'recommended model'}
        {run.status === 'running'
          ? ` · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} elapsed`
          : ''}
      </span>
    </>
  );
}
export function retryLabel(run: Entity<'run'>, settings: Entity<'settings'>) {
  return `${run.status === 'paused' ? 'Resume' : 'Retry'} with ${settings.provider === 'codex' ? 'Codex' : 'OpenRouter'} · ${(settings.provider === 'codex' ? settings.codexModel : settings.openrouterModel) || 'recommended model'}`;
}
