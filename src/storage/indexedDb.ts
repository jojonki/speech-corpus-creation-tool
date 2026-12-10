import type { CorpusProject } from '../types/corpus';

// Kept for compatibility: renaming would orphan data already saved in browsers.
const DB_NAME = 'koedeck-corpus-db';
const DB_VERSION = 1;
const STORE_META = 'meta';
const STORE_AUDIO = 'audio';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T>(storeName: string, key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadProjectFromDb(): Promise<CorpusProject | null> {
  try {
    const project = await idbGet<CorpusProject>(STORE_META, 'current_project');
    return project ?? null;
  } catch {
    return null;
  }
}

export async function saveProjectToDb(project: CorpusProject): Promise<void> {
  await idbPut(STORE_META, 'current_project', project);
}

export async function saveAudioBlobsToDb(
  itemId: string,
  trimmedWav: Blob,
  rawWav?: Blob,
): Promise<void> {
  await idbPut(STORE_AUDIO, `trimmed:${itemId}`, trimmedWav);
  if (rawWav) {
    await idbPut(STORE_AUDIO, `raw:${itemId}`, rawWav);
  }
}

export async function loadTrimmedWavFromDb(itemId: string): Promise<Blob | null> {
  const blob = await idbGet<Blob>(STORE_AUDIO, `trimmed:${itemId}`);
  return blob ?? null;
}

export async function loadRawWavFromDb(itemId: string): Promise<Blob | null> {
  const blob = await idbGet<Blob>(STORE_AUDIO, `raw:${itemId}`);
  return blob ?? null;
}

export async function deleteAudioBlobsFromDb(itemId: string): Promise<void> {
  await idbDelete(STORE_AUDIO, `trimmed:${itemId}`);
  await idbDelete(STORE_AUDIO, `raw:${itemId}`);
}

export async function clearAllAudioFromDb(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readwrite');
    tx.objectStore(STORE_AUDIO).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveDirectoryHandleToDb(
  handle: FileSystemDirectoryHandle | null,
): Promise<void> {
  if (!handle) {
    await idbDelete(STORE_META, 'directory_handle');
  } else {
    await idbPut(STORE_META, 'directory_handle', handle);
  }
}

export async function loadDirectoryHandleFromDb(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const handle = await idbGet<FileSystemDirectoryHandle>(
      STORE_META,
      'directory_handle',
    );
    return handle ?? null;
  } catch {
    return null;
  }
}
