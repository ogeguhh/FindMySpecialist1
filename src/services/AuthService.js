const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const User = require('../models/User');

const ALLOWED_PREFERENCES = new Set(['insurerId', 'planId']);

class AuthService {
  constructor(repo) {
    this.repo = repo;
  }

  async register(email, password) {
    email = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Enter a valid email address.');
    if (typeof password !== 'string' || password.length < 8) {
      throw Error('Password must contain at least 8 characters.');
    }

    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw Error('Password must not exceed 72 UTF-8 bytes.');
    }

    if (email.length > 254) {
      throw Error('Email address is too long.');
    }
    if (await this.repo.findByEmail(email)) throw Error('This email is already registered.');

    const user = new User({
      id: crypto.randomUUID(),
      email,
      passwordHash: await bcrypt.hash(password, 10)
    });
    return this.repo.save(user);
  }

  async login(email, password) {
    const user = await this.repo.findByEmail(String(email || '').trim().toLowerCase());
    if (!user || !(await bcrypt.compare(String(password || ''), user.passwordHash))) {
      throw Error('Invalid email or password.');
    }
    return user;
  }

  async findUser(id) {
    return id ? this.repo.findById(id) : null;
  }

  async savePreferences(id, preferences) {
    const user = await this.repo.findById(id);
    if (!user) throw Error('User not found.');

    user.preferences = Object.fromEntries(
      Object.entries({ ...user.preferences, ...preferences })
        .filter(([key]) => ALLOWED_PREFERENCES.has(key))
    );
    await this.repo.save(user);
    return user.preferences;
  }
}

module.exports = AuthService;
