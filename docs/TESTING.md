# Testing and Quality Assurance

## Recorded Results

December 10, 2026:

| Category | Passed | Failed |
| --- | ---: | ---: |
| Backend regression | 93 | 0 |
| Playwright browser | 58 | 0 |
| PostgreSQL integration, earlier run | 15 | 0 |
| Live specialty searches, preceding run | 7 | 0 |

166 distinct regression tests passed across recorded runs.

The latest combined regression run passed 151 tests.
Fifteen PostgreSQL tests were skipped because the isolated
database configuration was not supplied.

## Test Commands

- npm test
- npm run test:e2e
- npm run test:postgres
- npm run test:live
- npm run audit:data
- npm audit
- npx playwright show-report

## Coverage

Backend tests cover authentication, account persistence,
input validation, emergency handling, specialty matching,
insurance filtering, clinic address matching, external URL
validation, distance filtering and HTTP security.

Browser tests cover authentication, intake, provider search,
pagination, sorting, preferences, profile details, external
links, mobile layouts and workflow recovery.

## Recorded Live Provider Results

Search center: Minneapolis, MN 55401.
Radius: 25 miles.

| Specialty | Results | Status |
| --- | ---: | --- |
| Dermatology | 243 | Pass |
| Orthopedics | 456 | Pass |
| Neurology | 403 | Pass |
| Gastroenterology | 238 | Pass |
| Otolaryngology | 158 | Pass |
| Ophthalmology | 290 | Pass |
| Primary Care | 3772 | Pass |

Counts can change and do not represent unique clinicians
across all specialties.

## Catalog Audit

- Nine clinic records.
- Five booking records marked verified.
- Nine website records marked verified.
- Two insurance source records.
- Twelve insurance entries marked verified.
- Seven selectable insurers.
- Zero structural errors.
- Zero structural warnings.

## Manual Acceptance

Selected deployed workflows were manually tested.
The complete manual acceptance checklist was not executed.

## Testing Boundaries

Automated tests do not establish clinical validity, insurance
eligibility, professional licensure or appointment availability.

Catalog audits validate structure, not external source accuracy.
External link tests do not submit appointment requests.
