const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcryptjs');

const {
  PostgresUserRepository,
  createUserRepository
} = require('../src/repositories/UserRepository');

const AuthService = require('../src/services/AuthService');

const connectionString = process.env.TEST_DATABASE_URL;
const password = 'IntegrationTestPassword123!';

function postgresTest(name, callback) {
  test(name, {
    skip: !connectionString
  }, async () => {
    const parsed = new URL(connectionString);

    assert.ok(
      ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname),
      'Integration tests require a local database.'
    );

    assert.equal(
      parsed.pathname,
      '/fms_integration_test',
      'Refusing to test against a non-test database.'
    );

    assert.equal(
      parsed.username,
      'fms_test_user',
      'Use the dedicated test database account.'
    );

    const repo = new PostgresUserRepository({
      connectionString
    });

    const auth = new AuthService(repo);
    const email = `fms-test-${randomUUID()}@example.com`;

    try {
      await callback({ repo, auth, email });
    } finally {
      try {
        await repo.pool.query(
          'DELETE FROM users WHERE email = $1',
          [email]
        );
      } finally {
        await repo.pool.end();
      }
    }
  });
}

postgresTest('PostgreSQL connects to the isolated test database',
  async ({ repo }) => {
    const { rows } = await repo.pool.query(
      'SELECT current_database(), current_user'
    );

    assert.equal(
      rows[0].current_database,
      'fms_integration_test'
    );

    assert.equal(
      rows[0].current_user,
      'fms_test_user'
    );
  }
);

postgresTest('PostgreSQL schema initialization is repeatable',
  async ({ repo }) => {
    await repo.ensureSchema();
    await repo.ensureSchema();

    const { rows } = await repo.pool.query(
      "SELECT to_regclass('public.users') AS table_name"
    );

    assert.equal(rows[0].table_name, 'users');
  }
);

postgresTest('repository factory selects PostgreSQL',
  async () => {
    const repo = createUserRepository({
      DATABASE_URL: connectionString
    });

    try {
      assert.ok(repo instanceof PostgresUserRepository);
      await repo.ensureSchema();
    } finally {
      await repo.pool.end();
    }
  }
);

postgresTest('PostgreSQL registration persists an account',
  async ({ repo, auth, email }) => {
    const user = await auth.register(email, password);
    const stored = await repo.findById(user.id);

    assert.equal(stored.id, user.id);
    assert.equal(stored.email, email);
    assert.deepEqual(stored.preferences, {});
  }
);

postgresTest('PostgreSQL stores a bcrypt hash instead of plaintext',
  async ({ repo, auth, email }) => {
    const user = await auth.register(email, password);

    const { rows } = await repo.pool.query(
      'SELECT password_hash FROM users WHERE id = $1',
      [user.id]
    );

    const hash = rows[0].password_hash;

    assert.notEqual(hash, password);
    assert.equal(await bcrypt.compare(password, hash), true);
  }
);

postgresTest('PostgreSQL supports successful account login',
  async ({ auth, email }) => {
    const registered = await auth.register(email, password);
    const loggedIn = await auth.login(email, password);

    assert.equal(loggedIn.id, registered.id);
  }
);

postgresTest('PostgreSQL rejects incorrect passwords',
  async ({ auth, email }) => {
    await auth.register(email, password);

    await assert.rejects(
      auth.login(email, 'IncorrectPassword123!'),
      /Invalid email or password/
    );
  }
);

postgresTest('PostgreSQL rejects duplicate emails regardless of case',
  async ({ auth, email }) => {
    await auth.register(email, password);

    await assert.rejects(
      auth.register(email.toUpperCase(), password),
      /already registered/
    );
  }
);

postgresTest('PostgreSQL prevents concurrent duplicate registrations',
  async ({ repo, auth, email }) => {
    const results = await Promise.allSettled([
      auth.register(email, password),
      auth.register(email.toUpperCase(), password),
      auth.register(email, password)
    ]);

    assert.equal(
      results.filter(result => result.status === 'fulfilled').length,
      1
    );

    assert.equal(
      results.filter(result => result.status === 'rejected').length,
      2
    );

    const { rows } = await repo.pool.query(
      'SELECT COUNT(*)::int AS count FROM users WHERE email = $1',
      [email]
    );

    assert.equal(rows[0].count, 1);
  }
);

postgresTest('PostgreSQL persists insurance preferences',
  async ({ repo, auth, email }) => {
    const user = await auth.register(email, password);

    await auth.savePreferences(user.id, {
      insurerId: 'healthpartners',
      planId: ''
    });

    const stored = await repo.findById(user.id);

    assert.deepEqual(stored.preferences, {
      insurerId: 'healthpartners',
      planId: ''
    });
  }
);

postgresTest('PostgreSQL preferences exclude location and symptoms',
  async ({ repo, auth, email }) => {
    const user = await auth.register(email, password);

    await auth.savePreferences(user.id, {
      insurerId: 'healthpartners',
      planId: '',
      zip: '55401',
      city: 'Minneapolis',
      age: 23,
      symptoms: ['Acne']
    });

    const stored = await repo.findById(user.id);

    assert.deepEqual(stored.preferences, {
      insurerId: 'healthpartners',
      planId: ''
    });
  }
);

postgresTest('PostgreSQL accounts survive a new repository connection',
  async ({ auth, email }) => {
    const user = await auth.register(email, password);

    await auth.savePreferences(user.id, {
      insurerId: 'healthpartners',
      planId: ''
    });

    const freshRepo = new PostgresUserRepository({
      connectionString
    });

    try {
      const freshAuth = new AuthService(freshRepo);
      const restored = await freshAuth.login(email, password);

      assert.equal(restored.id, user.id);
      assert.equal(
        restored.preferences.insurerId,
        'healthpartners'
      );
    } finally {
      await freshRepo.pool.end();
    }
  }
);

postgresTest('PostgreSQL lookup treats SQL injection strings as data',
  async ({ repo, auth, email }) => {
    await auth.register(email, password);

    const result = await repo.findByEmail(
      "' OR '1'='1"
    );

    assert.equal(result, null);

    const original = await repo.findByEmail(email);
    assert.ok(original);
  }
);

postgresTest('PostgreSQL rejects passwords exceeding bcrypt byte limit',
  async ({ auth, email }) => {
    await assert.rejects(
      auth.register(email, 'a'.repeat(73)),
      /72 UTF-8 bytes/
    );

    await assert.rejects(
      auth.register(email, 'é'.repeat(37)),
      /72 UTF-8 bytes/
    );
  }
);

postgresTest('PostgreSQL rejects excessively long email addresses',
  async ({ auth }) => {
    await assert.rejects(
      auth.register(
        'a'.repeat(250) + '@example.com',
        password
      ),
      /Email address is too long/
    );
  }
);
