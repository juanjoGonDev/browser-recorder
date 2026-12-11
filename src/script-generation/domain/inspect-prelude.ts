// The part of the runtime that reads a page without acting on it. Plain
// JavaScript inside a string, like the rest of the prelude: no backticks and no
// dollar-brace. It only ever ships in a script that was asked to stop and look.
// The functions named "InPage" run inside the page, so they use nothing else.
export const inspectPrelude = String.raw`const INSPECT_MAX_SNAPSHOT_BYTES = 16 * 1024;
const INSPECT_MAX_SNAPSHOT_LINES = 400;
const INSPECT_MAX_CANDIDATES = 50;
const INSPECT_MAX_GROUPS = 20;
const INSPECT_MAX_MESSAGE_BYTES = 64 * 1024;
const INSPECT_MAX_ELEMENTS = 5000;
const INSPECT_TEXT_LIMIT = 80;
const INSPECT_DATA_ATTRIBUTES = 5;
const INSPECT_GROUP_MIN = 3;
const INSPECT_GROUP_SAMPLES = 3;
const INSPECT_VALUE_LINE = /^(\s*-\s*(?:textbox|combobox|searchbox|spinbutton)\b(?:\s+"(?:[^"\\]|\\.)*")?[^:]*):.*$/;
const INSPECT_URL_LINE = /^(\s*-\s*\/url:\s*[^?#\s]*)[?#].*$/;

// A field shows what the person typed after its name: only the name stays. A
// link loses its query string and a selected option its mark, which would say
// what was chosen.
function cleanInspectLine(line) {
  return line.replace(INSPECT_VALUE_LINE, '$1').replace(INSPECT_URL_LINE, '$1').replace(/\s\[selected\]/, '');
}

// The aria snapshot lists what a field holds as a child line of its own.
const INSPECT_FIELD_LINE = /^\s*-\s*(?:textbox|searchbox|spinbutton)\b/;
const INSPECT_TEXT_CHILD = /^\s*-\s*text\b/;

function dropFieldContents(lines) {
  let fieldIndent = -1;
  return lines.filter((line) => {
    const indent = line.length - line.trimStart().length;
    if (indent <= fieldIndent) fieldIndent = -1;
    if (INSPECT_TEXT_CHILD.test(line) && fieldIndent >= 0) return false;
    if (INSPECT_FIELD_LINE.test(line)) fieldIndent = indent;
    return true;
  });
}

function boundInspectSnapshot(text) {
  const lines = text.split('\n').slice(0, INSPECT_MAX_SNAPSHOT_LINES * 2).map(cleanInspectLine);
  const kept = dropFieldContents(lines).slice(0, INSPECT_MAX_SNAPSHOT_LINES);
  return Buffer.from(kept.join('\n')).subarray(0, INSPECT_MAX_SNAPSHOT_BYTES).toString();
}

function outlineInPage(root) {
  const lines = [];
  const kinds = 'a,button,input,select,textarea,h1,h2,h3,h4,h5,h6,label,[role]';
  for (const element of [root, ...root.querySelectorAll(kinds)]) {
    const role = element.getAttribute('role') ?? element.tagName.toLowerCase();
    const name = element.getAttribute('aria-label') ?? (element.matches('input,textarea,select') ? '' : element.innerText ?? '');
    lines.push('- ' + role + ' "' + name.trim().replace(/\s+/g, ' ').slice(0, 80) + '"');
  }
  return lines.join('\n');
}

async function readInspectSnapshot(root) {
  let text;
  try {
    text = await root.ariaSnapshot();
  } catch {
    text = await root.evaluate(outlineInPage);
  }
  return boundInspectSnapshot(text);
}

function candidatesInPage(root, limit) {
  const kinds = 'a,button,input,select,textarea,summary,[role],[data-testid],[tabindex]';
  const textLimit = 80;
  const implicit = { a: 'link', button: 'button', select: 'combobox', textarea: 'textbox', summary: 'button' };
  const inputRoles = { checkbox: 'checkbox', radio: 'radio', button: 'button', submit: 'button', reset: 'button' };
  const isField = (element) => element.matches('input,textarea,select');
  const isShown = (element) => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  };
  const roleOf = (element) => {
    const tag = element.tagName.toLowerCase();
    const type = element.getAttribute('type') ?? 'text';
    if (tag === 'input') return element.getAttribute('role') ?? inputRoles[type] ?? 'textbox';
    return element.getAttribute('role') ?? implicit[tag] ?? (/^h[1-6]$/.test(tag) ? 'heading' : '');
  };
  const nameOf = (element) =>
    element.getAttribute('aria-label') ?? element.labels?.[0]?.innerText ?? element.getAttribute('placeholder') ?? textOf(element);
  const textOf = (element) => (isField(element) ? '' : (element.innerText ?? '').trim().replace(/\s+/g, ' ').slice(0, textLimit));
  const dataOf = (element) =>
    isField(element)
      ? []
      : [...element.attributes].filter((a) => a.name.startsWith('data-')).slice(0, 5).map((a) => [a.name, a.value.slice(0, textLimit)]);
  return [...root.querySelectorAll(kinds)]
    .filter(isShown)
    .slice(0, limit)
    .map((element) => ({
      tag: element.tagName.toLowerCase(),
      role: roleOf(element),
      name: nameOf(element).trim().slice(0, textLimit),
      text: textOf(element),
      testId: element.getAttribute('data-testid'),
      isDisabled: element.matches(':disabled') || element.getAttribute('aria-disabled') === 'true',
      data: dataOf(element),
    }));
}

function locatorForms(base, item) {
  const forms = [];
  if (item.testId) forms.push(['getByTestId(' + JSON.stringify(item.testId) + ')', () => base.getByTestId(item.testId)]);
  if (item.role && item.name) {
    const code = 'getByRole(' + JSON.stringify(item.role) + ', { name: ' + JSON.stringify(item.name) + ', exact: true })';
    forms.push([code, () => base.getByRole(item.role, { name: item.name, exact: true })]);
  }
  if (item.text) forms.push(['getByText(' + JSON.stringify(item.text) + ', { exact: true })', () => base.getByText(item.text, { exact: true })]);
  return forms;
}

async function countedLocators(base, item) {
  const counted = locatorForms(base, item).map(async ([code, make]) => ({ locator: code, matches: await make().count().catch(() => 0) }));
  return Promise.all(counted);
}

async function readInspectCandidates(base, root) {
  const items = await root.evaluate(candidatesInPage, INSPECT_MAX_CANDIDATES);
  return Promise.all(items.map(async (item) => ({ ...item, locators: await countedLocators(base, item) })));
}

function groupsInPage(root, limit) {
  const textLimit = 80;
  const isShown = (element) => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden';
  };
  const selectorOf = (child) => child.tagName.toLowerCase() + [...child.classList].sort().map((name) => '.' + CSS.escape(name)).join('');
  const textOf = (child) => (child.matches('input,textarea,select') ? '' : (child.innerText ?? '').trim().replace(/\s+/g, ' ').slice(0, textLimit));
  const groups = [];
  for (const parent of [root, ...[...root.querySelectorAll('*')].slice(0, 5000)]) {
    const buckets = new Map();
    for (const child of [...parent.children].filter(isShown)) {
      const key = selectorOf(child);
      buckets.set(key, [...(buckets.get(key) ?? []), child]);
    }
    for (const [selector, members] of buckets) {
      if (members.length >= 3) groups.push({ selector, count: members.length, samples: members.slice(0, 3).map(textOf) });
    }
  }
  return groups.sort((a, b) => b.count - a.count).slice(0, limit);
}

async function readInspectGroups(base, root) {
  const groups = await root.evaluate(groupsInPage, INSPECT_MAX_GROUPS);
  return Promise.all(groups.map(async (group) => ({ ...group, matches: await base.locator(group.selector).count().catch(() => 0) })));
}

// Whatever does not fit the line goes: candidates first, then groups, then the snapshot.
function boundInspection(result) {
  const sizeOf = () => Buffer.byteLength(JSON.stringify(result));
  for (const key of ['candidates', 'groups']) {
    while (sizeOf() > INSPECT_MAX_MESSAGE_BYTES && result[key].length > 0) result[key].length = Math.floor(result[key].length / 2);
  }
  while (sizeOf() > INSPECT_MAX_MESSAGE_BYTES && result.snapshot.length > 0) result.snapshot = result.snapshot.slice(0, result.snapshot.length >> 1);
  return JSON.stringify(result);
}

// The script ends here: the step it stopped before never runs.
async function inspectPage(close, page, scope) {
  const base = scope ?? page;
  const root = scope ?? page.locator('body');
  const result = {
    url: page.url(),
    isScoped: scope !== null,
    snapshot: await readInspectSnapshot(root),
    candidates: await readInspectCandidates(base, root),
    groups: await readInspectGroups(base, root),
  };
  await new Promise((resolve) => process.stdout.write('::inspect ' + boundInspection(result) + '\n', resolve));
  await close();
  process.exit(0);
}
`;
