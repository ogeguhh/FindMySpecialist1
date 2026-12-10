const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const Application = require('../src/Application');
const {
  JsonUserRepository,
  UnavailableUserRepository,
  createUserRepository
} = require('../src/repositories/UserRepository');

// Start an isolated application with temporary account storage.
async function withApp(callback, options = {}) {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'fms-test-')
  );

  const file = path.join(directory, 'users.json');
  const repository = options.repository ||
    new JsonUserRepository(file);

  let server;

  try {
    const app = new Application({
      userRepository: repository
    }).app;

    server = await new Promise((resolve, reject) => {
      const instance = app.listen(0, '127.0.0.1', () => {
        resolve(instance);
      });
      instance.once('error', reject);
    });

    const base = `http://127.0.0.1:${server.address().port}`;
    const cookies = new Map();

    async function request(route, method = 'GET', body) {
      const headers = {};

      if (cookies.size) {
        headers.Cookie = [...cookies.entries()]
          .map(([key, value]) => `${key}=${value}`)
          .join('; ');
      }

      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }

      const response = await fetch(base + route, {
        method,
        headers,
        redirect: 'manual',
        ...(body !== undefined
          ? { body: JSON.stringify(body) }
          : {})
      });

      for (const cookie of response.headers.getSetCookie()) {
        const pair = cookie.split(';')[0];
        const index = pair.indexOf('=');
        const key = pair.slice(0, index);
        const value = pair.slice(index + 1);

        if (value) cookies.set(key, value);
        else cookies.delete(key);
      }

      const text = await response.text();

      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }

      return {
        status: response.status,
        data,
        headers: response.headers
      };
    }

    await callback({
      request,
      repository,
      file,
      cookies
    });
  } finally {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }

    fs.rmSync(directory, {
      recursive: true,
      force: true
    });
  }
}

const credentials = {
  email: 'integration@example.com',
  password: 'TestPassword123!'
};

const validIntake = {
  city: 'Minneapolis',
  state: 'MN',
  zip: '55401',
  age: 25,
  insurerId: '',
  planId: '',
  symptoms: ['Acne', 'Skin Rash']
};

async function registerAndLogin(request) {
  const registered = await request(
    '/api/auth/register', 'POST', credentials
  );

  assert.equal(registered.status, 201);

  const loggedIn = await request(
    '/api/auth/login', 'POST', credentials
  );

  assert.equal(loggedIn.status, 200);
  return loggedIn;
}

// Application availability
test('health endpoint returns successful status', async () => {
  await withApp(async ({ request }) => {
    const result = await request('/api/health');

    assert.equal(result.status, 200);
    assert.equal(result.data.status, 'ok');
  });
});

// Account registration
test('registration creates an account with a hashed password', async () => {
  await withApp(async ({ request, file }) => {
    const result = await request(
      '/api/auth/register', 'POST', credentials
    );

    assert.equal(result.status, 201);

    const users = JSON.parse(fs.readFileSync(file, 'utf8'));

    assert.equal(users.length, 1);
    assert.equal(users[0].email, credentials.email);
    assert.notEqual(users[0].passwordHash, credentials.password);
    assert.match(users[0].passwordHash, /^\$2[aby]\$/);
    assert.equal(users[0].password, undefined);
  });
});

test('registration rejects duplicate emails regardless of case', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/register', 'POST', credentials);

    const result = await request('/api/auth/register', 'POST', {
      ...credentials,
      email: credentials.email.toUpperCase()
    });

    assert.equal(result.status, 400);
    assert.match(result.data.message, /already registered/i);
  });
});

test('backend rejects invalid email addresses', async () => {
  await withApp(async ({ request }) => {
    const result = await request('/api/auth/register', 'POST', {
      ...credentials,
      email: 'invalidemail'
    });

    assert.equal(result.status, 400);
  });
});

test('backend rejects short passwords', async () => {
  await withApp(async ({ request }) => {
    const result = await request('/api/auth/register', 'POST', {
      ...credentials,
      password: '123'
    });

    assert.equal(result.status, 400);
  });
});

// Authentication and sessions
test('registered user can log in and retrieve session', async () => {
  await withApp(async ({ request }) => {
    await registerAndLogin(request);

    const result = await request('/api/auth/me');

    assert.equal(result.status, 200);
    assert.equal(result.data.accessType, 'Login');
    assert.equal(result.data.email, credentials.email);
    assert.equal(result.data.passwordHash, undefined);
    assert.equal(result.data.password, undefined);
  });
});

test('incorrect password does not authenticate a new session', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/register', 'POST', credentials);

    const result = await request('/api/auth/login', 'POST', {
      ...credentials,
      password: 'IncorrectPassword'
    });

    assert.equal(result.status, 401);

    const session = await request('/api/auth/me');
    assert.equal(session.data.accessType, 'None');
  });
});

test('logout clears the authenticated browser session', async () => {
  await withApp(async ({ request }) => {
    await registerAndLogin(request);

    const logout = await request('/api/auth/logout', 'POST');

    assert.equal(logout.status, 200);

    const session = await request('/api/auth/me');
    assert.equal(session.data.accessType, 'None');
    assert.equal(session.data.email, null);
  });
});

test('guest session grants access to protected symptom search', async () => {
  await withApp(async ({ request }) => {
    const guest = await request('/api/auth/guest', 'POST', {});

    assert.equal(guest.status, 200);
    assert.equal(guest.data.accessType, 'Guest');

    const result = await request('/api/symptoms?q=headache');

    assert.equal(result.status, 200);
    assert.ok(result.data.symptoms.includes('Frequent Headaches'));
  });
});

test('unauthenticated users cannot access protected APIs', async () => {
  await withApp(async ({ request }) => {
    for (const route of [
      '/api/symptoms',
      '/api/catalog',
      '/api/providers/1000000001'
    ]) {
      const result = await request(route);
      assert.equal(result.status, 401);
    }
  });
});

test('unauthenticated users are redirected from protected pages', async () => {
  await withApp(async ({ request }) => {
    const result = await request('/intake.html');

    assert.equal(result.status, 302);
    assert.match(result.headers.get('location'), /authRequired/);
  });
});

// Saved preferences
test('guests cannot save account preferences', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});

    const result = await request('/api/auth/preferences', 'POST', {
      insurerId: 'healthpartners',
      planId: ''
    });

    assert.equal(result.status, 401);
  });
});

test('registered users can save and retrieve insurance preferences', async () => {
  await withApp(async ({ request }) => {
    await registerAndLogin(request);

    const saved = await request('/api/auth/preferences', 'POST', {
      insurerId: 'healthpartners',
      planId: ''
    });

    assert.equal(saved.status, 200);

    const session = await request('/api/auth/me');

    assert.equal(
      session.data.preferences.insurerId,
      'healthpartners'
    );
  });
});

test('saved preferences survive logout and fresh login', async () => {
  await withApp(async ({ request }) => {
    await registerAndLogin(request);

    await request('/api/auth/preferences', 'POST', {
      insurerId: 'healthpartners',
      planId: ''
    });

    await request('/api/auth/logout', 'POST');
    await request('/api/auth/login', 'POST', credentials);

    const session = await request('/api/auth/me');

    assert.equal(
      session.data.preferences.insurerId,
      'healthpartners'
    );

    assert.deepEqual(session.data.intake, {});
  });
});

test('invalid insurance selection is rejected', async () => {
  await withApp(async ({ request }) => {
    await registerAndLogin(request);

    const result = await request('/api/auth/preferences', 'POST', {
      insurerId: 'unknown-insurer',
      planId: ''
    });

    assert.equal(result.status, 400);
  });
});

// Intake validation
test('valid intake is accepted by the backend', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});

    const result = await request(
      '/api/intake/symptoms', 'POST', validIntake
    );

    assert.equal(result.status, 200);
    assert.equal(result.data.valid, true);
    assert.equal(result.data.status, 'Ready');
  });
});

test('backend rejects invalid ages', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});

    for (const age of [-5, 0, 150, 25.5, 'invalid', null]) {
      const result = await request(
        '/api/intake/symptoms', 'POST',
        { ...validIntake, age }
      );

      assert.equal(result.status, 400, `Invalid age: ${age}`);
    }
  });
});

test('backend rejects malformed ZIP codes', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});

    const result = await request(
      '/api/intake/symptoms', 'POST',
      { ...validIntake, zip: 'abc' }
    );

    assert.equal(result.status, 400);
  });
});

test('backend rejects empty symptom selection', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});

    const result = await request(
      '/api/intake/symptoms', 'POST',
      { ...validIntake, symptoms: [] }
    );

    assert.equal(result.status, 400);
  });
});

test('backend rejects more than three symptoms', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});

    const result = await request(
      '/api/intake/symptoms', 'POST',
      {
        ...validIntake,
        symptoms: [
          'Acne', 'Skin Rash',
          'Knee Pain', 'Frequent Headaches'
        ]
      }
    );

    assert.equal(result.status, 400);
  });
});

// Emergency safety
test('emergency symptoms interrupt intake progression', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});

    for (const symptoms of [
      ['Chest Pain'],
      ['Sudden Severe Headache'],
      ['Acne', 'Chest Pain']
    ]) {
      const result = await request(
        '/api/intake/symptoms', 'POST',
        { ...validIntake, symptoms }
      );

      assert.equal(result.status, 200);
      assert.equal(result.data.status, 'Urgent');
      assert.equal(result.data.valid, false);
    }
  });
});

test('direct matching endpoint preserves emergency priority', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});

    const result = await request('/api/match', 'POST', {
      symptoms: ['Acne', 'Chest Pain']
    });

    assert.equal(result.status, 200);
    assert.equal(result.data.status, 'Urgent');
    assert.equal(result.data.specialties?.length || 0, 0);
  });
});

test('routine matching returns the appropriate specialty', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});

    const result = await request('/api/match', 'POST', {
      symptoms: ['Acne', 'Skin Rash']
    });

    assert.equal(result.status, 200);
    assert.deepEqual(result.data.specialties, ['Dermatology']);
  });
});

// Deployment behavior without a database
test('Vercel without a database selects unavailable account storage', () => {
  const repository = createUserRepository({ VERCEL: '1' });

  assert.ok(repository instanceof UnavailableUserRepository);
});

test('unavailable account storage returns 503 while guest access works', async () => {
  await withApp(async ({ request }) => {
    const registration = await request(
      '/api/auth/register', 'POST', credentials
    );

    assert.equal(registration.status, 503);

    const guest = await request('/api/auth/guest', 'POST', {});

    assert.equal(guest.status, 200);
  }, {
    repository: new UnavailableUserRepository()
  });
});

// Production session security
test('production rejects missing or weak session secrets', () => {
  const { spawnSync } = require('node:child_process');

  for (const secret of [
    '',
    'weak-secret',
    'development-only-change-this-secret'
  ]) {
    const result = spawnSync(
      process.execPath,
      ['-e', "new (require('./src/Application'))()"],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          SESSION_SECRET: secret
        },
        encoding: 'utf8'
      }
    );

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Production requires a strong SESSION_SECRET/);
  }
});

// Corrupted account storage must not be silently overwritten
test('corrupted account storage returns 503 without losing data', async () => {
  await withApp(async ({ request, file }) => {
    const corrupted = '{"invalid JSON';

    fs.writeFileSync(file, corrupted);

    const result = await request(
      '/api/auth/register', 'POST', credentials
    );

    assert.equal(result.status, 503);
    assert.equal(fs.readFileSync(file, 'utf8'), corrupted);
  });
});

test('invalid account storage structure is rejected', async () => {
  await withApp(async ({ request, file }) => {
    fs.writeFileSync(file, '{"users":[]}');

    const result = await request(
      '/api/auth/register', 'POST', credentials
    );

    assert.equal(result.status, 503);
    assert.equal(fs.readFileSync(file, 'utf8'), '{"users":[]}');
  });
});

// Account file protection
test('account writes leave no temporary files behind', async () => {
  await withApp(async ({ request, file }) => {
    await registerAndLogin(request);

    const files = fs.readdirSync(path.dirname(file));

    assert.deepEqual(files, ['users.json']);
  });
});

test('account storage uses owner-only file permissions', async () => {
  await withApp(async ({ request, file }) => {
    await registerAndLogin(request);

    const permissions = fs.statSync(file).mode & 0o777;

    assert.equal(permissions, 0o600);
  });
});

// Account privacy
test('saving preferences does not persist patient location or symptoms', async () => {
  await withApp(async ({ request, file }) => {
    await registerAndLogin(request);

    const result = await request(
      '/api/auth/preferences', 'POST', {
        insurerId: 'healthpartners',
        planId: '',
        zip: '55401',
        city: 'Minneapolis',
        state: 'MN',
        age: 25,
        symptoms: ['Acne']
      }
    );

    assert.equal(result.status, 200);

    const users = JSON.parse(fs.readFileSync(file, 'utf8'));

    assert.deepEqual(users[0].preferences, {
      insurerId: 'healthpartners',
      planId: ''
    });
  });
});

test('saving preferences removes previously stored ZIP information', async () => {
  await withApp(async ({ request, file }) => {
    await registerAndLogin(request);

    const users = JSON.parse(fs.readFileSync(file, 'utf8'));
    users[0].preferences = { zip: '55401' };

    fs.writeFileSync(file, JSON.stringify(users));

    const result = await request(
      '/api/auth/preferences', 'POST', {
        insurerId: 'healthpartners',
        planId: ''
      }
    );

    assert.equal(result.status, 200);

    const updated = JSON.parse(fs.readFileSync(file, 'utf8'));

    assert.equal(updated[0].preferences.zip, undefined);
  });
});

// Session privacy regression tests
test('guest sessions receive a unique session identifier', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});
    const first = await request('/api/auth/me');

    await request('/api/auth/guest', 'POST', {});
    const second = await request('/api/auth/me');

    assert.ok(first.data.sessionId);
    assert.ok(second.data.sessionId);
    assert.notEqual(first.data.sessionId, second.data.sessionId);
  });
});

test('matching does not persist symptoms in the authentication session', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});

    const match = await request('/api/match', 'POST', {
      symptoms: ['Acne', 'Skin Rash']
    });

    assert.equal(match.status, 200);

    const session = await request('/api/auth/me');

    assert.deepEqual(session.data.intake, {});
  });
});

test('matching requires explicitly submitted symptoms', async () => {
  await withApp(async ({ request }) => {
    await request('/api/auth/guest', 'POST', {});

    await request('/api/match', 'POST', {
      symptoms: ['Acne']
    });

    const result = await request('/api/match', 'POST', {});

    assert.equal(result.status, 400);
  });
});

test('logout removes the active session identifier', async () => {
  await withApp(async ({ request }) => {
    await registerAndLogin(request);

    const before = await request('/api/auth/me');
    assert.ok(before.data.sessionId);

    await request('/api/auth/logout', 'POST', {});

    const after = await request('/api/auth/me');

    assert.equal(after.data.sessionId, null);
    assert.equal(after.data.accessType, 'None');
  });
});

test('fresh login creates a new session identifier', async () => {
  await withApp(async ({ request }) => {
    await registerAndLogin(request);

    const first = await request('/api/auth/me');

    await request('/api/auth/logout', 'POST', {});
    await request('/api/auth/login', 'POST', credentials);

    const second = await request('/api/auth/me');

    assert.ok(second.data.sessionId);
    assert.notEqual(first.data.sessionId, second.data.sessionId);
  });
});

test('API responses prohibit browser caching', async () => {
  const Application = require('../src/Application');
  const app = new Application({
    userRepository: new UnavailableUserRepository()
  });

  const server = app.app.listen(0, '127.0.0.1');

  try {
    if (!server.listening) {
      await new Promise(resolve => server.once('listening', resolve));
    }

    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/auth/me`
    );

    assert.equal(response.headers.get('cache-control'), 'no-store');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
