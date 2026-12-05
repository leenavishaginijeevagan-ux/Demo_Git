import { DEFAULT_PORTFOLIO_DATA } from './data.js';

const DB_NAME = 'leena_vishagini_portfolio_db';
const DB_VERSION = 1;
const STORE_NAME = 'portfolio_state';
const STATE_KEY = 'current_v2';
const LS_FALLBACK_KEY = 'leena_portfolio_fallback_v2';

function cloneData(data) {
  return JSON.parse(JSON.stringify(data));
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
}

export async function loadPortfolioState() {
  try {
    const db = await openDatabase();
    const stored = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (stored && typeof stored === 'object') {
      return stored;
    }
  } catch {
    try {
      const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        return JSON.parse(raw);
      }
    } catch {
      // Ignore storage fallback error and return defaults
    }
  }

  return cloneData(DEFAULT_PORTFOLIO_DATA);
}

export async function savePortfolioState(state) {
  try {
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    try {
      window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors on localStorage fallback
    }
  }
}

export async function resetPortfolioState() {
  const fresh = cloneData(DEFAULT_PORTFOLIO_DATA);
  await savePortfolioState(fresh);
  return fresh;
}

/**
 * Reads an uploaded File (JPG, JPEG, PNG, or PDF) as a Data URL, preserving original quality.
 */
export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve({
          fileData: reader.result,
          fileType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png'),
          fileName: file.name,
        });
      } else {
        reject(new Error('Could not read file.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('File read error'));
    reader.readAsDataURL(file);
  });
}

export function isSupportedUpload(file, allowPdf = true) {
  const name = (file.name || '').toLowerCase();
  const type = (file.type || '').toLowerCase();
  const isImage =
    type === 'image/jpeg' ||
    type === 'image/png' ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg') ||
    name.endsWith('.png');
  const isPdf = allowPdf && (type === 'application/pdf' || name.endsWith('.pdf'));
  return isImage || isPdf;
}
