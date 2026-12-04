import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const REPO_URL = 'https://github.com/juanjoGonDev/browser-recorder';

function read(name: string): string {
  return readFileSync(path.join(ROOT, name), 'utf8');
}

describe('LICENSE', () => {
  const text = read('LICENSE');

  it('is the PolyForm Noncommercial License 1.0.0 with the required notice', () => {
    expect(text).toContain('# PolyForm Noncommercial License 1.0.0');
    expect(text).toContain('## Noncommercial Purposes');
    expect(text).toContain(
      'Required Notice: Copyright (c) 2026 Juan José González (https://github.com/juanjoGonDev)',
    );
  });
});

describe('package.json metadata', () => {
  const pkg = JSON.parse(read('package.json')) as Record<string, unknown>;

  it('declares the license, repository links and author', () => {
    expect(pkg['license']).toBe('PolyForm-Noncommercial-1.0.0');
    expect(pkg['private']).toBeUndefined();
    expect(pkg['files']).toEqual(['dist']);
    expect(pkg['engines']).toEqual({ node: '^22.19.0 || >=24.5.0' });
    expect(pkg['homepage']).toBe(`${REPO_URL}#readme`);
    expect(pkg['bugs']).toEqual({ url: `${REPO_URL}/issues` });
    expect(pkg['repository']).toEqual({
      type: 'git',
      url: `git+${REPO_URL}.git`,
    });
    expect(pkg['author']).toContain('juanjoGonDev');
  });

  it('keeps Patchright recovery commands pinned to the runtime dependency', () => {
    const dependencies = pkg['dependencies'] as Record<string, string>;
    const installCommands = read(
      'src/shared/domain/patchright-install-commands.ts',
    );

    expect(installCommands).toContain(
      `PATCHRIGHT_VERSION = '${dependencies['patchright']}'`,
    );
  });
});

describe('README.md', () => {
  const readme = read('README.md');

  it('has CI and license badges', () => {
    expect(readme).toContain(`${REPO_URL}/actions/workflows/ci.yml`);
    expect(readme).toContain('PolyForm Noncommercial');
  });

  it('documents npm consumer installation and source development', () => {
    expect(readme).toContain('npm install --global browser-recorder');
    expect(readme).toContain('pnpm install');
    expect(readme).toContain(
      'npm exec -y --package=patchright@1.63.0 -- patchright install chromium',
    );
  });

  it('states accurately that it is source-available, not open source', () => {
    const start = readme.indexOf('\n## License\n');
    expect(start).toBeGreaterThanOrEqual(0);
    const section = readme.slice(start);
    expect(section).toMatch(/source-available/i);
    expect(section).toMatch(/not an OSI/i);
    expect(section).toMatch(/commercial use/i);
  });
});

describe('issue templates', () => {
  it('disables blank issues and links private security reporting', () => {
    const config = read('.github/ISSUE_TEMPLATE/config.yml');
    expect(config).toContain('blank_issues_enabled: false');
    expect(config).toContain(`${REPO_URL}/security/advisories/new`);
  });

  it('bug report asks for the environment and warns about redaction', () => {
    const form = read('.github/ISSUE_TEMPLATE/bug_report.yml');
    for (const field of ['version', 'os', 'node', 'steps', 'expected']) {
      expect(form).toContain(`id: ${field}`);
    }
    expect(form).toContain('macOS');
    expect(form).toContain('Windows');
    expect(form).toContain('Linux');
    expect(form).toMatch(/redact/i);
    expect(form).toContain('recording.json');
  });

  it('feature request form exists', () => {
    expect(read('.github/ISSUE_TEMPLATE/feature_request.yml')).toContain(
      'name: Feature request',
    );
  });
});

describe('pull request template', () => {
  const template = read('.github/pull_request_template.md');

  it.each([
    '## What and why',
    '## How',
    '## Testing',
    '## Risks and rollback',
    '## Checklist',
    'Conventional Commit',
    'strict TDD',
    'Co-Authored-By',
    'CHANGELOG',
  ])('mentions %s', (needle) => {
    expect(template).toContain(needle);
  });
});

describe('contributor docs', () => {
  it('CONTRIBUTING.md covers setup, workflow and security reporting', () => {
    const text = read('CONTRIBUTING.md');
    for (const needle of [
      'pnpm install',
      'macOS',
      'Windows',
      'Linux',
      'AGENTS.md',
      '<type>/<slug>',
      'BROWSER_RECORDER_HEADED_TESTS',
      'SECURITY.md',
      'LICENSE',
    ]) {
      expect(text).toContain(needle);
    }
    expect(text).not.toMatch(/\bnpm install\b|\byarn\b/);
  });

  it('CODE_OF_CONDUCT.md is Contributor Covenant 2.1 with a contact', () => {
    const text = read('CODE_OF_CONDUCT.md');
    expect(text).toContain('# Contributor Covenant Code of Conduct');
    expect(text).toContain('version 2.1');
    expect(text).not.toContain('[INSERT CONTACT METHOD]');
    expect(text).toContain(`${REPO_URL}/security/advisories/new`);
  });

  it('SECURITY.md states supported versions and plaintext recordings', () => {
    const text = read('SECURITY.md');
    expect(text).toContain('## Supported versions');
    expect(text).toContain('## Scope');
    expect(text).toMatch(/plaintext/i);
    expect(text).toContain(`${REPO_URL}/security/advisories/new`);
  });

  it('CODEOWNERS assigns everything to the owner', () => {
    expect(read('.github/CODEOWNERS')).toContain('* @juanjoGonDev');
  });
});

describe('legacy provider documentation', () => {
  it.each([
    ['README.md', 'OpenSSL older than 3'],
    ['SECURITY.md', 'OpenSSL older than 3'],
  ])('%s says the flag is skipped on %s', (file, sentence) => {
    expect(read(file)).toContain(sentence);
  });

  it('SECURITY.md lists the older OpenSSL among the skipped restarts', () => {
    const row =
      read('SECURITY.md')
        .split('\n')
        .find((line) => line.startsWith('| Debug logs print')) ?? '';
    expect(row).toContain('OpenSSL older than 3');
    expect(row).toContain('never passed');
  });
});

describe('minimum Node version', () => {
  it.each([
    ['README.md', 'Node.js `^22.19.0 || >=24.5.0`'],
    ['CONTRIBUTING.md', 'Node.js `^22.19.0 || >=24.5.0`'],
    ['.github/ISSUE_TEMPLATE/bug_report.yml', 'placeholder: v22.19.0'],
  ])('%s states the minimum', (file, sentence) => {
    const text = read(file);
    expect(text).toContain(sentence);
    expect(text).not.toContain('22.13');
  });

  it.each(['README.md', 'CONTRIBUTING.md'])(
    '%s names the 24.5 floor and the refused lines',
    (file) => {
      const text = read(file).replace(/\s+/gu, ' ');
      expect(text).toMatch(/24\.5/u);
      expect(text).toMatch(/23\.x/u);
    },
  );

  it('is pinned in no other prose file', () => {
    expect(read('SECURITY.md')).not.toMatch(/Node\.js 22\./u);
    expect(read('AGENTS.md')).not.toMatch(/Node\.js 22\./u);
  });
});

describe('server chain completion docs', () => {
  const security = read('SECURITY.md');
  // Prettier wraps prose, so phrases are matched across line breaks.
  const flat = (text: string) => text.replace(/\s+/gu, ' ');
  const readme = flat(read('README.md'));

  it('SECURITY.md names the stores, the verified AIA intermediates and the guarantee', () => {
    const prose = flat(security);
    expect(prose).toContain(
      "Node trusts its default store, the operating system's store and the intermediates",
    );
    expect(prose).toMatch(/currently valid/u);
    expect(prose).toMatch(/issues the previous certificate by signature/u);
    expect(prose).toMatch(/server verification is never disabled/iu);
    expect(prose).not.toContain('not the operating system');
  });

  it('SECURITY.md has a threat row for AIA fetches with every limit', () => {
    const row =
      security.split('\n').find((line) => line.includes('AIA URL')) ?? '';
    for (const limit of [
      '`http:` and `https:`',
      'no credentials',
      '5 URLs',
      '3 hops',
      '64 KiB',
      '10 s',
    ]) {
      expect(row).toContain(limit);
    }
  });

  it('README asks for NODE_EXTRA_CA_CERTS only for an authority in neither list', () => {
    expect(readme).toContain('only for an authority that is in neither');
    expect(readme).not.toMatch(/NODE_EXTRA_CA_CERTS[^\n]*intermediate/u);
  });

  it('AGENTS.md lists the server-trust feature', () => {
    expect(read('AGENTS.md')).toContain('`server-trust`');
  });
});

describe('cross-OS hygiene', () => {
  it('.gitattributes normalizes to LF and marks binaries', () => {
    const text = read('.gitattributes');
    expect(text).toContain('* text=auto eol=lf');
    expect(text).toMatch(/\*\.png\s+binary/);
  });

  it('.editorconfig matches the Prettier style', () => {
    expect(existsSync(path.join(ROOT, '.editorconfig'))).toBe(true);
    const text = read('.editorconfig');
    expect(text).toContain('root = true');
    expect(text).toContain('end_of_line = lf');
    expect(text).toContain('indent_size = 2');
    expect(text).toContain('insert_final_newline = true');
  });
});
