function exactKeys(value, ...keys) {
  return !!value && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function decodeBase64Url(value, max) {
  if (typeof value !== 'string' || value.length > max || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('Invalid encoding');
  }
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  const canonical = btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  if (value !== canonical) throw new Error('Invalid encoding');
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function shortText(value) {
  return typeof value === 'string' && value.length <= 160 && value.trim() === value && value.length > 0 &&
    !/[\u0000-\u001f\u007f]/u.test(value);
}

const outcomes = ['reported', 'pending', 'invalid', 'withheld', 'not-performed'];

function validDocument(doc, id) {
  if (!exactKeys(doc, 'version', 'demo', 'issuerId', 'subjectAlias', 'collected', 'type', 'tests') ||
      doc.version !== 1 || doc.demo !== true || doc.issuerId !== id || !shortText(doc.subjectAlias) ||
      typeof doc.collected !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(doc.collected) ||
      !['full', 'performed'].includes(doc.type) || !Array.isArray(doc.tests) ||
      doc.tests.length < 1 || doc.tests.length > 30) return false;
  const date = new Date(doc.collected);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== doc.collected) return false;

  return doc.tests.every(test => {
    if (doc.type === 'performed') {
      return exactKeys(test, 'name', 'site') && shortText(test.name) && shortText(test.site);
    }
    return exactKeys(test, 'name', 'site', 'outcome') && shortText(test.name) && shortText(test.site) &&
      exactKeys(test.outcome, 'status', 'wording') && outcomes.includes(test.outcome.status) &&
      shortText(test.outcome.wording);
  });
}

export async function verifyDocument(envelope, keys) {
  if (!exactKeys(envelope, 'issuerId', 'payload', 'signature') || !Array.isArray(keys)) {
    throw new Error('Unrecognized signed envelope');
  }
  const matches = keys.filter(key => key.id === envelope.issuerId);
  const [issuer] = matches;
  if (matches.length !== 1 || !shortText(issuer.name)) throw new Error('Unknown demo issuer');

  const payload = decodeBase64Url(envelope.payload, 16_384);
  const signature = decodeBase64Url(envelope.signature, 86);
  const publicBytes = decodeBase64Url(issuer.publicKey, 122);
  if (signature.length !== 64 || publicBytes.length !== 91) throw new Error('Invalid signing material');
  const key = await crypto.subtle.importKey('spki', publicBytes, {name:'ECDSA',namedCurve:'P-256'}, false, ['verify']);
  if (!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'}, key, signature, payload)) throw new Error('Invalid demo signature');

  const doc = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(payload));
  if (!validDocument(doc, issuer.id)) throw new Error('Invalid signed document');
  return { doc, issuer: issuer.name };
}
