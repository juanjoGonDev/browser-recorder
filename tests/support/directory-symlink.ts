import { symlinkSync } from 'node:fs';
import process from 'node:process';

/** Uses Windows junctions so directory-link tests need no admin privilege. */
export function createDirectorySymlink(target: string, link: string): void {
  symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
}
