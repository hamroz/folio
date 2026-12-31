'use client';
export async function api<T = unknown>(action: string, payload: unknown = {}): Promise<T> {
  const response = await fetch('/api/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Folio-Client': '1' },
    body: JSON.stringify({ action, payload }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result.data;
}
export async function upload<T = unknown>(file: File, mode = 'import'): Promise<T> {
  const form = new FormData();
  form.set('file', file);
  form.set('mode', mode);
  const response = await fetch('/api/upload', {
    method: 'POST',
    headers: { 'X-Folio-Client': '1' },
    body: form,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result.data;
}
export const fileUrl = (kind: 'asset' | 'export', id: string) =>
  `/api/files/${kind}/${encodeURIComponent(id)}`;
export function downloadJSON(value: unknown, name: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
export function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}
