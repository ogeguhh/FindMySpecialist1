# API Reference

All application API endpoints use the /api prefix.

## Authentication

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | /api/auth/register | Register an account |
| POST | /api/auth/login | Authenticate an account |
| POST | /api/auth/guest | Establish guest access |
| GET | /api/auth/me | Retrieve session information |
| POST | /api/auth/preferences | Save insurance preferences |
| POST | /api/auth/logout | End the session |

Registration and login accept email and password fields.

Preferences accept insurerId and planId.

## Intake and Matching

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | /api/symptoms | Search supported symptoms |
| POST | /api/intake/symptoms | Validate healthcare intake |
| POST | /api/match | Generate specialty suggestions |

Symptom search supports the q query parameter.

Matching accepts an array of one to three supported symptoms.
Emergency rules override routine matching.

## Provider Discovery

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | /api/catalog | Retrieve reference catalogs |
| POST | /api/providers/search | Search providers |
| GET | /api/providers/:id | Retrieve provider details |

Provider search accepts:

- city
- state
- zip
- maxDistance
- specialties
- insurerId
- planId
- strictInsurance

Supported distances are 5, 10, 15, 25 and 50 miles.

Responses include results, totalResults, insuranceSummary
and an optional noResultsMessage.

Protected endpoints require guest or authenticated access.
Saving preferences requires an authenticated account.

## Health Check

GET /api/health returns a basic application health response.

It does not verify every external dependency.

## Error Handling

The application handles invalid requests, unauthorized access,
missing resources, rate limits, unavailable account storage
and external service failures.

No internal appointment creation endpoint exists.
