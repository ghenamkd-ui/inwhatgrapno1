export interface PersonalAccountBackup {
  version?: number;
  kind: 'inwhatgrap-user-backup';
  exportedAt?: number;
  reelsCount?: number;
  postsCount?: number;
  user: {
    id?: string;
    username: string;
    fullName?: string;
    contact?: string;
    passwordHash?: string | null;
    [key: string]: unknown;
  };
  posts?: Array<Record<string, unknown>>;
  memories?: Array<Record<string, unknown>>;
  embeddedMedia?: Record<string, string>;
}

export interface AdminSnapshotBackup {
  version?: number;
  app?: string;
  exportedAt?: number;
  data?: {
    users?: Array<Record<string, unknown>>;
    posts?: Array<Record<string, unknown>>;
    stories?: Array<Record<string, unknown>>;
    conversations?: Array<Record<string, unknown>>;
    messages?: Array<Record<string, unknown>>;
    [key: string]: unknown;
  };
}

interface StoredPersonalVaultRecord {
  usernameLower: string;
  contactLower: string;
  savedAt: number;
  backup: PersonalAccountBackup;
}

interface StoredAdminVaultRecord {
  id: 'primary';
  savedAt: number;
  snapshot: AdminSnapshotBackup;
}

const DB_NAME = 'inwhatgrap_vault_db';
const DB_VERSION = 1;
const STORE_PERSONAL = 'personal_vaults';
const STORE_ADMIN = 'admin_vault';

function openVaultDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof window === 'undefined' || !('indexedDB' in window)) {
        resolve(null);
        return;
      }
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PERSONAL)) {
          db.createObjectStore(STORE_PERSONAL, { keyPath: 'usernameLower' });
        }
        if (!db.objectStoreNames.contains(STORE_ADMIN)) {
          db.createObjectStore(STORE_ADMIN, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePersonalVault(backup: PersonalAccountBackup | null | undefined): Promise<void> {
  if (!backup || backup.kind !== 'inwhatgrap-user-backup' || !backup.user?.username) return;
  const usernameLower = String(backup.user.username).trim().replace(/^@+/, '').toLowerCase();
  if (!usernameLower) return;
  const contactLower =
    typeof backup.user.contact === 'string' ? backup.user.contact.trim().toLowerCase() : '';

  const db = await openVaultDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_PERSONAL, 'readwrite');
      const store = tx.objectStore(STORE_PERSONAL);
      const record: StoredPersonalVaultRecord = {
        usernameLower,
        contactLower,
        savedAt: Date.now(),
        backup,
      };
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {
        // Ignore close error
      }
      resolve();
    }
  });
}

export async function findPersonalVaultByIdentifier(
  identifier: string
): Promise<PersonalAccountBackup | null> {
  const clean = identifier.trim().replace(/^@+/, '').toLowerCase();
  if (!clean) return null;

  const db = await openVaultDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PERSONAL, 'readonly');
      const store = tx.objectStore(STORE_PERSONAL);
      const directReq = store.get(clean);
      directReq.onsuccess = () => {
        const direct = directReq.result as StoredPersonalVaultRecord | undefined;
        if (direct?.backup) {
          db.close();
          resolve(direct.backup);
          return;
        }
        const allReq = store.getAll();
        allReq.onsuccess = () => {
          const all = Array.isArray(allReq.result)
            ? (allReq.result as StoredPersonalVaultRecord[])
            : [];
          const match = all.find(
            (r) =>
              r.usernameLower === clean ||
              (r.contactLower && r.contactLower === clean)
          );
          db.close();
          resolve(match?.backup || null);
        };
        allReq.onerror = () => {
          db.close();
          resolve(null);
        };
      };
      directReq.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {
        // Ignore close error
      }
      resolve(null);
    }
  });
}

export async function saveAdminVault(snapshot: AdminSnapshotBackup | null | undefined): Promise<void> {
  if (!snapshot?.data || !Array.isArray(snapshot.data.users)) return;
  const db = await openVaultDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_ADMIN, 'readwrite');
      const store = tx.objectStore(STORE_ADMIN);
      const record: StoredAdminVaultRecord = {
        id: 'primary',
        savedAt: Date.now(),
        snapshot,
      };
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {
        // Ignore close error
      }
      resolve();
    }
  });
}

export async function loadAdminVault(): Promise<AdminSnapshotBackup | null> {
  const db = await openVaultDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_ADMIN, 'readonly');
      const store = tx.objectStore(STORE_ADMIN);
      const req = store.get('primary');
      req.onsuccess = () => {
        const rec = req.result as StoredAdminVaultRecord | undefined;
        db.close();
        resolve(rec?.snapshot || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {
        // Ignore close error
      }
      resolve(null);
    }
  });
}
