import { designObjectCount } from "../create/design";
import type { PartBundle } from "../create/part-bundle";

export type SavedComponent = { id: string; name: string; objectCount: number; revision?: number };
const databaseName = "3d-studio-design-assets";

function openLibrary() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("catalog", { keyPath: "id" }).createIndex("name", "name", { unique: true });
      request.result.createObjectStore("components");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function read<T>(store: string, query: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openLibrary();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = query(db.transaction(store).objectStore(store));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

export async function listSavedComponents(): Promise<SavedComponent[]> {
  const list = await read<SavedComponent[]>("catalog", store => store.getAll());
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

export async function readSavedComponent(id: string): Promise<{ component: SavedComponent; bundle: PartBundle }> {
  const db = await openLibrary();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(["catalog", "components"]);
      const catalog = transaction.objectStore("catalog").get(id);
      const source = transaction.objectStore("components").get(id);
      transaction.oncomplete = () => {
        if (catalog.result && source.result) resolve({ component: catalog.result, bundle: source.result });
        else reject(new Error("This saved component is unavailable."));
      };
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

export async function publishSavedComponent(component: SavedComponent, bundle: PartBundle): Promise<SavedComponent> {
  const db = await openLibrary();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(["catalog", "components"], "readwrite");
      const catalog = transaction.objectStore("catalog");
      const sources = transaction.objectStore("components");
      const current = catalog.get(component.id);
      const existing = sources.get(component.id);
      let updated: SavedComponent | undefined;
      let conflict: Error | undefined;
      transaction.oncomplete = () => {
        if (updated) resolve(updated);
        else reject(new Error("Could not publish the component source."));
      };
      transaction.onabort = () => reject(conflict ?? transaction.error ?? new Error("Could not publish the component source."));
      existing.onsuccess = () => {
        const revision = current.result?.revision ?? 1;
        if (!current.result || !existing.result || revision !== (component.revision ?? 1)) {
          conflict = new Error("This source changed while you were editing. Reopen the source to edit its latest version.");
          transaction.abort();
          return;
        }
        const record: SavedComponent = { ...current.result, revision: revision + 1, objectCount: designObjectCount(bundle.objects) };
        updated = record;
        catalog.put(record);
        sources.put({ ...bundle, title: record.name }, component.id);
      };
    });
  } finally { db.close(); }
}

export async function saveLocalComponent(bundle: PartBundle): Promise<SavedComponent> {
  const name = bundle.title.trim();
  if (!name || name.length > 80 || !bundle.objects.length) throw new Error("Select a component and enter a name of up to 80 characters.");
  const item = { id: crypto.randomUUID(), name, objectCount: designObjectCount(bundle.objects), revision: 1 };
  const db = await openLibrary();
  try {
    return await new Promise<SavedComponent>((resolve, reject) => {
      const transaction = db.transaction(["catalog", "components"], "readwrite");
      const catalog = transaction.objectStore("catalog");
      const summary = catalog.add(item);
      transaction.objectStore("components").add({ ...bundle, title: name }, item.id);
      transaction.oncomplete = () => resolve(item);
      transaction.onabort = () => reject(summary.error?.name === "ConstraintError"
        ? new Error("A component with that name already exists.") : transaction.error ?? new Error("Could not save the component."));
    });
  } finally { db.close(); }
}
