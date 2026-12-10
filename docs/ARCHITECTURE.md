# System Architecture

## Overview

FindMySpecialist is an educational healthcare discovery application
built using a modular controller-service-repository architecture.

## Technology Stack

- Frontend: HTML, CSS and vanilla JavaScript.
- Backend: Node.js 24 and Express.
- Database: PostgreSQL through Neon.
- Provider discovery: NPPES API.
- Geocoding: ArcGIS and ZIP coordinate data.
- Hosting: Vercel.
- Testing: Node.js Test Runner and Playwright.

## Component Relationships

Browser -> Express Application -> Controllers -> Services -> Repositories

External dependencies:
- NPPES provider directory.
- ArcGIS geocoding.
- Neon PostgreSQL.
- External clinic websites.

## Controllers

- AuthController: authentication and account preferences.
- IntakeController: symptom search and intake validation.
- MatchController: specialty recommendations.
- ProviderController: provider search and details.

## Services

- AuthService: account authentication.
- MatchingService: rule-based specialty matching.
- SymptomService: supported symptom selection.
- SpecialistService: provider discovery and filtering.
- DistanceService: approximate distance calculations.
- BookingLinkService: external URL validation.
- PracticeAddress: normalized clinic address matching.
- InsuranceCatalog: insurer and plan selection.

## Repositories

- NppesProviderRepository: live provider directory access.
- UserRepository: PostgreSQL or local JSON account storage.
- ProviderRepository: legacy demonstration records.

## Application Workflow

1. Establish a guest or authenticated session.
2. Enter location, insurance preferences and symptoms.
3. Validate intake and check supported emergency rules.
4. Generate rule-based specialty suggestions.
5. Retrieve nearby providers from NPPES.
6. Apply distance and insurance filters.
7. Display paginated provider results.
8. View provider details and external contact options.

## Security

The application implements bcrypt password hashing, signed HTTP-only
cookies, four-hour session expiration, security headers, rate limiting,
request validation and parameterized PostgreSQL queries.

Temporary intake information is stored in browser sessionStorage.

## Appointment Boundary

FindMySpecialist does not schedule appointments internally.
Booking links open external clinic websites without transferring
intake answers or automatically submitting appointment requests.
