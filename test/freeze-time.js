// Deterministic wall-clock for tests. Freezes argless `new Date()` and `Date.now()` to a fixed instant,
// while `new Date(ms)` / `new Date(iso)` keep working. Returns a restore function — call it in a finally
// (or after()) so the stub never leaks past the test. Use when a test, or the time-relative turns
// fixtures, must not depend on when the suite happens to run.
export function freezeTime(instant) {
  const Real = Date;
  const ms = instant instanceof Real ? instant.getTime() : Number(instant);
  globalThis.Date = class extends Real {
    constructor(...a) { if (a.length === 0) super(ms); else super(...a); }
    static now() { return ms; }
  };
  return () => { globalThis.Date = Real; };
}
