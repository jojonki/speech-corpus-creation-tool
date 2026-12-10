import JSZip from 'jszip';
import type { CorpusItem, CorpusProject } from '../types/corpus';
import { sanitizeFileName } from './localFolder';

/**
 * Builds an LJSpeech-compatible pipe-separated metadata.csv.
 */
export function buildMetadataCsv(project: CorpusProject): string {
  const header = 'id|text|reading|category|status|duration_ms|similarity|file';
  const rows = project.items.map((item) => {
    const clean = (s?: string) => (s ?? '').replace(/\|/g, '｜').replace(/\r?\n/g, ' ');
    const dur = item.recording?.durationMs ?? '';
    const sim = item.recording?.recognition?.similarity ?? '';
    const file = item.recording ? `wavs/${sanitizeFileName(item.id)}.wav` : '';
    return [
      clean(item.id),
      clean(item.text),
      clean(item.reading),
      clean(item.category),
      item.status,
      dur,
      sim,
      file,
    ].join('|');
  });
  return [header, ...rows].join('\n') + '\n';
}

/**
 * Parses imported script text in multiple flexible formats:
 * - Pipe-separated: `ID|text|reading|category|note`
 * - Tab-separated: `ID\ttext\treading`
 * - Comma-separated: `ID,text,reading`
 * - Plain text: 1 sentence per line (IDs auto-generated)
 */
export function parseScriptImport(
  raw: string,
  idPrefix = 'UTT',
  startIndex = 1,
): CorpusItem[] {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (lines.length === 0) return [];

  // Skip header row if it looks like `id|text...` or `id,text...`
  const firstLower = lines[0].toLowerCase();
  const hasHeader =
    /^id[|,\t]/.test(firstLower) || /^番号[|,\t]/.test(firstLower);
  const dataLines = hasHeader ? lines.slice(1) : lines;

  const items: CorpusItem[] = [];
  let seq = startIndex;

  for (const line of dataLines) {
    let cols: string[] | null = null;
    if (line.includes('|')) {
      cols = line.split('|').map((c) => c.trim());
    } else if (line.includes('\t')) {
      cols = line.split('\t').map((c) => c.trim());
    } else if (line.includes(',')) {
      cols = parseCsvLine(line);
    }

    if (cols && cols.length >= 2 && cols[0] && cols[1]) {
      items.push({
        id: cols[0],
        text: cols[1],
        reading: cols[2] || undefined,
        category: cols[3] || undefined,
        note: cols[4] || undefined,
        status: 'pending',
      });
    } else {
      const id = `${idPrefix}_${String(seq).padStart(4, '0')}`;
      items.push({
        id,
        text: line,
        status: 'pending',
      });
    }
    seq++;
  }

  return items;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Exports the entire corpus (recorded WAVs + metadata.csv + corpus-project.json) as a ZIP download.
 */
export async function exportProjectZip(
  project: CorpusProject,
  getWavBlob: (itemId: string) => Promise<Blob | null>,
  onlyApproved = false,
): Promise<{ exportedCount: number }> {
  const zip = new JSZip();
  const wavsFolder = zip.folder('wavs');
  let exportedCount = 0;

  const targetItems = onlyApproved
    ? project.items.filter((it) => it.status === 'approved')
    : project.items.filter((it) => it.recording !== undefined);

  for (const item of targetItems) {
    const blob = await getWavBlob(item.id);
    if (blob && wavsFolder) {
      wavsFolder.file(`${sanitizeFileName(item.id)}.wav`, blob);
      exportedCount++;
    }
  }

  const exportProject: CorpusProject = {
    ...project,
    items: onlyApproved ? targetItems : project.items,
  };

  zip.file('metadata.csv', buildMetadataCsv(exportProject));
  zip.file('corpus-project.json', JSON.stringify(exportProject, null, 2));

  const content = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(content);
  const a = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  a.href = url;
  const baseName = project.presetIds?.length
    ? project.presetIds.join('+')
    : project.name || 'speech-corpus';
  a.download = `${sanitizeFileName(baseName)}_${dateTag}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  return { exportedCount };
}
