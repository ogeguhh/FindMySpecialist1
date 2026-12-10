# Known Limitations

## Clinical Validation

Symptom matching uses predefined rules that have not undergone
clinical validation.

Emergency handling is limited to supported catalog symptoms.

The application does not diagnose medical conditions.

## Provider Information

Public NPPES records may be incomplete or outdated.

Current licensure, board certification, clinic affiliation,
new-patient acceptance and appointment availability are not
independently established.

## Insurance

Insurance information comes from a limited curated catalog.

Missing published matches do not establish insurance rejection.
Users must confirm coverage directly.

Insurance dataset expansion is deferred.

## Booking

Booking links open external clinic websites.

FindMySpecialist does not create appointments, submit requests,
transfer intake answers or manage confirmations.

Clinic-level address matching does not prove individual affiliation.

Catalog records require independent source review and periodic updates.

## Distance

Distances are approximate straight-line measurements based
on geographic and ZIP coordinate data, not driving routes.

## Security and Privacy

- Signed cookies are not encrypted.
- Copied sessions cannot be individually revoked server-side.
- Comprehensive cross-tab isolation is not implemented.
- In-memory rate limiting is not distributed across instances.
- Password recovery and account deletion are not implemented.
- Exposed session signing secrets require rotation.
- Temporary browser storage has privacy limitations.

The application has not undergone a formal healthcare privacy
or regulatory compliance assessment.

## Testing

The complete manual acceptance checklist was not executed.

Formal clinical, security and accessibility assessments
remain outside the current project scope.
