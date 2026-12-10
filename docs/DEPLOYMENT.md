# Deployment and Rollback

## Production Environment

- Hosting: Vercel.
- Database: Neon PostgreSQL.
- Runtime: Node.js 24.x.
- Production branch: main.

Demonstration URL:
https://find-my-specialist1-j7hx.vercel.app/

## Local Setup

1. Clone the GitHub repository.
2. Enter the project directory.
3. Run npm ci.
4. Run npm start.
5. Open http://localhost:3000.

Use npm run dev for development watch mode.

## Environment Variables

- SESSION_SECRET: random production session signing secret.
- DATABASE_URL: PostgreSQL connection string.
- POSTGRES_URL: alternative database connection variable.
- DATABASE_CA_CERT: optional certificate authority.

Configure secrets through Vercel environment settings.

Never share or commit actual credentials.

## Deployment Procedure

1. Complete regression tests.
2. Run the catalog audit.
3. Run live provider smoke tests.
4. Review external clinic sources.
5. Review dependency vulnerabilities.
6. Commit and merge approved changes into main.
7. Push main to GitHub.
8. Verify the Vercel deployment.

## Deployment Verification

- Confirm homepage loads.
- Confirm /api/health responds.
- Test guest access.
- Test a routine provider search.
- Test account login using a designated test account.
- Review deployment logs.

## Rollback

Original main backup branch:
backup-main-before-bryan

Original main backup tag:
main-before-bryan-upgrade

Use Vercel deployment history or reviewed Git revert commits
to restore a previous application version.

Do not rewrite shared Git history.

Application rollback does not automatically restore database contents.

## Security

Rotate any exposed session signing secret before allowing real users.
Changing the secret invalidates existing sessions.

This application remains an educational prototype.
