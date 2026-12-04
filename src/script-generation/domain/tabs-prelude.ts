// Tab numbers shared by every marker and by the evidence file names. Plain
// JavaScript inside a string: no backticks and no dollar-brace.
export const tabsPrelude = String.raw`// Pages are numbered from 1 in the order the script first sees them.
function createTabs(context) {
  const pages = [];
  const waiters = [];
  const add = (page) => {
    if (pages.includes(page)) return;
    pages.push(page);
    const waiter = waiters.shift();
    if (waiter) waiter(pages.length);
  };
  return {
    start() {
      for (const page of context.pages?.() ?? []) add(page);
      context.on('page', add);
    },
    of(page) {
      add(page);
      return pages.indexOf(page) + 1;
    },
    // The number of the next page to appear, or null when none does in time.
    // A popup's first document is answered before its page is announced.
    nextTab(timeoutMs) {
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiters.splice(waiters.indexOf(waiter), 1);
          resolve(null);
        }, timeoutMs);
        const waiter = (tab) => {
          clearTimeout(timer);
          resolve(tab);
        };
        waiters.push(waiter);
      });
    },
    list() {
      return pages.map((page, index) => ({ tab: index + 1, page }));
    },
  };
}
`;
