const express = require('express');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const cookieSession = require('cookie-session');
const path = require('node:path');

const { createUserRepository } = require('./repositories/UserRepository');
const NppesProviderRepository = require('./repositories/NppesProviderRepository');

const AuthService = require('./services/AuthService');
const SymptomService = require('./services/SymptomService');
const MatchingService = require('./services/MatchingService');
const SpecialistService = require('./services/SpecialistService');
const BookingLinkService = require('./services/BookingLinkService');
const DistanceService = require('./DistanceService');

const AuthController = require('./controllers/AuthController');
const IntakeController = require('./controllers/IntakeController');
const MatchController = require('./controllers/MatchController');
const ProviderController = require('./controllers/ProviderController');

const insuranceCatalog = require('./data/insuranceCatalog.json');

class Application {
  constructor(options = {}) {
    this.app = express();
    this.configure(options);
  }

  configure(options = {}) {
    const app = this.app;

    const production =
      process.env.NODE_ENV === 'production' ||
      Boolean(process.env.VERCEL);

    app.disable('x-powered-by');

    app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: production ? [] : null
        }
      },
      strictTransportSecurity: production
        ? { maxAge: 31536000, includeSubDomains: true }
        : false,
      referrerPolicy: {
        policy: 'no-referrer'
      }
    }));

    app.use((req, res, next) => {
      res.setHeader(
        'Permissions-Policy',
        'camera=(), microphone=(), geolocation=()'
      );

      next();
    });

    app.use(express.json({ limit: '32kb' }));

    // Reject cross-origin browser requests to application APIs.
    app.use('/api', (req, res, next) => {
      if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        return next();
      }

      const fetchSite = req.get('Sec-Fetch-Site');

      if (fetchSite === 'cross-site') {
        return res.status(403).json({
          message: 'Cross-origin request rejected.'
        });
      }

      const origin = req.get('Origin');

      if (origin) {
        try {
          const expectedOrigin =
            `${req.protocol}://${req.get('host')}`;

          if (new URL(origin).origin !== expectedOrigin) {
            return res.status(403).json({
              message: 'Cross-origin request rejected.'
            });
          }
        } catch {
          return res.status(403).json({
            message: 'Invalid request origin.'
          });
        }
      }

      next();
    });

    // Prevent caching of sensitive application responses.
    app.use('/api', (req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    });

    // Sessions live in a signed cookie instead of server memory, so they keep
    // working across restarts and across Vercel's serverless instances.
    const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
    if (isProduction && (
      !process.env.SESSION_SECRET ||
      process.env.SESSION_SECRET.trim().length < 32 ||
      process.env.SESSION_SECRET === 'development-only-change-this-secret'
    )) {
      throw new Error(
        'Production requires a strong SESSION_SECRET of at least 32 characters.'
      );
    }
    app.set('trust proxy', production ? 1 : false);
    app.use(cookieSession({
      name: 'fms_session',
      keys: [process.env.SESSION_SECRET || 'development-only-change-this-secret'],
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      maxAge: 1000 * 60 * 60 * 4
    }));

    // Enforce session expiration on the server.
    app.use((req, res, next) => {
      const session = req.session;

      if (session?.userId || session?.accessType === 'Guest') {
        if (!Number.isFinite(session.expiresAt) ||
            session.expiresAt <= Date.now()) {
          req.session = null;
        } else if (session.intake) {
          delete session.intake;
        }
      }

      next();
    });

    const auth = new AuthController(new AuthService(options.userRepository || createUserRepository()));
    const symptoms = new SymptomService();
    const intake = new IntakeController(symptoms);
    const match = new MatchController(new MatchingService(symptoms));

    const specialistService = new SpecialistService(
      new NppesProviderRepository(),
      new BookingLinkService(),
      new DistanceService()
    );
    const providers = new ProviderController(specialistService, insuranceCatalog);

    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 20,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      skipSuccessfulRequests: true,
      message: {
        message: 'Too many authentication attempts. Try again later.'
      }
    });

    const registrationLimiter = rateLimit({
      windowMs: 60 * 60 * 1000,
      limit: 10,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: {
        message: 'Too many registration attempts. Try again later.'
      }
    });

    const providerLimiter = rateLimit({
      windowMs: 60 * 1000,
      limit: 30,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: {
        message: 'Too many provider requests. Please wait and try again.'
      }
    });

    app.post(
      '/api/auth/register',
      registrationLimiter,
      auth.register
    );
    app.post('/api/auth/login', authLimiter, auth.login);
    app.post('/api/auth/guest', auth.guest);
    app.get('/api/auth/me', auth.me);
    app.post('/api/auth/preferences', auth.save);
    app.post('/api/auth/logout', auth.logout);

    const requireAccess = (req, res, next) => {
      if (req.session?.userId || req.session?.accessType === 'Guest') {
        return next();
      }

      return res.status(401).json({
        message: 'Continue as a guest or log in to access this feature.'
      });
    };

    app.use([
      '/api/symptoms',
      '/api/intake',
      '/api/match',
      '/api/catalog',
      '/api/providers'
    ], requireAccess);

    app.get('/api/symptoms', intake.search);
    app.post('/api/intake/symptoms', intake.submit);
    app.post('/api/match', match.match);

    app.get('/api/catalog', providers.catalog);
    app.post('/api/providers/search', providerLimiter, providers.search);
    app.get('/api/providers/:id', providerLimiter, providers.details);

    app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

    const protectedPages = new Set([
      '/intake.html',
      '/match.html',
      '/specialists.html',
      '/details.html'
    ]);

    app.use((req, res, next) => {
      if (req.path === '/account.html') {
        res.setHeader('Cache-Control', 'no-store');

        if (!req.session?.userId) {
          return res.redirect('/login.html');
        }

        return next();
      }

      if (!protectedPages.has(req.path)) return next();
      if (req.session?.userId || req.session?.accessType === 'Guest') {
        return next();
      }

      return res.redirect('/index.html?authRequired=1');
    });

    app.use(express.static(path.join(__dirname, '../public')));
    app.get('/', (req, res) => {
      res.sendFile(path.join(__dirname, '../public/index.html'));
    });

    app.use((err, req, res, next) => {
      if (err.type === 'entity.too.large') {
        return res.status(413).json({
          message: 'Request body is too large.'
        });
      }

      if (err.type === 'entity.parse.failed') {
        return res.status(400).json({
          message: 'Invalid JSON request.'
        });
      }

      res.status(500).json({
        message: 'Unexpected server error'
      });
    });
  }
}

module.exports = Application;