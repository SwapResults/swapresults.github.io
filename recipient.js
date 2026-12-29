import { element, formatExpiry, issuerKeys, post, renderDocument, takeFragment } from './client.js';
import { createAccessView } from './access-view.js';
import { verifyDocument } from './verifier.js';

let token = takeFragment();
const reveal = document.querySelector('#reveal');
const hide = document.querySelector('#hide');
const status = document.querySelector('#status');
const details = document.querySelector('#details');
const canDisplay = () => !document.hidden && navigator.onLine;

const messages = {
  hidden: 'Details cleared. Select Reveal to check access again.',
  offline: 'Details cleared. Reconnect to reveal again.',
  expired: 'The link has expired.',
  unavailable: 'The document is unavailable or its demo signature could not be verified.',
};

const view = createAccessView({
  async read(signal) {
    const [access, keys] = await Promise.all([post('view/reveal', { token }, { signal }), issuerKeys(signal)]);
    return { access, keys };
  },
  status: signal => post('view/status', { token }, { signal }),
  verify: verifyDocument,
  canDisplay,
  show(document, expiresAt) {
    const report = element('div');
    renderDocument(report, document);
    details.replaceChildren(
      element('p', 'Demo signature verified.', 'verified'),
      report,
      element('p', 'Link expires ' + formatExpiry(expiresAt) + ' (local time)', 'expiry'),
      element('p', 'Signature verification uses a configured demo issuer key. This record shows a past collection.', 'note'),
    );
    status.textContent = '';
    details.hidden = false;
    hide.hidden = false;
    details.focus({ preventScroll: true });
  },
  cleared(reason) {
    const returnFocus = details.contains(document.activeElement) || document.activeElement === hide;
    details.replaceChildren();
    details.hidden = true;
    hide.hidden = true;
    reveal.disabled = !token || !navigator.onLine || reason === 'expired';
    if (returnFocus && !document.hidden && !reveal.disabled) reveal.focus({ preventScroll: true });
    status.textContent = messages[reason];
  },
});

reveal.disabled = !token || !navigator.onLine;
if (!token) status.textContent = 'Open the original share link to reveal its document.';
else if (!navigator.onLine) status.textContent = messages.offline;
reveal.addEventListener('click', () => {
  if (reveal.disabled || !canDisplay()) return;
  reveal.disabled = true;
  status.textContent = 'Checking access and demo signature…';
  void view.reveal();
});
hide.addEventListener('click', () => view.clear('hidden'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) view.clear('hidden');
});
window.addEventListener('pagehide', () => view.clear('hidden'));
window.addEventListener('popstate', () => view.clear('hidden'));
window.addEventListener('pageshow', event => {
  if (event.persisted) view.clear('hidden');
});
window.addEventListener('offline', () => {
  view.clear('offline');
  if (token) {
    reveal.disabled = true;
    status.textContent = messages.offline;
  }
});
window.addEventListener('online', () => {
  if (token && status.textContent === messages.offline) {
    reveal.disabled = false;
    status.textContent = 'Connection restored. Select Reveal to check access again.';
  }
});

// Opening a different share on the same view.html URL can be a fragment-only navigation.
window.addEventListener('hashchange', () => {
  view.clear('hidden');
  token = takeFragment();
  reveal.disabled = !token || !navigator.onLine;
  status.textContent = !token ? 'Open the original share link to reveal its document.'
    : navigator.onLine ? 'New link. Select Reveal to check access.' : messages.offline;
});
