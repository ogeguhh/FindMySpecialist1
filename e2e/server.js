const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const directory = fs.mkdtempSync(
  path.join(os.tmpdir(), 'fms-e2e-')
);

delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
delete process.env.VERCEL;

process.env.NODE_ENV = 'test';
process.env.USERS_FILE = path.join(directory, 'users.json');
process.env.SESSION_SECRET = randomBytes(48).toString('hex');

const Application = require('../src/Application');

const app = new Application().app;

const server = app.listen(3100, '127.0.0.1', () => {
  console.log('Isolated browser test server running on port 3100');
});

function shutdown() {
  server.close(() => {
    fs.rmSync(directory, {
      recursive: true,
      force: true
    });

    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
