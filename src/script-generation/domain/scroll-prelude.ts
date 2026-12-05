// The page functions the runtime scrolls with. They run inside an isolated
// world through the DevTools protocol, never in the page's own. Keep this free
// of backticks and `${`: it is a raw template.
export const scrollPrelude = String.raw`const SCROLL_WORLD = '__browser_recorder_replay';

// The functions below run inside an isolated world through the DevTools
// protocol, never in the page's own: they are serialized with toString(), so
// they may not use this file's bindings.
function scrollWindowInIsolatedWorld(left, top) {
  window.scrollTo({ left, top, behavior: 'instant' });
}

// Waits, on the window, for one event that Patchright dispatches at the
// element to scroll. A composed event reaches the window from inside any open
// shadow root, and its path names the real element, so no path of child
// indexes, which cannot cross a shadow boundary, is needed.
function armScrollProbe(type, left, top) {
  const state = { scrolled: false, error: '' };
  const handler = (event) => {
    window.removeEventListener(type, handler, true);
    const [target] = event.composedPath();
    if (!(target instanceof Element)) {
      state.error = 'The element to scroll is not reachable';
      return;
    }
    target.scrollTo({ left, top, behavior: 'instant' });
    state.scrolled = true;
  };
  window.addEventListener(type, handler, true);
  window[Symbol.for(type)] = { state, handler };
}

// Like the scroll probe, but only reads where the element is.
function armPositionProbe(type) {
  const state = { position: null, error: '' };
  const handler = (event) => {
    window.removeEventListener(type, handler, true);
    const [target] = event.composedPath();
    if (target instanceof Element) state.position = [target.scrollLeft, target.scrollTop];
  };
  window.addEventListener(type, handler, true);
  window[Symbol.for(type)] = { state, handler };
}

function readWindowPosition() {
  return [window.scrollX, window.scrollY];
}

function readScrollProbe(type) {
  const probe = window[Symbol.for(type)];
  if (!probe) return { scrolled: false, error: '' };
  window.removeEventListener(type, probe.handler, true);
  delete window[Symbol.for(type)];
  return probe.state;
}

// Scrolls through a DevTools session of its own, one isolated world per frame,
// so the page's main world never runs replay code.
function createScrolling(context, { elementTimeoutMs }) {
  // How long the step's own scrollTo waits for its element. Every other lookup
  // names its bound, so none of them can fall back to this one by accident: a
  // lead passes a shrinking bound, a read-back a short one.
  const strictLookupMs = () => elementTimeoutMs;

  // The frames that host each element of the chain, the page's main frame first.
  async function framesOf(page, chain, lookupMs) {
    const frames = [page.mainFrame()];
    for (const locator of chain.slice(0, -1)) {
      const handle = await locator.elementHandle({ timeout: lookupMs() });
      try {
        const frame = await handle.contentFrame();
        if (!frame) throw new Error('The element that should hold a frame is not an iframe');
        frames.push(frame);
      } finally {
        await handle.dispose();
      }
    }
    return frames;
  }

  // The deepest frame with a DevTools session of its own: the page's, unless a
  // cross-origin frame lives in another process and the target is inside it.
  async function sessionFor(page, frames) {
    for (let depth = frames.length - 1; depth > 0; depth -= 1) {
      try {
        return { session: await context.newCDPSession(frames[depth]) };
      } catch {
        // Same process as its parent: the parent's session reaches it.
      }
    }
    return { session: await context.newCDPSession(page) };
  }

  function failureOf({ exceptionDetails }) {
    if (!exceptionDetails) return null;
    const description = exceptionDetails.exception?.description ?? exceptionDetails.text;
    return new Error(description.split('\n')[0].replace(/^Error: /, ''));
  }

  async function call({ session, world }, fn, args) {
    const result = await session.send('Runtime.callFunctionOn', {
      executionContextId: world,
      functionDeclaration: fn.toString(),
      arguments: args.map((value) => ({ value })),
      returnByValue: true,
    });
    const failure = failureOf(result);
    if (failure) throw failure;
    return result.result.value;
  }

  // An isolated world in every frame this session reaches; a frame of another
  // process is not reachable from it and is skipped.
  async function worldsOf(session) {
    const { frameTree } = await session.send('Page.getFrameTree');
    const worlds = [];
    const visit = async (node) => {
      try {
        const { executionContextId } = await session.send('Page.createIsolatedWorld', {
          frameId: node.frame.id,
          worldName: SCROLL_WORLD,
        });
        worlds.push(executionContextId);
      } catch {
        // Not a frame of this session.
      }
      for (const child of node.childFrames ?? []) await visit(child);
    };
    await visit(frameTree);
    return worlds;
  }

  // Arms a probe in every world, has Patchright dispatch one composed event at
  // the last element of the chain, then reads every world. The probe's own
  // functions decide what the world does with the event and what it reports.
  // An optional release undoes the arming when a read fails.
  async function probeElement(session, chain, probe) {
    const type = 'br-probe-' + globalThis.crypto.randomUUID();
    const worlds = await worldsOf(session);
    for (const world of worlds) await call({ session, world }, probe.arm, [type, ...probe.args]);
    let dispatchError = null;
    try {
      await chain[chain.length - 1].dispatchEvent(
        type,
        { bubbles: true, composed: true },
        { timeout: probe.lookupMs() },
      );
    } catch (error) {
      dispatchError = error;
    }
    const states = [];
    try {
      for (const world of worlds) states.push(await call({ session, world }, probe.read, [type]));
    } catch (error) {
      await releaseAll(session, { type, worlds, release: probe.release });
      throw error;
    }
    if (dispatchError) throw dispatchError;
    return { type, worlds, states };
  }

  // A probe that keeps something in the page (a listener) is released in every
  // world when its read fails, since the caller never learns its type.
  async function releaseAll(session, { type, worlds, release }) {
    if (!release) return;
    for (const world of worlds) await call({ session, world }, release, [type]).catch(() => {});
  }

  async function scrollElement(session, chain, { position: [left, top], lookupMs }) {
    const { states } = await probeElement(session, chain, {
      arm: armScrollProbe,
      read: readScrollProbe,
      args: [left, top],
      lookupMs,
    });
    const failed = states.find((state) => state.error !== '');
    if (failed) throw new Error(failed.error);
    if (!states.some((state) => state.scrolled)) {
      throw new Error('The element to scroll is no longer in the page');
    }
  }

  // One DevTools session for the frames that host the chain, detached after.
  // The lookups for those frames wait as long as the caller says.
  async function withSession({ page, chain, lookupMs }, run) {
    const frames = await framesOf(page, chain, lookupMs);
    const { session } = await sessionFor(page, frames);
    try {
      return await run(session);
    } finally {
      await session.detach().catch(() => {});
    }
  }

  function scrollInWorld(page, chain, { position, lookupMs }) {
    return withSession({ page, chain, lookupMs }, async (session) => {
      if (chain.length > 0) return scrollElement(session, chain, { position, lookupMs });
      const [world] = await worldsOf(session);
      await call({ session, world }, scrollWindowInIsolatedWorld, position);
    });
  }

  // Where the element is now, or null when it cannot be told.
  function positionInWorld(page, chain, lookupMs) {
    return withSession({ page, chain, lookupMs }, async (session) => {
      if (chain.length === 0) {
        const [world] = await worldsOf(session);
        return call({ session, world }, readWindowPosition, []);
      }
      const { states } = await probeElement(session, chain, { arm: armPositionProbe, read: readScrollProbe, args: [], lookupMs });
      return states.find((state) => state.position)?.position ?? null;
    });
  }

  return {
    scrollTo: (page, chain, position) => scrollInWorld(page, chain, { position, lookupMs: strictLookupMs }),
    scrollWithin: scrollInWorld,
    positionOf: positionInWorld,
    withSession,
    probeElement,
    worldsOf,
    callInWorld: call,
  };
}
`;
