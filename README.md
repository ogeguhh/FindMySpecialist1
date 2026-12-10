
# FindMySpecialist

**A clearer path to specialist care**

FindMySpecialist is an ICS 499 capstone project developed by **Team Code Club** (Amen W, Brian O, and Ismail O). The web application helps visitors select symptoms, identify relevant medical specialties using predefined rules, and discover nearby healthcare providers. It provides provider contact details and links to external provider pages when those links have been verified.

> **Educational prototype:** FindMySpecialist does not diagnose medical conditions, access real patient records, confirm insurance benefits or appointment availability, or schedule appointments internally. For urgent or emergency symptoms, seek appropriate medical care rather than relying on this tool.

## Project Overview

The original concept involved scheduling appointments within FindMySpecialist. The project scope was revised to **specialist discovery and external booking/profile links** because direct integration with healthcare scheduling systems would require additional partnerships, infrastructure, and security work.

The application supports registered users and temporary guest access. A visitor can enter healthcare needs and a location, receive rule-based specialty suggestions, search provider directory information, and follow an available verified external link.

## Main Features

- **Login or Guest Access:** Register, sign in, or continue without creating an account.
- **Healthcare Intake:** Enter city, state, ZIP code, supported symptoms, optional insurer/plan, and search radius.
- **Symptom Selection:** Select one to three symptoms from the supported catalog.
- **Specialty Matching:** Use predefined rules to suggest specialties, without claiming to provide a diagnosis.
- **Provider Discovery:** Query the public NPPES NPI Registry for provider directory records.
- **Distance Filtering:** Use location/geocoding data and approximate straight-line mileage.
- **Insurance Filtering:** Apply locally curated insurance and plan matching information.
- **Provider Details:** Show available provider names, specialties, addresses, and contact information.
- **External Links:** Distinguish verified booking/profile links from unavailable or unverified links.
- **Saved Preferences:** Support preferences for signed-in users; guest information is intended to remain temporary.

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js, Express |
| Provider Directory | NPPES NPI Registry API |
| Geocoding | ArcGIS geocoding and ZIP coordinate data |
| Matching | Rule-based specialty mapping |
| Reference Data | JSON catalogs for symptoms, specialties, ZIP coordinates, insurance, and booking links |
| Authentication | Signed cookie sessions; bcrypt-hashed passwords stored in PostgreSQL (JSON file locally) |
| Hosting | Vercel |
| Production Database | Neon PostgreSQL |
| Automated Testing | Node.js Test Runner, Playwright |

## Data Sources and Limitations

### NPPES Provider Registry

FindMySpecialist retrieves provider directory information from the public NPPES API.

NPPES can provide:

- Provider names
- Medical specialties
- Practice addresses
- Available phone numbers
- Provider directory information

However, NPPES does not guarantee that a provider is currently licensed, accepts a specific insurance plan, is accepting new patients, or has appointments available.

### Insurance Information

Insurance records are curated separately.

If a provider is absent from the matching insurance data, that means coverage has **not been verified**, not necessarily that the provider rejects the insurance.

Users should confirm insurance acceptance directly with the healthcare provider and insurance company.

### Distance Calculation

FindMySpecialist uses location and ZIP coordinate information to calculate approximate distances between the user's location and healthcare providers.

Distances represent **straight-line miles**, not driving distances.

### Booking Links

Booking and provider-profile links are maintained separately from NPPES.

Verified external links may direct users to a provider's website. Opening an external link does not mean an appointment has been scheduled or confirmed.

## How FindMySpecialist Works

1. Open FindMySpecialist and choose **Log In** or **Continue as Guest**.
2. Enter location, symptoms, and optional insurance information.
3. Review the suggested medical specialty or specialties.
4. Search for providers using the selected location and radius.
5. Review provider details and the verification status of external links.
6. Visit the provider's website or contact the clinic to confirm insurance and appointment options.

## Project Architecture

FindMySpecialist follows a modular architecture using controllers, services, and repositories.

### Controllers

Controllers receive HTTP requests, validate inputs, and return responses.

Examples include:

- `AuthController.js`
- `IntakeController.js`
- `MatchController.js`
- `ProviderController.js`

### Services

Services contain the application's business logic.

- **SpecialistService.js:** Coordinates provider searches and filtering.
- **MatchingService.js:** Applies predefined symptom-to-specialty rules.
- **DistanceService.js:** Supports geocoding and distance calculations.
- **BookingLinkService.js:** Handles external booking/profile link selection and validation.
- **AuthService.js:** Handles registration, authentication, and user preferences.

### Repositories

Repositories manage access to provider and user information.

- **NppesProviderRepository.js:** Retrieves provider information from NPPES.
- **ProviderRepository.js:** Provides access to locally configured demonstration provider records.
- **UserRepository.js:** Manages registered account information.

### JSON Reference Files

The application uses JSON files for reference information, including:

- `zipCoordinates.json`
- `clinicInsurance.json`
- `clinicBookingLinks.json`
- `specialtyRules.json`
- `insuranceCatalog.json`

These files support specialty matching, location searches, insurance filtering, and external link management.

## Adding Booking and Provider Links

NPPES does not include websites, so booking and provider-page links are kept in `src/data/clinicBookingLinks.json`, keyed by practice address. Links require an exact normalized practice address and a compatible specialty when a specialty restriction is configured.

```json
"1215 TOWN CENTRE DR|STE 200|EAGAN|MN|55123": {
  "clinic": "Dermatology Consultants — Eagan",
  "bookingUrl": "https://dermatologyconsultants.com/request-an-appointment/",
  "bookingVerified": true,
  "providerUrl": "https://dermatologyconsultants.com/our-locations/eagan-office/",
  "providerVerified": true,
  "dateChecked": "2026-12-09"
}
```

- **Key:** `street|suite|city|state|zip`. Write it the way NPPES shows the address; `SUITE`/`STE`/`#`, `STREET`/`ST`, `NORTH`/`N`, a suite inside the street line, and floor numbers are all normalized (see `src/services/PracticeAddress.js`).
- **Address matching:** exact normalized addresses are required. Missing or different suites do not inherit another clinic's links.
- **Verification:** a button appears only when its `...Verified` flag is `true` and the URL is `https://`. Before setting a flag to `true`, open the page and confirm it is the right clinic and address and, for `bookingUrl`, that it actually leads to booking.
- Run `npm run audit:data` and `npm test` after editing. Structural validation does not establish external source accuracy.

## Installation and Local Setup

### Requirements

- Node.js 24.x
- npm
- Internet connection for NPPES and ArcGIS requests

### 1. Clone the Repository

```bash
git clone https://github.com/ogeguhh/FindMySpecialist1.git
```

### 2. Navigate to the Project

```bash
cd FindMySpecialist1
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Start the Application

```bash
npm start
```

Open the localhost URL displayed in your terminal, commonly:

`http://localhost:3000`

### 5. Development Mode

```bash
npm run dev
```

### 6. Run Tests

```bash
npm test
```

**Configuration:** Environment variables and persistent storage requirements depend on the branch being deployed. Do not commit session secrets, database credentials, `.env` files, or real user information.

## Deployment to Vercel

FindMySpecialist is deployed on Vercel with Neon PostgreSQL account storage.

Live demonstration: https://find-my-specialist1-j7hx.vercel.app/

### How sessions and accounts work

| Piece | Where it is stored | Why |
| --- | --- | --- |
| Session (account identifier, guest flag, session identifier, expiration) | A signed cookie in the browser (`cookie-session`, cookie `fms_session`) | Works across restarts and serverless instances with a stable signing secret. Sessions expire after four hours. |
| Registered accounts and saved preferences | **PostgreSQL** `users` table when `DATABASE_URL` is set; `storage/users.json` locally | Vercel's filesystem is temporary, so deployed accounts need a database. |

If the app runs on Vercel **without** `DATABASE_URL`, Register and Log In return "Accounts aren't available on this deployment yet" instead of silently losing accounts. Guest access still works.

### Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `SESSION_SECRET` | Yes (production) | Long random string used to sign session cookies. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Changing it logs everyone out. |
| `DATABASE_URL` | For accounts | PostgreSQL connection string. `POSTGRES_URL` is also accepted. Added automatically when you connect Neon in Vercel. |

### Setting up Neon Postgres on Vercel

1. In the Vercel dashboard, open the project → **Storage** → **Create Database** → choose **Neon** (Postgres) → create it and **connect it to this project**. Keep production and testing databases separate.
2. Check **Settings → Environment Variables**: `DATABASE_URL` (or `POSTGRES_URL`) should now be listed.
3. Add `SESSION_SECRET` there as well.
4. **Redeploy** (Deployments → ⋯ → Redeploy) so the new variables are picked up.
5. Open the site, register an account, log out, and log back in. The `users` table is created automatically on first use; the schema is in `db/schema.sql` if you want to create it yourself.

Any PostgreSQL host works (Neon, Supabase, Render Postgres, …); just set `DATABASE_URL`.

### Running the account tests against Postgres

```bash
npm run test:postgres
```

Without `TEST_DATABASE_URL`, the Postgres tests are skipped and the JSON-file tests still run.

### Before presenting

1. Verify that frontend pages and backend API routes work on the deployed URL.
2. Test NPPES and ArcGIS requests from the deployed environment.
3. Verify register, login, logout, guest access, provider searches, and booking links.

## Project Scope

### Included

- User login and guest access
- Healthcare intake and validation
- Symptom selection
- Rule-based specialty matching
- Provider search
- Location and distance filtering
- Insurance matching using available records
- Provider details
- External booking/profile redirects
- Clear handling of missing or unverified information

### Not Included

- Medical diagnosis or treatment recommendations
- Access to production patient records
- Direct appointment scheduling
- Appointment confirmation
- Guaranteed insurance eligibility
- Live appointment availability

## Future Improvements

Potential future enhancements include:

- Expanding verified insurance information
- Increasing verified booking-link coverage
- Improving external API error handling
- Expanding automated testing
- Improving accessibility
- Completing production-ready persistent account and session storage
- Verifying provider information against authoritative licensing and clinic sources

## Team Members

**Team Name:** Code Club

**Members:**
- Amen W
- Brian O
- Ismail O

**Course:** ICS 499 — Software Engineering Capstone

## GitHub Repository

https://github.com/ogeguhh/FindMySpecialist1

## Disclaimer

FindMySpecialist is an educational capstone prototype.

Provider information may be incomplete or outdated. Users should independently verify provider credentials, insurance acceptance, clinic contact information, and appointment availability directly with the healthcare organization.

FindMySpecialist does not provide medical diagnoses or guarantee appointments.



### Session privacy

Temporary intake answers and specialty selections are held in browser
sessionStorage rather than authentication cookies. Browser data is
associated with the active session identifier and cleared during
session transitions. API responses use Cache-Control: no-store.

Signed cookies are not encrypted. Server-side revocation of copied
cookies and comprehensive cross-tab isolation remain limitations.
This educational application is not certified for clinical use.


## Current Application Features

- Automatic provider search after specialty matching.
- Paginated results with 12 providers per page.
- Recommended, nearest, alphabetical and booking-link sorting.
- Flexible and strict published-insurance filtering.
- Account dashboard and saved insurance preferences.
- Responsive desktop and mobile layouts.
- External Booking Link, Clinic Website, Provider Profile and Call Office actions.
- Emergency symptom handling and workflow recovery.
- Authenticated searches that preserve the user's session.

## Technical Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [API Reference](docs/API.md)
- [Database Configuration](docs/DATABASE.md)
- [Testing and Quality Assurance](docs/TESTING.md)
- [Deployment and Rollback](docs/DEPLOYMENT.md)
- [Known Limitations](docs/KNOWN_LIMITATIONS.md)

## Testing Summary

Latest regression run: December 10, 2026.

| Test category | Result |
| --- | --- |
| Backend regression tests | 93 passed |
| Playwright browser tests | 58 passed |
| PostgreSQL integration tests | 15 passed in an earlier isolated database run |
| Live specialty searches | 7 of 7 passed in the preceding live run |
| Catalog audit | 0 errors, 0 warnings |

PostgreSQL tests require an isolated local test database and
TEST_DATABASE_URL. They are skipped when that configuration is absent.

The automated tests do not establish clinical validity, complete
manual acceptance, or external appointment availability.
