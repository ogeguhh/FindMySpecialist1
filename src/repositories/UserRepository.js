// Where user accounts are stored.
//
//   DATABASE_URL (or POSTGRES_URL) set  -> PostgresUserRepository (deployments)
//   running on Vercel without a database -> UnavailableUserRepository
//                                           (accounts disabled, guest still works)
//   otherwise                            -> JsonUserRepository (local development)
//
// Every repository has the same async methods: findByEmail, findById, save.

const fs = require('fs');
const path = require('path');
const User = require('../models/User');

class AccountsUnavailableError extends Error {
  constructor() {
    super("Accounts aren't available on this deployment yet. Continue as a guest.");
    this.code = 'ACCOUNTS_UNAVAILABLE';
  }
}

// Local development: users are kept in storage/users.json.
class JsonUserRepository {
  constructor(file = path.join(__dirname, '../../storage/users.json')) {
    this.file = file;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
  }

  readAll() {
    if (!fs.existsSync(this.file)) return [];
    try {
      const users = JSON.parse(fs.readFileSync(this.file, 'utf8'));

      if (!Array.isArray(users)) {
        throw new Error('Invalid account storage format.');
      }

      return users;
    } catch {
      const error = new Error('Account storage could not be read.');
      error.code = 'ACCOUNT_STORAGE_ERROR';
      throw error;
    }
  }

  async findByEmail(email) {
    const found = this.readAll().find(u => u.email === String(email).toLowerCase());
    return found ? new User(found) : null;
  }

  async findById(id) {
    const found = this.readAll().find(u => u.id === id);
    return found ? new User(found) : null;
  }

  async save(user) {
    const users = this.readAll();
    const index = users.findIndex(u => u.id === user.id);
    const record = {
      id: user.id,
      email: user.email,
      passwordHash: user.passwordHash,
      preferences: user.preferences ?? {}
    };

    if (index < 0) {
      if (users.some(u => u.email === record.email)) {
        throw new Error('This email is already registered.');
      }
      users.push(record);
    } else {
      users[index] = record;
    }

    const temporaryFile = `${this.file}.${require('node:crypto').randomUUID()}.tmp`;

    try {
      fs.writeFileSync(
        temporaryFile,
        JSON.stringify(users, null, 2),
        { mode: 0o600, flag: 'wx' }
      );

      fs.renameSync(temporaryFile, this.file);
    } finally {
      if (fs.existsSync(temporaryFile)) {
        fs.unlinkSync(temporaryFile);
      }
    }
    return new User(record);
  }
}

// Deployments: users are kept in a Postgres "users" table (see db/schema.sql).
class PostgresUserRepository {
  constructor({ pool, connectionString } = {}) {
    if (pool) {
      this.pool = pool;
    } else {
      const { Pool } = require('pg');
      const parsed = new URL(connectionString);

      const local = [
        'localhost',
        '127.0.0.1',
        '[::1]'
      ].includes(parsed.hostname);

      // Keep TLS configuration explicit instead of allowing
      // connection-string options to override verification.
      for (const key of [
        'ssl',
        'sslmode',
        'sslcert',
        'sslkey',
        'sslrootcert'
      ]) {
        parsed.searchParams.delete(key);
      }

      const ssl = local
        ? false
        : {
            rejectUnauthorized: true,
            ...(process.env.DATABASE_CA_CERT
              ? { ca: process.env.DATABASE_CA_CERT }
              : {})
          };

      this.pool = new Pool({
        connectionString: parsed.toString(),
        ssl,
        max: 3,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 30000,
        statement_timeout: 15000,
        allowExitOnIdle: true
      });
    }
    this.ready = null;
  }

  // Creates the table on first use, so a fresh database needs no manual step.
  ensureSchema() {
    if (!this.ready) {
      const schema = fs.readFileSync(path.join(__dirname, '../../db/schema.sql'), 'utf8');
      this.ready = this.pool.query(schema).catch(error => {
        this.ready = null;
        throw error;
      });
    }
    return this.ready;
  }

  toUser(row) {
    return row
      ? new User({
          id: row.id,
          email: row.email,
          passwordHash: row.password_hash,
          preferences: row.preferences ?? {}
        })
      : null;
  }

  async findByEmail(email) {
    await this.ensureSchema();
    const { rows } = await this.pool.query(
      'SELECT id, email, password_hash, preferences FROM users WHERE email = $1',
      [String(email).toLowerCase()]
    );
    return this.toUser(rows[0]);
  }

  async findById(id) {
    await this.ensureSchema();
    const { rows } = await this.pool.query(
      'SELECT id, email, password_hash, preferences FROM users WHERE id = $1',
      [id]
    );
    return this.toUser(rows[0]);
  }

  async save(user) {
    await this.ensureSchema();
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO users (id, email, password_hash, preferences)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE
           SET email = EXCLUDED.email,
               password_hash = EXCLUDED.password_hash,
               preferences = EXCLUDED.preferences,
               updated_at = now()
         RETURNING id, email, password_hash, preferences`,
        [user.id, user.email, user.passwordHash, JSON.stringify(user.preferences ?? {})]
      );
      return this.toUser(rows[0]);
    } catch (error) {
      // Unique email: two sign-ups with the same address at the same time.
      if (error.code === '23505') throw new Error('This email is already registered.');
      throw error;
    }
  }
}

// Vercel with no database: refuse instead of writing to a temporary file that
// would silently lose accounts.
class UnavailableUserRepository {
  async findByEmail() { throw new AccountsUnavailableError(); }
  async findById() { return null; }
  async save() { throw new AccountsUnavailableError(); }
}

function createUserRepository(env = process.env) {
  const connectionString = env.DATABASE_URL || env.POSTGRES_URL;
  if (connectionString) return new PostgresUserRepository({ connectionString });
  if (env.VERCEL) return new UnavailableUserRepository();
  return new JsonUserRepository(env.USERS_FILE || undefined);
}

module.exports = {
  createUserRepository,
  JsonUserRepository,
  PostgresUserRepository,
  UnavailableUserRepository,
  AccountsUnavailableError
};
