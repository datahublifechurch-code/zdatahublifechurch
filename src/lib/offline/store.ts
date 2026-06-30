/**
 * Offline store — encrypted IndexedDB cache for the Gate Keeper.
 *
 * Security model:
 *  - A per-device secret is generated once and stored in localStorage.
 *  - The AES-GCM key is derived from (device secret + sync token) via PBKDF2.
 *  - All roster + outbox data is encrypted at rest in IndexedDB with AES-GCM.
 *  - The encryption key never leaves the device; a stolen cache alone is useless.
 *
 * This module is browser-only and is imported lazily by the sync engine.
 */

const DB_NAME = "lchub-offline";
const DB_VERSION = 1;
const STORE_META = "meta";   // encrypted blobs keyed by name
const STORE_OUTBOX = "outbox"; // pending check-ins (encrypted)

// ----- Per-device secret (random, persisted in localStorage) -----

const DEVICE_SECRET_KEY = "lchub-device-secret";

function getDeviceSecret(): string {
  let s = localStorage.getItem(DEVICE_SECRET_KEY);
  if (!s) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    s = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(DEVICE_SECRET_KEY, s);
  }
  return s;
}

// ----- Key derivation -----

let cachedKey: CryptoKey | null = null;

async function deriveKey(syncToken: string): Promise<CryptoKey> {
  if (cachedKey) return cachedKey;
  const base = `${getDeviceSecret()}:${syncToken}`;
  const enc = new TextEncoder().encode(base);
  const keyMaterial = await crypto.subtle.importKey("raw", enc, "PBKDF2", false, ["deriveKey"]);
  cachedKey = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: enc, iterations: 100_000, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  return cachedKey;
}

/** Reset the cached key (call when the sync token is refreshed). */
export function resetKey() {
  cachedKey = null;
}

// ----- AES-GCM encrypt/decrypt helpers -----

async function encryptJSON(key: CryptoKey, data: unknown): Promise<ArrayBuffer> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  // Prepend IV so the blob is self-contained.
  const out = new Uint8Array(iv.length + ciphertext.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(ciphertext), iv.length);
  return out.buffer;
}

async function decryptJSON<T>(key: CryptoKey, blob: ArrayBuffer): Promise<T> {
  const view = new Uint8Array(blob);
  const iv = view.slice(0, 12);
  const ciphertext = view.slice(12);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return JSON.parse(new TextDecoder().decode(plaintext)) as T;
}

// ----- IndexedDB open -----

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META);
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) db.createObjectStore(STORE_OUTBOX, { keyPath: "client_id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// ----- Public API -----

export interface CachedRoster {
  version: string;
  church_id: string;
  generated_at: string;
  members: RosterMemberRecord[];
}

export interface RosterMemberRecord {
  id: string;
  full_name: string;
  member_code: string | null;
  photo_url: string | null;
  qr_payload: string | null;
  user_id: string | null;
}

export interface OutboxCheckin {
  client_id: string;
  member_id: string;
  payload: string;
  event_name: string;
  scanned_at: string;
  scan_date: string;
  method: "qr" | "manual" | "override";
}

/** Store the encrypted roster blob. */
export async function saveRoster(syncToken: string, roster: CachedRoster): Promise<void> {
  const key = await deriveKey(syncToken);
  const blob = await encryptJSON(key, roster);
  const db = await openDB();
  await tx(db, STORE_META, "readwrite", (s) => s.put(blob, "roster"));
  db.close();
}

/** Read + decrypt the cached roster, or null if none. */
export async function loadRoster(syncToken: string): Promise<CachedRoster | null> {
  try {
    const key = await deriveKey(syncToken);
    const db = await openDB();
    const blob = await tx<ArrayBuffer | undefined>(db, STORE_META, "readonly", (s) => s.get("roster"));
    db.close();
    if (!blob) return null;
    return await decryptJSON<CachedRoster>(key, blob);
  } catch {
    return null;
  }
}

/** Wipe the entire offline cache (used on sign-out / role change). */
export async function clearOfflineCache(): Promise<void> {
  resetKey();
  try {
    const db = await openDB();
    await Promise.all([
      tx(db, STORE_META, "readwrite", (s) => s.clear()),
      tx(db, STORE_OUTBOX, "readwrite", (s) => s.clear()),
    ]);
    db.close();
  } catch {
    /* ignore */
  }
}

/** Add a check-in to the encrypted outbox. */
export async function enqueueCheckin(syncToken: string, checkin: OutboxCheckin): Promise<void> {
  const key = await deriveKey(syncToken);
  const blob = await encryptJSON(key, checkin);
  const db = await openDB();
  await tx(db, STORE_OUTBOX, "readwrite", (s) => s.put({ client_id: checkin.client_id, blob }));
  db.close();
}

/** Read all pending outbox check-ins (decrypted). */
export async function readOutbox(syncToken: string): Promise<OutboxCheckin[]> {
  try {
    const key = await deriveKey(syncToken);
    const db = await openDB();
    const records = (await tx<unknown[]>(db, STORE_OUTBOX, "readonly", (s) => s.getAll() as IDBRequest<unknown[]>)) as Array<{ client_id: string; blob: ArrayBuffer }>;
    db.close();
    const out: OutboxCheckin[] = [];
    for (const r of records) {
      try {
        out.push(await decryptJSON<OutboxCheckin>(key, r.blob));
      } catch {
        /* skip unreadable (e.g. stale key) */
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** Remove specific check-ins from the outbox after a successful push. */
export async function removeFromOutbox(clientIds: string[]): Promise<void> {
  if (clientIds.length === 0) return;
  const db = await openDB();
  await Promise.all(clientIds.map((id) => tx(db, STORE_OUTBOX, "readwrite", (s) => s.delete(id))));
  db.close();
}

/** Count of pending outbox items (without decryption, for the status badge). */
export async function outboxCount(): Promise<number> {
  try {
    const db = await openDB();
    const count = await tx<number>(db, STORE_OUTBOX, "readonly", (s) => s.count() as IDBRequest<number>);
    db.close();
    return count;
  } catch {
    return 0;
  }
}
