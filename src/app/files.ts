// Getting files in and out of the browser: pick, download, share (phones: save to Files / Drive / OneDrive).

/** Open the file picker. No `accept` filter by default: iPhones grey out unknown extensions. */
export function pickFile(accept?: string): Promise<File | null> {
  return new Promise(res => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) input.accept = accept;
    input.style.display = 'none';
    input.addEventListener('change', () => { res(input.files?.[0] ?? null); input.remove(); });
    input.addEventListener('cancel', () => { res(null); input.remove(); });
    document.body.appendChild(input);
    input.click();
  });
}

export function readText(file: File): Promise<string> { return file.text(); }

export function downloadFile(name: string, text: string | Uint8Array, mime = 'application/json') {
  const url = URL.createObjectURL(new Blob([text as BlobPart], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function canShareFile(name: string, text: string, mime = 'application/json'): boolean {
  try {
    return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [new File([text], name, { type: mime })] });
  } catch { return false; }
}

/** Returns false when the share sheet was cancelled or failed. */
export async function shareFile(name: string, text: string, mime = 'application/json'): Promise<boolean> {
  try {
    await navigator.share({ files: [new File([text], name, { type: mime })], title: name });
    return true;
  } catch { return false; }
}
