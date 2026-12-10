const { test } = require('node:test');
const assert = require('node:assert/strict');
const Application = require('../src/Application');

async function withServer(callback) {
  const repository = {
    async findByEmail() { return null; },
    async findById() { return null; },
    async save(user) { return user; }
  };

  const app = new Application({
    userRepository: repository
  }).app;

  const server = app.listen(0, '127.0.0.1');

  try {
    if (!server.listening) {
      await new Promise(resolve =>
        server.once('listening', resolve)
      );
    }

    const base = `http://127.0.0.1:${server.address().port}`;

    await callback(base);

  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('security headers protect application pages', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/index.html`);

    assert.equal(response.status, 200);

    assert.match(
      response.headers.get('content-security-policy'),
      /default-src 'self'/
    );

    assert.equal(
      response.headers.get('x-content-type-options'),
      'nosniff'
    );

    assert.equal(
      response.headers.get('referrer-policy'),
      'no-referrer'
    );

    assert.equal(
      response.headers.get('x-powered-by'),
      null
    );
  });
});

test('application cannot be embedded in an external frame', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/index.html`);

    assert.match(
      response.headers.get('content-security-policy'),
      /frame-ancestors 'none'/
    );
  });
});

test('unnecessary browser permissions are disabled', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/index.html`);

    const policy = response.headers.get('permissions-policy');

    assert.match(policy, /camera=\(\)/);
    assert.match(policy, /microphone=\(\)/);
    assert.match(policy, /geolocation=\(\)/);
  });
});

test('cross-origin authentication requests are rejected', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/auth/guest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://untrusted.example'
      },
      body: '{}'
    });

    assert.equal(response.status, 403);
  });
});

test('same-origin authentication requests remain functional', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/auth/guest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base
      },
      body: '{}'
    });

    assert.equal(response.status, 200);
  });
});

test('cross-site browser requests are rejected', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/auth/guest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'cross-site'
      },
      body: '{}'
    });

    assert.equal(response.status, 403);
  });
});

test('oversized request bodies are rejected', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/auth/guest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        value: 'a'.repeat(40000)
      })
    });

    assert.equal(response.status, 413);
  });
});

test('malformed JSON receives a controlled error', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/auth/guest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: '{"invalid":'
    });

    assert.equal(response.status, 400);
  });
});

test('repeated failed login attempts are rate limited', async () => {
  await withServer(async base => {
    for (let i = 0; i < 20; i++) {
      const response = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          email: 'security-test@example.com',
          password: 'InvalidPassword123!'
        })
      });

      assert.equal(response.status, 401);
    }

    const blocked = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email: 'security-test@example.com',
        password: 'InvalidPassword123!'
      })
    });

    assert.equal(blocked.status, 429);
  });
});
