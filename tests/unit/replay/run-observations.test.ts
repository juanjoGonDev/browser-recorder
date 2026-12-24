import { describe, expect, it } from 'vitest';

import {
  MAX_EVIDENCE_ENTRIES,
  MAX_NAVIGATIONS,
  MAX_REQUESTS,
  createObservations,
  observe,
} from '../../../src/replay/domain/run-observations.ts';
import type {
  BlockMarker,
  EvidenceMarker,
  NavigationMarker,
  RequestMarker,
} from '../../../src/replay/domain/run-markers.ts';

const NAVIGATION: NavigationMarker = {
  kind: 'navigation',
  step: 1,
  tab: 1,
  status: 200,
  method: 'GET',
  url: 'https://h.test/a',
  atMs: 10,
};
const REQUEST: RequestMarker = {
  kind: 'request',
  step: 1,
  tab: 1,
  status: 404,
  failure: null,
  resourceType: 'script',
  method: 'GET',
  url: 'https://h.test/a.js',
  atMs: 12,
};
const BLOCK: BlockMarker = {
  kind: 'block',
  step: 2,
  tab: 1,
  reason: 'signature',
  status: 200,
  vendor: 'F5',
  supportId: '123',
  url: 'https://h.test/login',
};
const EVIDENCE: EvidenceMarker = {
  kind: 'evidence',
  tab: 1,
  screenshot: 'page-1.png',
  html: 'page-1.html',
  isHtmlTruncated: false,
};

function repeat<T>(count: number, make: (index: number) => T): T[] {
  return Array.from({ length: count }, (_, index) => make(index));
}

describe('src/replay/domain/run-observations.ts', () => {
  it('starts empty', () => {
    expect(createObservations()).toStrictEqual({
      block: null,
      navigations: { entries: [], droppedCount: 0 },
      requests: { entries: [], droppedCount: 0 },
      evidence: [],
      results: [],
    });
  });

  it('keeps the first block and ignores a later one', () => {
    const first = observe(createObservations(), BLOCK);
    const second = observe(first, { ...BLOCK, status: 429, vendor: null });
    expect(first.block).toStrictEqual({
      step: 2,
      tab: 1,
      reason: 'signature',
      status: 200,
      vendor: 'F5',
      supportId: '123',
      url: 'https://h.test/login',
    });
    expect(second.block).toBe(first.block);
  });

  it('lists navigations in order without their marker kind', () => {
    let state = observe(createObservations(), NAVIGATION);
    state = observe(state, {
      ...NAVIGATION,
      url: 'https://h.test/b',
      atMs: 20,
    });
    expect(state.navigations.entries.map((entry) => entry.url)).toStrictEqual([
      'https://h.test/a',
      'https://h.test/b',
    ]);
    expect(state.navigations.entries[0]).not.toHaveProperty('kind');
    expect(state.navigations.droppedCount).toBe(0);
  });

  it('holds exactly 200 navigations and counts the one over the cap', () => {
    let state = createObservations();
    for (const index of repeat(MAX_NAVIGATIONS, (n) => n)) {
      state = observe(state, { ...NAVIGATION, atMs: index });
    }
    expect(state.navigations.entries).toHaveLength(200);
    expect(state.navigations.droppedCount).toBe(0);
    state = observe(state, { ...NAVIGATION, atMs: 999 });
    expect(state.navigations.entries).toHaveLength(200);
    expect(state.navigations.droppedCount).toBe(1);
    expect(state.navigations.entries.at(-1)?.atMs).toBe(MAX_NAVIGATIONS - 1);
  });

  it('holds exactly 100 requests and says how many were omitted', () => {
    let state = createObservations();
    for (const index of repeat(MAX_REQUESTS + 5, (n) => n)) {
      state = observe(state, { ...REQUEST, atMs: index });
    }
    expect(state.requests.entries).toHaveLength(100);
    expect(state.requests.droppedCount).toBe(5);
  });

  it('keeps the navigation cap apart from the request cap', () => {
    let state = createObservations();
    for (const index of repeat(MAX_REQUESTS + 1, (n) => n)) {
      state = observe(state, { ...REQUEST, atMs: index });
    }
    state = observe(state, NAVIGATION);
    expect(state.navigations.entries).toHaveLength(1);
    expect(state.navigations.droppedCount).toBe(0);
  });

  it('keeps at most eight evidence entries', () => {
    let state = createObservations();
    for (const tab of repeat(MAX_EVIDENCE_ENTRIES + 2, (n) => n + 1)) {
      state = observe(state, { ...EVIDENCE, tab });
    }
    expect(state.evidence).toHaveLength(8);
    expect(state.evidence[0]).toStrictEqual({
      tab: 1,
      screenshot: 'page-1.png',
      html: 'page-1.html',
      isHtmlTruncated: false,
    });
  });
});
