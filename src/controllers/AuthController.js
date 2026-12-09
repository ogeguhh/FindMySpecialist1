const { randomUUID } = require('node:crypto');
const SESSION_DURATION = 4 * 60 * 60 * 1000;

const { validateSelection } = require('../services/InsuranceCatalog');

// Sessions are cookie sessions (cookie-session): req.session is stored, signed,
// in the browser cookie. Assigning a new object starts a fresh session and
// assigning null logs out.

function accountsUnavailable(res, error) {
  if (error?.code !== 'ACCOUNTS_UNAVAILABLE') return false;
  res.status(503).json({ message: error.message, accountsAvailable: false });
  return true;
}

class AuthController {
  constructor(service) {
    this.service = service;
  }

  register = async (req, res) => {
    try {
      await this.service.register(req.body?.email, req.body?.password);
      res.status(201).json({ message: 'Account created successfully. Please log in.' });
    } catch (error) {
      if (accountsUnavailable(res, error)) return;
      if (isStorageError(error)) return storageError(res);
      res.status(400).json({ message: error.message });
    }
  };

  login = async (req, res) => {
    try {
      const user = await this.service.login(req.body?.email, req.body?.password);
      req.session = {
        userId: user.id,
        sessionId: randomUUID(),
        expiresAt: Date.now() + SESSION_DURATION
      };
      res.json({
        message: 'Logged in',
        accessType: 'Login',
        email: user.email,
        preferences: user.preferences
      });
    } catch (error) {
      if (accountsUnavailable(res, error)) return;
      if (isStorageError(error)) return storageError(res);
      res.status(401).json({ message: error.message });
    }
  };

  guest = (req, res) => {
    req.session = {
      accessType: 'Guest',
      sessionId: randomUUID(),
      expiresAt: Date.now() + SESSION_DURATION
    };
    res.json({ message: 'Guest session started', accessType: 'Guest' });
  };

  me = async (req, res) => {
    const session = req.session || {};
    let user = null;

    if (session.userId) {
      try {
        user = await this.service.findUser(session.userId);
      } catch {
        return storageError(res);
      }
      // The account no longer exists: drop the stale login.
      if (!user) req.session = null;
    }

    res.json({
      accessType: user ? 'Login' : (session.accessType === 'Guest' ? 'Guest' : 'None'),
      email: user?.email || null,
      preferences: user?.preferences || {},
      sessionId: user || session.accessType === 'Guest'
        ? session.sessionId : null,
      intake: {}
    });
  };

  save = async (req, res) => {
    if (!req.session?.userId) {
      return res.status(401).json({ message: 'Log in to save preferences.' });
    }

    const { insurerId = '', planId = '' } = req.body || {};
    const selection = validateSelection(String(insurerId).trim(), String(planId).trim());
    if (!selection.valid) return res.status(400).json({ message: selection.message });

    try {
      const preferences = await this.service.savePreferences(req.session.userId, {
        insurerId: String(insurerId).trim(),
        planId: String(planId).trim()
      });
      res.json({ preferences });
    } catch (error) {
      if (accountsUnavailable(res, error)) return;
      if (error.message === 'User not found.') {
        return res.status(401).json({ message: 'Log in to save preferences.' });
      }
      storageError(res);
    }
  };

  logout = (req, res) => {
    req.session = null;
    res.json({ message: 'Session ended' });
  };
}

// Database connection or query failures (anything that isn't a validation message).
function isStorageError(error) {
  return Boolean(error?.code) || /ECONN|ETIMEDOUT|ENOTFOUND|connect/i.test(error?.message ?? '');
}

function storageError(res) {
  res.status(503).json({ message: 'Account service is temporarily unavailable. Please try again.' });
}

module.exports = AuthController;
