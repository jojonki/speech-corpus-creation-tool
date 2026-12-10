import type { CorpusProject } from '../types/corpus';
import { buildMetadataCsv } from './exporter';

interface DirectoryHandleWithPermissions extends FileSystemDirectoryHandle {
  queryPermission(desc: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission(desc: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
      startIn?: 'desktop' | 'documents' | 'downloads' | 'music';
    }) => Promise<FileSystemDirectoryHandle>;
  }
}

export function isLocalFolderSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export function sanitizeFileName(id: string): string {
  return id.replace(/[^a-zA-Z0-9_\-.]/g, '_');
}

export async function pickLocalFolder(): Promise<FileSystemDirectoryHandle | null> {
  if (!window.showDirectoryPicker) return null;
  try {
    return await window.showDirectoryPicker({
      id: 'koedeck-corpus-dir', // internal picker id; kept so the last folder is remembered
      mode: 'readwrite',
      startIn: 'documents',
    });
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') return null;
    throw err;
  }
}

export async function ensureFolderPermission(
  handle: FileSystemDirectoryHandle,
  requestIfNeeded = true,
): Promise<boolean> {
  const h = handle as DirectoryHandleWithPermissions;
  if (typeof h.queryPermission !== 'function') return true;
  const current = await h.queryPermission({ mode: 'readwrite' });
  if (current === 'granted') return true;
  if (!requestIfNeeded) return false;
  const requested = await h.requestPermission({ mode: 'readwrite' });
  return requested === 'granted';
}

async function writeTextFile(
  dir: FileSystemDirectoryHandle,
  fileName: string,
  content: string,
): Promise<void> {
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

async function writeBlobFile(
  dir: FileSystemDirectoryHandle,
  fileName: string,
  blob: Blob,
): Promise<void> {
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

/**
 * Saves a single item's WAV immediately into `<folder>/wavs/<id>.wav`.
 */
export async function saveWavToLocalFolder(
  rootDir: FileSystemDirectoryHandle,
  itemId: string,
  wavBlob: Blob,
): Promise<void> {
  const wavsDir = await rootDir.getDirectoryHandle('wavs', { create: true });
  await writeBlobFile(wavsDir, `${sanitizeFileName(itemId)}.wav`, wavBlob);
}

/**
 * Deletes a single item's WAV from `<folder>/wavs/<id>.wav` when discarded.
 */
export async function deleteWavFromLocalFolder(
  rootDir: FileSystemDirectoryHandle,
  itemId: string,
): Promise<void> {
  try {
    const wavsDir = await rootDir.getDirectoryHandle('wavs', { create: false });
    await wavsDir.removeEntry(`${sanitizeFileName(itemId)}.wav`);
  } catch {
    // File or directory might not exist yet
  }
}

/**
 * Immediately persists `corpus-project.json` and `metadata.csv` to the local folder.
 */
export async function saveProjectMetadataToLocalFolder(
  rootDir: FileSystemDirectoryHandle,
  project: CorpusProject,
): Promise<void> {
  await writeTextFile(
    rootDir,
    'corpus-project.json',
    JSON.stringify(project, null, 2),
  );
  await writeTextFile(rootDir, 'metadata.csv', buildMetadataCsv(project));
}

/**
 * Checks if `corpus-project.json` exists in the folder and loads it + its WAV files
 * so multi-day sessions can resume right where the user left off.
 */
export async function loadProjectFromLocalFolder(
  rootDir: FileSystemDirectoryHandle,
): Promise<{
  project: CorpusProject;
  wavFiles: Map<string, Blob>;
} | null> {
  let projectText: string;
  try {
    const projectFileHandle = await rootDir.getFileHandle('corpus-project.json');
    const file = await projectFileHandle.getFile();
    projectText = await file.text();
  } catch {
    return null;
  }

  const project = JSON.parse(projectText) as CorpusProject;
  const wavFiles = new Map<string, Blob>();

  try {
    const wavsDir = await rootDir.getDirectoryHandle('wavs', { create: false });
    for (const item of project.items) {
      try {
        const wavHandle = await wavsDir.getFileHandle(
          `${sanitizeFileName(item.id)}.wav`,
        );
        const wavFile = await wavHandle.getFile();
        wavFiles.set(item.id, wavFile);
      } catch {
        // Not recorded yet
      }
    }
  } catch {
    // wavs directory doesn't exist yet
  }

  return { project, wavFiles };
}
