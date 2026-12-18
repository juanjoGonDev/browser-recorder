import type {
  RecordingFiles,
  RecordingRepository,
} from '../../src/script-library/application/ports/recording-repository.ts';

/** An in-memory repository that logs writes and can delay or fail them. */
export class MemoryRepository implements RecordingRepository {
  readonly files = new Map<string, RecordingFiles>();
  readonly writeLog: string[] = [];
  /** `lock`, `unlock` and the reads and writes between them, in order. */
  readonly lockLog: string[] = [];
  lockFailure: Error | null = null;
  writeDelayMs = 0;
  shouldFailNextWrite = false;

  listSlugs(): Promise<readonly string[]> {
    return Promise.resolve([...this.files.keys()]);
  }

  reserve(slug: string): Promise<boolean> {
    if (this.files.has(slug)) return Promise.resolve(false);
    this.files.set(slug, { recordingJson: '', scriptMjs: '' });
    return Promise.resolve(true);
  }

  async withLock<T>(slug: string, work: () => Promise<T>): Promise<T> {
    if (this.lockFailure !== null) throw this.lockFailure;
    this.lockLog.push(`lock ${slug}`);
    try {
      return await work();
    } finally {
      this.lockLog.push(`unlock ${slug}`);
    }
  }

  read(slug: string): Promise<unknown> {
    this.lockLog.push(`read ${slug}`);
    const files = this.files.get(slug);
    if (files === undefined) return Promise.reject(new Error('ENOENT'));
    return Promise.resolve(JSON.parse(files.recordingJson));
  }

  writeScript(slug: string, scriptMjs: string): Promise<void> {
    const files = this.files.get(slug);
    if (files === undefined) return Promise.reject(new Error('ENOENT'));
    this.files.set(slug, { ...files, scriptMjs });
    this.writeLog.push(`script ${slug}`);
    this.lockLog.push(`script ${slug}`);
    return Promise.resolve();
  }

  async write(slug: string, files: RecordingFiles): Promise<void> {
    this.writeLog.push(`start ${slug}`);
    this.lockLog.push(`write ${slug}`);
    await new Promise((resolve) => setTimeout(resolve, this.writeDelayMs));
    if (this.shouldFailNextWrite) {
      this.shouldFailNextWrite = false;
      throw new Error('disk full');
    }
    this.files.set(slug, files);
    this.writeLog.push(`end ${slug}`);
  }

  move(from: string, to: string): Promise<void> {
    const files = this.files.get(from);
    if (files === undefined || this.files.has(to)) {
      return Promise.reject(new Error('target exists'));
    }
    this.files.delete(from);
    this.files.set(to, files);
    return Promise.resolve();
  }

  remove(slug: string): Promise<void> {
    this.files.delete(slug);
    return Promise.resolve();
  }

  scriptPath(slug: string): string {
    return `/lib/${slug}/script.mjs`;
  }

  runsPath(slug: string): string {
    return `/lib/${slug}/runs`;
  }
}
