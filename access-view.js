const maxLease = 3_000;
const recheckAfter = 1_800;
const recheckTimeout = 1_100;

export function createAccessView({
  read, status, verify, show, cleared, canDisplay,
  clock = () => performance.now(),
  wallClock = Date.now, setTimer = setTimeout, cancelTimer = clearTimeout,
}) {
  let opened = null;

  function clear(reason) {
    if (!opened) return;
    const view = opened;
    opened = null;
    view.abort.abort();
    cancelTimer(view.check);
    cancelTimer(view.deadline);
    cleared(reason);
  }

  function applyAccess(view, access, started) {
    if (opened !== view) return false;
    if (!canDisplay()) {
      clear('hidden');
      return false;
    }
    const { expiresAt, serverNow } = access;
    if (!Number.isSafeInteger(expiresAt) || !Number.isSafeInteger(serverNow) ||
        (view.expiry !== undefined && expiresAt !== view.expiry)) {
      clear('unavailable');
      return false;
    }
    const expiry = Math.min(started + expiresAt - serverNow, view.monotonicExpiry ?? Infinity);
    if (expiry <= clock() || expiresAt <= wallClock()) {
      clear('expired');
      return false;
    }
    const deadline = Math.min(expiry - clock(), expiresAt - wallClock(), started + maxLease - clock());
    if (deadline <= 0) {
      clear('unavailable');
      return false;
    }
    view.expiry = expiresAt;
    view.monotonicExpiry = expiry;
    cancelTimer(view.deadline);
    view.deadline = setTimer(() => {
      clear(expiry <= clock() || expiresAt <= wallClock() ? 'expired' : 'unavailable');
    }, deadline);
    view.check = setTimer(() => recheck(view), Math.max(0, started + recheckAfter - clock()));
    return true;
  }

  async function recheck(view) {
    if (opened !== view) return;
    if (!canDisplay()) return clear('hidden');
    if (view.monotonicExpiry <= clock() || view.expiry <= wallClock()) return clear('expired');
    const started = clock();
    try {
      const signal = AbortSignal.any([view.abort.signal, AbortSignal.timeout(recheckTimeout)]);
      const access = await status(signal);
      if (signal.aborted) throw new Error('Access check timed out');
      applyAccess(view, access, started);
    } catch {
      if (opened === view) clear('unavailable');
    }
  }

  async function reveal() {
    if (opened || !canDisplay()) return;
    const view = { abort: new AbortController() };
    opened = view;
    const started = clock();
    view.deadline = setTimer(() => clear('unavailable'), maxLease);
    try {
      const signal = AbortSignal.any([view.abort.signal, AbortSignal.timeout(maxLease - 100)]);
      const { access, keys } = await read(signal);
      if (opened !== view || signal.aborted) return;
      const document = await verify(access.signed, keys);
      if (applyAccess(view, access, started)) show(document, access.expiresAt);
    } catch {
      if (opened === view) clear('unavailable');
    }
  }

  return { reveal, clear };
}
