import { symlinkSync } from 'node:fs';
import process from 'node:process';

export function directorySymlinkType(
  target: string,
  platform: NodeJS.Platform = process.platform,
): 'junction' | 'dir' {
  if (platform !== 'win32') return 'dir';
  const normalized = target.replaceAll('/', '\\');
  const isExtendedUnc = normalized.toLowerCase().startsWith('\\\\?\\unc\\');
  const isUnc =
    normalized.startsWith('\\\\') && !normalized.startsWith('\\\\?\\');
  return isExtendedUnc || isUnc ? 'dir' : 'junction';
}

/** Use Windows junctions for local targets; UNC paths require directory links. */
export function createDirectorySymlink(target: string, link: string): void {
  symlinkSync(target, link, directorySymlinkType(target));
}
