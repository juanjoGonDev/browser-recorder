// The page functions the wheel runtime reads the page with. Like the scroll
// ones they run inside an isolated world through the DevTools protocol, never
// in the page's own, and they are serialized with toString(): each is
// self-contained, with its helpers nested. Plain JavaScript inside a string,
// like the rest of the prelude: no backticks and no dollar-brace.
export const wheelProbePrelude = String.raw`// Where a wheel would reach the element: candidate points of its visible box
// whose deepest hit element (open shadow roots pierced) has the element as
// its nearest ancestor that scrolls on the requested axes. For the page, the
// element is the page's own scroller. Answers fractions of the element's box,
// so the caller can map them onto the box Patchright reports. The target and
// the answer stay under a symbol of the window until the probe is released.
// It also answers how far the target can scroll on each axis and where each
// axis starts (zero, or minus the extent for a right-to-left or vertical-rl
// scroller), so a wheel never aims past either end and chains into the scroller
// behind.
function armWheelProbe(type, settings) {
  const candidateFractions = [[0.5, 0.5], [0.25, 0.25], [0.75, 0.75], [0.25, 0.75]];
  const state = { isFound: false, fractions: [], error: '', max: null, min: null };
  const record = { state, handler: null, target: null, onScroll: null, scrollNode: null, lastSeen: null };
  const parentOf = (node) => {
    const root = node.getRootNode();
    return node.assignedSlot ?? node.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
  };
  const scrollsOn = (element) => {
    const style = getComputedStyle(element);
    const canScroll = (overflow, size, client) => /auto|scroll|overlay/u.test(overflow) && size > client;
    const isY = canScroll(style.overflowY, element.scrollHeight, element.clientHeight);
    const isX = canScroll(style.overflowX, element.scrollWidth, element.clientWidth);
    return isY || isX;
  };
  const deepHit = (x, y) => {
    let hit = document.elementFromPoint(x, y);
    for (;;) {
      const inner = hit?.shadowRoot?.elementFromPoint(x, y);
      if (!inner || inner === hit) return hit;
      hit = inner;
    }
  };
  // A frame takes the wheel for itself, so it counts as the scroller.
  const scrollerOf = (element) => {
    for (let node = element; node; node = parentOf(node)) {
      if (node === document.scrollingElement || node.tagName === 'IFRAME' || scrollsOn(node)) return node;
    }
    return null;
  };
  const boxOf = (target) =>
    target === document.scrollingElement
      ? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
      : target.getBoundingClientRect();
  const clearFractions = (target) => {
    const box = boxOf(target);
    const left = Math.max(box.left, 0);
    const top = Math.max(box.top, 0);
    const right = Math.min(box.left + box.width, window.innerWidth);
    const bottom = Math.min(box.top + box.height, window.innerHeight);
    if (right <= left || bottom <= top || box.width === 0 || box.height === 0) return [];
    const clear = [];
    for (const [shareX, shareY] of candidateFractions) {
      const x = left + shareX * (right - left);
      const y = top + shareY * (bottom - top);
      const hit = deepHit(x, y);
      if (hit && scrollerOf(hit) === target) clear.push([(x - box.left) / box.width, (y - box.top) / box.height]);
    }
    return clear;
  };
  // A page that removes the element in response to a scroll leaves a detached
  // element, which reads zero. A scroll event does not bubble and does not
  // leave its tree, so the first node of its path is the window, or the shadow
  // root that holds the element. A capture listener there runs before the
  // page's own on every node below (the document, the ancestors and the element
  // itself), so the position the scroll led to is kept. Only a page listener
  // that was registered earlier on that very node runs first.
  const watchScrolls = (target) => {
    if (target === document.scrollingElement) return;
    const root = target.getRootNode();
    record.scrollNode = root instanceof ShadowRoot ? root : window;
    record.onScroll = (event) => {
      if (event.target === target) record.lastSeen = [target.scrollLeft, target.scrollTop];
    };
    record.scrollNode.addEventListener('scroll', record.onScroll, true);
  };
  // The page scrolls the way its body flows: the viewport takes the writing
  // mode and the direction of the body, not those of the root element.
  const flowStyleOf = (target) =>
    getComputedStyle(target === document.scrollingElement ? (document.body ?? document.documentElement) : target);
  // An axis runs from minus its extent to zero when the content flows against
  // it: right to left inline, a vertical-rl block flow, a bottom-to-top inline
  // flow in a vertical mode. A reversed flex direction flips its own axis once
  // more, so a row-reverse box that flows right to left starts at zero again.
  // An offset below zero says so as well, whatever the style.
  const startsBelowZero = (target) => {
    const style = flowStyleOf(target);
    const isVertical = /^(vertical|sideways)/u.test(style.writingMode);
    const isFlex = target !== document.scrollingElement && style.display.endsWith('flex');
    const isRowReversed = isFlex && style.flexDirection === 'row-reverse';
    const isColumnReversed = isFlex && style.flexDirection === 'column-reverse';
    const isInlineReversed = (style.direction === 'rtl') !== isRowReversed;
    const isBlockReversed = style.writingMode.endsWith('-rl') !== isColumnReversed;
    const [isLeft, isUp] = isVertical ? [isBlockReversed, isInlineReversed] : [isInlineReversed, isBlockReversed];
    return [isLeft || target.scrollLeft < 0, isUp || target.scrollTop < 0];
  };
  const accept = (target) => {
    record.target = target;
    state.isFound = true;
    state.fractions = clearFractions(target);
    const extent = [Math.max(0, target.scrollWidth - target.clientWidth), Math.max(0, target.scrollHeight - target.clientHeight)];
    const isBelow = startsBelowZero(target);
    state.max = extent;
    state.min = extent.map((size, axis) => (isBelow[axis] ? -size : 0));
    watchScrolls(target);
  };
  window[Symbol.for(type)] = record;
  if (settings.isPage) {
    if (document.scrollingElement) accept(document.scrollingElement);
    else state.error = 'The page has no scroller';
    return;
  }
  record.handler = (event) => {
    window.removeEventListener(type, record.handler, true);
    const [target] = event.composedPath();
    if (target instanceof Element) accept(target);
    else state.error = 'The element to scroll is not reachable';
  };
  window.addEventListener(type, record.handler, true);
}

function readWheelProbe(type) {
  const record = window[Symbol.for(type)];
  if (!record) return { isFound: false, fractions: [], error: '' };
  if (record.handler) window.removeEventListener(type, record.handler, true);
  return record.state;
}

function readWheelPosition(type) {
  const target = window[Symbol.for(type)]?.target;
  if (!target) return null;
  if (target === document.scrollingElement) return [window.scrollX, window.scrollY];
  if (!target.isConnected) return window[Symbol.for(type)].lastSeen;
  return [target.scrollLeft, target.scrollTop];
}

// Whether a tick still on its way can move the target on toward where the
// ticks take it: the target is still in the page, and an axis short of that
// point has room left in the target's extent as it is now. A target the page
// removed, or one that stopped at the end of its extent, is not moving on.
function canWheelTargetMoveOn(type, toward) {
  const record = window[Symbol.for(type)];
  const target = record?.target;
  if (!target?.isConnected) return false;
  const isPage = target === document.scrollingElement;
  const here = isPage ? [window.scrollX, window.scrollY] : [target.scrollLeft, target.scrollTop];
  const extent = [target.scrollWidth - target.clientWidth, target.scrollHeight - target.clientHeight];
  const hasRoom = (axis) => {
    const low = (record.state.min?.[axis] ?? 0) < 0 ? -extent[axis] : 0;
    return toward[axis] > here[axis] ? here[axis] < low + extent[axis] : here[axis] > low;
  };
  return [0, 1].some((axis) => toward[axis] !== here[axis] && hasRoom(axis));
}

function releaseWheelProbe(type) {
  const record = window[Symbol.for(type)];
  if (record?.handler) window.removeEventListener(type, record.handler, true);
  if (record?.onScroll) record.scrollNode.removeEventListener('scroll', record.onScroll, true);
  delete window[Symbol.for(type)];
}
`;
