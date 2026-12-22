// The test IdP only answers inside the isolated QA tab. No listening port,
// kept key, or endpoint that could sign a caller's choice of identity.
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { DOMParser } from '@xmldom/xmldom';
import { SignedXml } from 'xml-crypto';

const protocol = 'urn:oasis:names:tc:SAML:2.0:protocol';
const assertion = 'urn:oasis:names:tc:SAML:2.0:assertion';
const exclusive = 'http://www.w3.org/2001/10/xml-exc-c14n#';
const xml = value => String(value).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[c]);
const id = () => '_' + randomUUID();

function sign(document, name, privateKey, publicCert) {
  const signature = new SignedXml({
    privateKey, publicCert, canonicalizationAlgorithm: exclusive,
    signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
  });
  const xpath = `/*[local-name()='${name}']`;
  signature.addReference({
    xpath, digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256',
    transforms: ['http://www.w3.org/2000/09/xmldsig#enveloped-signature', exclusive],
  });
  signature.computeSignature(document, {
    prefix: 'ds', location: { reference: xpath + "/*[local-name()='Issuer']", action: 'after' },
  });
  return signature.getSignedXml();
}

function requestId(params, redirect, ssoUrl, { acs, audience }) {
  const encoded = params.get('SAMLRequest');
  if (!encoded || encoded.length > 65536 || params.getAll('SAMLRequest').length !== 1) throw Error();
  const bytes = Buffer.from(encoded, 'base64');
  const source = (redirect ? inflateRawSync(bytes, { maxOutputLength: 65536 }) : bytes).toString();
  if (/<!/i.test(source)) throw Error();
  const root = new DOMParser({ onError() { throw Error(); } }).parseFromString(source, 'text/xml').documentElement;
  const issuers = root.getElementsByTagNameNS(assertion, 'Issuer');
  const request = root.getAttribute('ID');
  if (root.localName !== 'AuthnRequest' || root.namespaceURI !== protocol || root.getAttribute('Version') !== '2.0'
      || !request || !/^[A-Za-z_][\w.-]{0,255}$/.test(request)
      || issuers.length !== 1 || issuers[0].parentNode !== root || issuers[0].textContent !== audience
      || (root.hasAttribute('Destination') && root.getAttribute('Destination') !== ssoUrl)
      || (root.hasAttribute('AssertionConsumerServiceURL') && root.getAttribute('AssertionConsumerServiceURL') !== acs)) {
    throw Error();
  }
  return request;
}

export function createIdp() {
  const { privateKey: key } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  // OpenSSL cannot reopen the socket Node gives it as stdin on Linux, so the
  // key goes through a private file that is removed at once. Omitting -out makes
  // macOS LibreSSL write the certificate to stdout, not to a file named "-".
  const folder = mkdtempSync(path.join(tmpdir(), 'orc-qa-idp-'));
  let pem;
  try {
    const keyFile = path.join(folder, 'key.pem');
    writeFileSync(keyFile, key, { mode: 0o600 });
    pem = execFileSync('openssl', ['req', '-x509', '-new', '-key', keyFile, '-sha256',
      '-subj', '/CN=Orc disposable QA', '-days', '1'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  const certificate = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)[0];
  const issuer = 'https://orc-qa-idp.localhost/' + randomUUID();
  const ssoUrl = issuer + '/sso';

  function form(request, origin, identity) {
    const { acs, audience, nameId, attributes = {} } = identity;
    const target = new URL(acs);
    if (target.origin !== origin || target.username || target.password || target.hash
        || !audience || !nameId || !['GET', 'POST'].includes(request.method)) throw Error();
    const redirect = request.method === 'GET';
    const params = redirect ? new URL(request.url).searchParams : new URLSearchParams(request.postData);
    const replyTo = requestId(params, redirect, ssoUrl, identity);
    const now = Date.now();
    const at = new Date(now).toISOString();
    const expires = new Date(now + 120000).toISOString();
    const base = `ID="${id()}" Version="2.0" IssueInstant="${at}"`;
    const issuerTag = `<saml:Issuer>${issuer}</saml:Issuer>`;
    const attrs = Object.entries(attributes).map(([name, value]) =>
      `<saml:Attribute Name="${xml(name)}"><saml:AttributeValue>${xml(value)}</saml:AttributeValue></saml:Attribute>`).join('');
    const claim = sign(`<saml:Assertion xmlns:saml="${assertion}" ${base}>${issuerTag}
      <saml:Subject>
        <saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">${xml(nameId)}</saml:NameID>
        <saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">
          <saml:SubjectConfirmationData InResponseTo="${replyTo}" NotOnOrAfter="${expires}" Recipient="${xml(acs)}"/>
        </saml:SubjectConfirmation>
      </saml:Subject>
      <saml:Conditions NotBefore="${new Date(now - 30000).toISOString()}" NotOnOrAfter="${expires}">
        <saml:AudienceRestriction><saml:Audience>${xml(audience)}</saml:Audience></saml:AudienceRestriction>
      </saml:Conditions>
      <saml:AuthnStatement AuthnInstant="${at}" SessionIndex="${id()}">
        <saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport</saml:AuthnContextClassRef></saml:AuthnContext>
      </saml:AuthnStatement>
      ${attrs ? `<saml:AttributeStatement>${attrs}</saml:AttributeStatement>` : ''}
    </saml:Assertion>`, 'Assertion', key, certificate);
    const response = sign(`<samlp:Response xmlns:samlp="${protocol}" xmlns:saml="${assertion}" ID="${id()}" Version="2.0"
      IssueInstant="${at}" InResponseTo="${replyTo}" Destination="${xml(acs)}">${issuerTag}
      <samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>
      ${claim}</samlp:Response>`, 'Response', key, certificate);
    return `<!doctype html><meta name="referrer" content="no-referrer"><form method="post" action="${xml(acs)}">
      <input type="hidden" name="SAMLResponse" value="${Buffer.from(response).toString('base64')}">
      ${params.has('RelayState') ? `<input type="hidden" name="RelayState" value="${xml(params.get('RelayState'))}">` : ''}
      </form><script>document.forms[0].submit()</script>`;
  }

  return { config: { issuer, ssoUrl, certificate }, form };
}
