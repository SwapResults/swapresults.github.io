const api='https://swap-results-demo.sergei-v-alexeev.workers.dev';
let session='';
export function takeFragment() {
  const value = location.hash.slice(1);
  if (location.hash || location.href.endsWith('#')) history.replaceState(null, '', location.pathname);
  return /^[\w-]{43}$/.test(value) ? value : '';
}

async function request(url, options) {
  const response = await fetch(api+url, { cache: 'no-store', redirect: 'error', ...options });
  if (!response.ok) throw new Error('Demo request unavailable');
  return response.json();
}

export function issuerKeys(signal) {
  return request('/issuer-keys', { credentials: 'omit', signal });
}

export async function post(path, body, { credentials = 'omit', signal = AbortSignal.timeout(4_000) } = {}) {
  const headers={'Content-Type':'application/json'};
  if(path.startsWith('holder/')){
    if(!session){
      try{session=sessionStorage.getItem('swap-demo-v1')||''}catch{}
      if(!/^[a-zA-Z0-9_-]{43}$/.test(session)){
        session=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('/','_').replaceAll('+','-').slice(0,43);
        try{sessionStorage.setItem('swap-demo-v1',session)}catch{}
      }
    }
    headers.Authorization='Bearer '+session;
  }
  const result=await request('/api/' + path, {
    method: 'POST', referrerPolicy: 'strict-origin', headers,
    credentials:'omit', signal, body: JSON.stringify(body),
  });
  return result;
}

export function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (className) item.className = className;
  return item;
}

const dateOnly = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' });
const dateTime = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });
export const formatExpiry = value => dateTime.format(value);
export const modes = { full: 'Full results', performed: 'Tests performed' };
const statuses = {
  reported: 'Reported', invalid: 'Invalid', pending: 'Pending',
  withheld: 'Withheld', 'not-performed': 'Not performed',
};

export function renderDocument(target, { doc, issuer }) {
  const heading = element('h2', modes[doc.type]);
  const issuerLine = element('p', issuer + ' · ' + doc.subjectAlias, 'issuer');
  const collected = element('p', 'Collected ' + dateOnly.format(new Date(doc.collected)), 'collection');
  const tests = element('ul', '', 'tests');
  for (const test of doc.tests) {
    const row = element('li', '', 'test');
    row.append(element('h3', test.name), element('p', test.site, 'site'));
    if (test.outcome) {
      row.append(element('p', statuses[test.outcome.status], 'outcome'),
        element('p', test.outcome.wording, 'wording'));
    }
    tests.append(row);
  }
  const notice = doc.type === 'performed'
    ? 'Outcomes are omitted. Only tests recorded as performed are listed.'
    : 'Outcomes appear as worded by the fictional issuer.';
  target.replaceChildren(heading, issuerLine, collected, tests, element('p', notice, 'note'));
}
