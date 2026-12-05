import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';

import { loadBlockPrelude } from '../../support/load-block-prelude.ts';

const { createTabs } = loadBlockPrelude();

describe('src/script-generation/domain/tabs-prelude.ts', () => {
  it('numbers the open pages first and later pages in the order they appear', () => {
    const first = {};
    const second = {};
    const context = Object.assign(new EventEmitter(), { pages: () => [first] });
    const tabs = createTabs(context);
    tabs.start();
    context.emit('page', second);
    expect(tabs.of(first)).toBe(1);
    expect(tabs.of(second)).toBe(2);
    expect(tabs.list().map((entry) => entry.tab)).toStrictEqual([1, 2]);
  });

  it('registers a page that responds before its page event', () => {
    const context = Object.assign(new EventEmitter(), { pages: () => [] });
    const tabs = createTabs(context);
    tabs.start();
    const early = {};
    expect(tabs.of(early)).toBe(1);
    context.emit('page', early);
    expect(tabs.list()).toHaveLength(1);
  });

  it('hands the number of the next page that appears to a waiter, in order', async () => {
    const context = Object.assign(new EventEmitter(), { pages: () => [{}] });
    const tabs = createTabs(context);
    tabs.start();
    const first = tabs.nextTab(500);
    const second = tabs.nextTab(500);
    context.emit('page', {});
    context.emit('page', {});
    expect(await Promise.all([first, second])).toStrictEqual([2, 3]);
  });

  it('gives null when no page appears in time and keeps the numbering', async () => {
    const context = Object.assign(new EventEmitter(), { pages: () => [] });
    const tabs = createTabs(context);
    tabs.start();
    expect(await tabs.nextTab(20)).toBeNull();
    const late = {};
    context.emit('page', late);
    expect(tabs.of(late)).toBe(1);
  });
});
