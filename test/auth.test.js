import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CookieJar,
  createSession,
  login,
  parseForm,
  pickContractPath,
  portalFeedback,
} from '../src/auth.js';
import { SilAuthError, SilCredentialsError } from '../src/sil.js';

const BASE = 'https://www.lausanne.ch';
const PASSWORD = 's3cret pass';

// The auto_login page as the portal serves it, malformed input included.
const AUTO_LOGIN_HTML =
  "<html><body><FORM name='auto_login' method='post' action='/my.policy'> " +
  "<input type='hidden' name='username' value='TOKEN/+='>" +
  "<input type='hidden' name='password value='dummy'></FORM></body></html>";

const F5_AUTOPOST_HTML = `<html><body>
  <FORM name=external_data_post_cls method=post action="">
    <input type=hidden name=client_data value="SecurityDevice">
  </FORM>
  <script>document.external_data_post_cls.action = unescape("${BASE}/iam-ui-fusion/login.html?goto=/hors-arbo/-my-home");</script>
</body></html>`;

function reply(status, body = '', { location, cookies = [] } = {}) {
  const headers = new Headers();
  if (location) headers.set('location', location);
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(status === 204 ? null : body, { status, headers });
}

/**
 * Fake portal replaying the captured login flow. Records every request so the
 * tests can check where the password went.
 */
function fakePortal({ acceptPassword = PASSWORD, profiles } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const { pathname } = new URL(url);
    const method = init.method ?? 'GET';
    calls.push({ url, method, body: init.body ?? '', cookie: init.headers?.Cookie ?? '' });
    if (pathname === '/eb2sil-ui/diamond-smart-data/load') {
      if (String(init.headers?.Cookie).includes('MRHSession=logged')) {
        return reply(400, '{"error":"no query"}'); // logged in, but no Cube.js query
      }
      return reply(302, '', { location: '/my.policy', cookies: ['MRHSession=pre; path=/'] });
    }
    if (pathname === '/my.policy' && method === 'GET') {
      return reply(200, F5_AUTOPOST_HTML);
    }
    if (pathname === '/iam-ui-fusion/login.html') {
      return reply(200, '<html>login</html>', { cookies: ['JSESSIONID=iam; path=/'] });
    }
    if (pathname === '/iam-ui-fusion/frag/login/confirm') {
      const form = new URLSearchParams(init.body);
      if (form.get('pwd') !== acceptPassword) {
        return reply(200, '<div class="error">Identifiants invalides</div>');
      }
      return reply(
        202,
        JSON.stringify({
          'redirect-to': `${BASE}/iam-ui-fusion/cgu/check?goto=/hors-arbo/-my-home`,
        }),
      );
    }
    if (pathname === '/iam-ui-fusion/cgu/check') {
      return reply(202, AUTO_LOGIN_HTML);
    }
    if (pathname === '/my.policy' && method === 'POST') {
      return reply(302, '', {
        location: '/eb2sil-ui/diamond-smart-data/load',
        cookies: ['MRHSession=logged; path=/', 'LastMRH_Session=x; path=/'],
      });
    }
    if (pathname === '/legitimation/legit-iam-rp/profiles') {
      return reply(
        200,
        JSON.stringify(
          profiles ?? {
            apps: [
              {
                application: 'SIL',
                active: '111',
                urlapplication: '/eb2sil-ui/legit-iam-rp/activate/111',
              },
            ],
          },
        ),
      );
    }
    if (pathname.startsWith('/eb2sil-ui/legit-iam-rp/activate/')) {
      return reply(302, '', { location: '/my/home', cookies: ['SESSIONID=app; path=/'] });
    }
    return reply(200, 'ok');
  };
  return { fetchImpl, calls };
}

test('CookieJar stores, overwrites and deletes cookies', () => {
  const jar = new CookieJar();
  const headers = (...cookies) => {
    const h = new Headers();
    for (const c of cookies) h.append('set-cookie', c);
    return h;
  };
  jar.store(headers('a=1; path=/', 'b=2; HttpOnly'));
  jar.store(headers('a=3', 'b=; expires=Thu, 01 Jan 1970 00:00:00 GMT'));
  assert.equal(jar.header(), 'a=3');
  jar.store(headers('a=4; Max-Age=0'));
  assert.equal(jar.header(), '');
});

test('parseForm reads the auto_login form like a browser, malformed input included', () => {
  const form = parseForm(AUTO_LOGIN_HTML, 'auto_login');
  assert.equal(form.action, '/my.policy');
  assert.deepEqual(form.fields, { username: 'TOKEN/+=', 'password value=': '' });
  assert.equal(parseForm('<html></html>', 'auto_login'), null);
});

test('pickContractPath prefers the portal url, then the active/default reference', () => {
  assert.equal(
    pickContractPath({
      apps: [{ application: 'SIL', urlapplication: '/eb2sil-ui/legit-iam-rp/activate/9' }],
    }),
    '/eb2sil-ui/legit-iam-rp/activate/9',
  );
  assert.equal(
    pickContractPath({ apps: [{ application: 'SIL', defaut: '7' }] }),
    '/eb2sil-ui/legit-iam-rp/activate/7',
  );
  assert.equal(pickContractPath({ apps: [{ application: 'OTHER', active: '1' }] }), null);
  assert.equal(pickContractPath(null), null);
});

test('login replays the portal flow and returns the session cookie', async () => {
  const { fetchImpl, calls } = fakePortal();
  const cookie = await login({ email: 'me@example.com', password: PASSWORD }, fetchImpl);

  assert.match(cookie, /MRHSession=logged/);
  assert.match(cookie, /SESSIONID=app/);
  // The password goes to the IAM confirm endpoint only.
  const withPassword = calls.filter((c) => String(c.body).includes(encodeURIComponent('s3cret')));
  assert.deepEqual(
    withPassword.map((c) => new URL(c.url).pathname),
    ['/iam-ui-fusion/frag/login/confirm'],
  );
  // The one-time token is handed to F5, with the browser's exact field names.
  const policyPost = calls.find((c) => c.method === 'POST' && c.url.endsWith('/my.policy'));
  assert.equal(policyPost.body, 'username=TOKEN%2F%2B%3D&password+value%3D=');
  // The default contract from the profiles is activated.
  assert.ok(calls.some((c) => c.url.endsWith('/eb2sil-ui/legit-iam-rp/activate/111')));
});

test('login activates the configured contract without asking the profiles', async () => {
  const { fetchImpl, calls } = fakePortal();
  await login({ email: 'me@example.com', password: PASSWORD, contract_ref: '222' }, fetchImpl);
  assert.ok(calls.some((c) => c.url.endsWith('/eb2sil-ui/legit-iam-rp/activate/222')));
  assert.ok(!calls.some((c) => c.url.includes('/profiles')));
});

test('login rejects wrong credentials and invalid input with SilCredentialsError', async () => {
  const { fetchImpl } = fakePortal();
  await assert.rejects(
    login({ email: 'me@example.com', password: 'wrong' }, fetchImpl),
    SilCredentialsError,
  );
  await assert.rejects(login({ email: '', password: '' }, fetchImpl), SilCredentialsError);
  await assert.rejects(
    login({ email: 'a', password: 'b', contract_ref: '../x' }, fetchImpl),
    SilCredentialsError,
  );
});

test('login fails when no SiL contract is found', async () => {
  const { fetchImpl } = fakePortal({ profiles: { apps: [] } });
  await assert.rejects(login({ email: 'a', password: PASSWORD }, fetchImpl), SilAuthError);
});

test('login never follows a redirect off the portal', async () => {
  const fetchImpl = async () => reply(302, '', { location: 'https://evil.example/steal' });
  await assert.rejects(login({ email: 'a', password: 'b' }, fetchImpl), /off the SiL portal/);
});

// --- Session ------------------------------------------------------------------

const CREDS = { email: 'me@example.com', password: PASSWORD, contract_ref: '', cookie: '' };

function fakeSession({ loginResults = [], fetchResults = [] }) {
  const logins = [];
  const fetches = [];
  const session = createSession({
    loginImpl: async (config) => {
      logins.push(config.email);
      const next = loginResults.shift();
      if (next instanceof Error) throw next;
      return next;
    },
    fetchDailyImpl: async (config) => {
      fetches.push(config.cookie);
      const next = fetchResults.shift();
      if (next instanceof Error) throw next;
      return next;
    },
  });
  return { session, logins, fetches };
}

test('session logs in once and reuses the cookie', async () => {
  const { session, logins, fetches } = fakeSession({
    loginResults: ['c1'],
    fetchResults: [new Map(), new Map()],
  });
  await session.fetchDaily(CREDS, 'a', 'b');
  await session.fetchDaily(CREDS, 'a', 'b');
  assert.equal(logins.length, 1);
  assert.deepEqual(fetches, ['c1', 'c1']);
});

test('session logs in again once when the session expired', async () => {
  const { session, logins, fetches } = fakeSession({
    loginResults: ['c1', 'c2'],
    fetchResults: [new Map(), new SilAuthError('expired'), new Map([['d', 1]])],
  });
  await session.fetchDaily(CREDS, 'a', 'b');
  const result = await session.fetchDaily(CREDS, 'a', 'b');
  assert.equal(result.get('d'), 1);
  assert.equal(logins.length, 2);
  assert.deepEqual(fetches, ['c1', 'c1', 'c2']);
});

test('session does not loop when a fresh login is refused by the data endpoint', async () => {
  const { session, logins } = fakeSession({
    loginResults: ['c1'],
    fetchResults: [new SilAuthError('refused')],
  });
  await assert.rejects(session.fetchDaily(CREDS, 'a', 'b'), SilAuthError);
  assert.equal(logins.length, 1);
});

test('session does not retry rejected credentials until they change or force', async () => {
  const { session, logins } = fakeSession({
    loginResults: [new SilCredentialsError('bad'), 'c1', 'c2'],
    fetchResults: [new Map(), new Map()],
  });
  await assert.rejects(session.fetchDaily(CREDS, 'a', 'b'), SilCredentialsError);
  await assert.rejects(session.fetchDaily(CREDS, 'a', 'b'), SilCredentialsError);
  assert.equal(logins.length, 1, 'the poll must not hammer the login');

  await session.fetchDaily({ ...CREDS, password: 'new' }, 'a', 'b');
  assert.equal(logins.length, 2, 'changed credentials are tried');

  const { session: other, logins: otherLogins } = fakeSession({
    loginResults: [new SilCredentialsError('bad'), 'c1'],
    fetchResults: [new Map()],
  });
  await assert.rejects(other.fetchDaily(CREDS, 'a', 'b'), SilCredentialsError);
  await other.fetchDaily(CREDS, 'a', 'b', { force: true });
  assert.equal(otherLogins.length, 2, 'force retries');
});

test('session uses the pasted cookie when no credentials are set', async () => {
  const { session, logins, fetches } = fakeSession({ fetchResults: [new Map()] });
  await session.fetchDaily({ ...CREDS, email: '', password: '', cookie: 'manual' }, 'a', 'b');
  assert.equal(logins.length, 0);
  assert.deepEqual(fetches, ['manual']);
});

test('a rejected login carries the portal reason, never the credentials', () => {
  const answer = {
    feedback: {
      heading: 'Erreur de connexion',
      messages: [{ field: 'password', step: 0, message: 'Vos identifiants sont incorrects.' }],
    },
  };
  assert.equal(portalFeedback(answer), 'Vos identifiants sont incorrects.');
  assert.equal(
    portalFeedback({ feedback: { heading: 'Erreur de connexion' } }),
    'Erreur de connexion',
  );
  assert.equal(portalFeedback(undefined), '');
  assert.equal(portalFeedback({ 'redirect-to': '/x' }), '');
});
