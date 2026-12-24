const WINDOW_MS = 60_000;

/** A sliding minute: whether one more request fits at `now`. */
export function createRateLimit(
  maxPerMinute: number,
): (now: number) => boolean {
  let seen: number[] = [];
  return (now) => {
    seen = seen.filter((at) => now - at < WINDOW_MS);
    if (seen.length >= maxPerMinute) return false;
    seen.push(now);
    return true;
  };
}
