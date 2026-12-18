import type { RunLogStore } from '../../src/replay-run-log/application/ports/run-log-store.ts';

export interface MemoryRunLogStore extends RunLogStore {
  /** Every call in order, as `method:argument` text. */
  readonly calls: string[];
  /** Folder names per slug. */
  readonly folders: Map<string, Set<string>>;
  /** `run.json` text by `slug/name`. */
  readonly files: Map<string, string>;
  failing: Partial<Record<keyof RunLogStore, Error>>;
}

/** An in-memory store that records what the service asks of it. */
export function createMemoryRunLogStore(): MemoryRunLogStore {
  const calls: string[] = [];
  const folders = new Map<string, Set<string>>();
  const files = new Map<string, string>();
  const namesOf = (slug: string): Set<string> => {
    const existing = folders.get(slug);
    if (existing !== undefined) return existing;
    const created = new Set<string>();
    folders.set(slug, created);
    return created;
  };
  const store: MemoryRunLogStore = {
    calls,
    folders,
    files,
    failing: {},
    makeRunsDirectory(slug) {
      calls.push(`makeRunsDirectory:${slug}`);
      const failure = store.failing.makeRunsDirectory;
      return failure === undefined
        ? Promise.resolve()
        : Promise.reject(failure);
    },
    makeFolder(slug, name) {
      calls.push(`makeFolder:${name}`);
      const failure = store.failing.makeFolder;
      if (failure !== undefined) return Promise.reject(failure);
      const names = namesOf(slug);
      if (names.has(name)) return Promise.resolve(false);
      names.add(name);
      return Promise.resolve(true);
    },
    writeRunJson(slug, name, json) {
      calls.push(`writeRunJson:${name}`);
      const failure = store.failing.writeRunJson;
      if (failure !== undefined) return Promise.reject(failure);
      files.set(`${slug}/${name}`, json);
      return Promise.resolve();
    },
    listFolders(slug) {
      calls.push('listFolders');
      const failure = store.failing.listFolders;
      if (failure !== undefined) return Promise.reject(failure);
      return Promise.resolve([...namesOf(slug)]);
    },
    removeFolder(slug, name) {
      calls.push(`removeFolder:${name}`);
      const failure = store.failing.removeFolder;
      if (failure !== undefined) return Promise.reject(failure);
      namesOf(slug).delete(name);
      return Promise.resolve();
    },
    readRunJson(slug, name) {
      calls.push(`readRunJson:${name}`);
      return Promise.resolve(files.get(`${slug}/${name}`) ?? null);
    },
    folderPath: (slug, name) => `/library/${slug}/runs/${name}`,
  };
  return store;
}
