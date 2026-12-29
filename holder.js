import { element, formatExpiry, issuerKeys, modes, post, renderDocument, takeFragment } from './client.js';
import { verifyDocument } from './verifier.js';

import QR from './qr.js';
takeFragment();
const walletStatus = document.querySelector('#wallet-status');
const wallet = document.querySelector('#wallet');
const form = document.querySelector('#share-form');
const issuer = document.querySelector('#issuer');
const lifetime = document.querySelector('#lifetime');
const consent = document.querySelector('#consent');
const create = document.querySelector('#create');
const shareStatus = document.querySelector('#share-status');
const linkStatus = document.querySelector('#link-status');
const preview = document.querySelector('#preview');
const links = document.querySelector('#links');
const list = document.querySelector('#link-list');
const records = new Map();
const holderPost = (path, body = {}) => post('holder/' + path, body, { credentials: 'same-origin' });
const selectedMode = () => new FormData(form).get('mode');

function refreshPreview() {
  renderDocument(preview, records.get(issuer.value)[selectedMode()]);
}

function drawQr({ size, bits }, canvas) {
  const margin = 4;
  const scale = 8;
  canvas.width = canvas.height = (size + margin * 2) * scale;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === '1') {
      context.fillRect((i % size + margin) * scale, (Math.floor(i / size) + margin) * scale, scale, scale);
    }
  }
}

function addLink(link) {
  const { token, url, issuerId, mode, expiresAt } = link;
  const { modules } = QR.create(url,{errorCorrectionLevel:'M'});
  const qr={size:modules.size,bits:modules.data.join('')};
  if (expiresAt <= Date.now()) return null;
  const item = element('li', '', 'link');
  const label = records.get(issuerId)[mode].issuer + ' · ' + modes[mode];
  const title = element('h3', label);
  title.tabIndex = -1;
  const expiry = element('p', 'Link expires ' + formatExpiry(expiresAt) + ' (local time)', 'expiry');
  const actions = element('div', '', 'actions');
  const copy = element('button', 'Copy link', 'primary');
  const revoke = element('button', 'Revoke', 'secondary');
  revoke.setAttribute('aria-label', 'Revoke link for ' + label);
  const manual = element('div', '', 'manual-link');
  manual.hidden = true;
  const inputLabel = element('label', 'Select and copy this link');
  const input = element('input');
  input.type = 'text';
  input.readOnly = true;
  input.value = url;
  inputLabel.append(input);
  manual.append(inputLabel);

  const details = element('details');
  const canvas = element('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'QR code for this share link');
  drawQr(qr, canvas);
  details.append(element('summary', 'Show QR code'), canvas,
    element('p', 'On the other phone, open Camera, point it at this code and tap the link that appears.', 'note'));
  actions.append(copy, revoke);
  item.append(title, expiry, actions, manual, details);
  list.prepend(item);
  links.hidden = false;

  const timer = setTimeout(() => finish('Link expired.'), expiresAt - Date.now());
  function finish(message) {
    if (!item.isConnected) return;
    clearTimeout(timer);
    if (item.contains(document.activeElement)) {
      if (list.childElementCount === 1) create.focus();
      else document.querySelector('#links-title').focus();
    }
    item.remove();
    links.hidden = list.childElementCount === 0;
    (links.hidden ? shareStatus : linkStatus).textContent = message;
  }

  copy.addEventListener('click', async () => {
    if (Date.now() >= expiresAt) return finish('Link expired.');
    try {
      await navigator.clipboard.writeText(url);
      if (item.isConnected) linkStatus.textContent = 'Link copied. You can now share it with the recipient.';
    } catch {
      if (!item.isConnected) return;
      manual.hidden = false;
      input.focus();
      input.select();
      linkStatus.textContent = 'Copy the selected link to share it.';
    }
  });
  revoke.addEventListener('click', async () => {
    revoke.disabled = true;
    try {
      await holderPost('revoke', { token });
      finish('Link revoked.');
    } catch {
      if (!item.isConnected) return;
      revoke.disabled = false;
      linkStatus.textContent = 'Could not revoke the link. Try again.';
    }
  });
  return title;
}

async function initialize() {
  const [data, keys] = await Promise.all([holderPost('records'), issuerKeys(AbortSignal.timeout(4_000))]);
  for (const pair of data.records) {
    const [full, performed] = await Promise.all([
      verifyDocument(pair.full, keys), verifyDocument(pair.performed, keys),
    ]);
    if(full.doc.type!=='full'||performed.doc.type!=='performed'||full.doc.issuerId!==performed.doc.issuerId)throw Error('Wrong record pairing');
    records.set(full.doc.issuerId, { full, performed });
    const option = element('option', full.issuer);
    option.value = full.doc.issuerId;
    issuer.append(option);
  }
  for (const minutes of data.lifetimes) {
    const option = element('option', minutes + ' minutes');
    option.value = String(minutes);
    lifetime.append(option);
  }
  refreshPreview();
  for (const link of data.active) addLink(link);
  walletStatus.textContent = '';
  wallet.hidden = false;
}

form.addEventListener('change', event => {
  shareStatus.textContent = '';
  if (event.target !== consent) consent.checked = false;
  if (event.target === issuer || event.target.name === 'mode') refreshPreview();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!consent.checked || create.disabled) return;
  const selection = { issuer: issuer.value, mode: selectedMode(), minutes: Number(lifetime.value), confirmed: true };
  create.disabled = true;
  consent.checked = false;
  shareStatus.textContent = 'Creating link…';
  try {
    const link = await holderPost('create', selection);
    const title = addLink(link);
    title?.focus();
    shareStatus.textContent = 'Share link created.';
  } catch {
    shareStatus.textContent = 'Could not create a link. If the wallet has 50 active links, revoke one and try again.';
  } finally {
    create.disabled = false;
  }
});

document.querySelector('#links-title').tabIndex = -1;
const unlock=document.querySelector('#unlock');
const pass=document.querySelector('#pass');
unlock.onsubmit=async event=>{
  event.preventDefault();
  const submit=unlock.querySelector('button');
  submit.disabled=true;
  try{
    await post('session',{pass:pass.value.trim().toLowerCase()},{credentials:'same-origin'});
    pass.value="";
    await initialize();
    unlock.hidden=true;
  }catch{
    walletStatus.textContent='Unable to open the demo. Check the code and your connection.';
    submit.disabled=false;
  }finally{pass.value=''}
};
document.querySelector('#lock').onclick=async()=>{
  try{await holderPost('lock');location.reload()}catch{walletStatus.textContent='Reconnect to lock this session.'}
};
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
function promptUnlock(){
  walletStatus.textContent='Invitation required. Use a current browser with signature verification support.';
  unlock.hidden=false;
}
promptUnlock();
