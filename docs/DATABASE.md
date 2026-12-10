# Database Configuration

## Account Storage

Production uses Neon PostgreSQL.
Local development can use JSON account storage.

The PostgreSQL schema is defined in db/schema.sql
and initialized automatically when required.

## Users Table

| Column | Type | Purpose |
| --- | --- | --- |
| id | TEXT PRIMARY KEY | Account UUID |
| email | TEXT UNIQUE NOT NULL | Normalized email |
| password_hash | TEXT NOT NULL | Bcrypt password hash |
| preferences | JSONB | Insurance preferences |
| created_at | TIMESTAMPTZ | Creation timestamp |
| updated_at | TIMESTAMPTZ | Update timestamp |

Symptoms, age and search location are not intended to be
persisted as account preferences.

## Configuration

- DATABASE_URL: PostgreSQL connection string.
- POSTGRES_URL: alternative connection variable.
- DATABASE_CA_CERT: optional custom certificate authority.

Remote database connections use certificate verification.

Never commit actual credentials.

## Reference Data

JSON catalogs under src/data contain symptoms, specialty rules,
taxonomy mappings, ZIP coordinates, insurance information
and external clinic links.

Provider directory records are retrieved from NPPES.

## Database Testing

Use an isolated local PostgreSQL database.

- Database: fms_integration_test
- Role: fms_test_user
- Environment variable: TEST_DATABASE_URL

Run: npm run test:postgres

Never run integration tests against the production database.

## Limitations

Local JSON storage is not intended for concurrent production use.
Account deletion, password recovery and server-side session
revocation are not implemented.
