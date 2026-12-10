const test = require('node:test');
const assert = require('node:assert/strict');

const SpecialistService = require('../src/services/SpecialistService');
const BookingLinkService = require('../src/services/BookingLinkService');
const { findInsurer } = require('../src/services/InsuranceCatalog');

const service = new SpecialistService(
  {},
  new BookingLinkService(),
  {}
);

const published = {
  insurerId: 'healthpartners',
  insurer: 'HealthPartners',
  networkStatus: 'in',
  verified: true,
  sourceUrl: 'https://example.com/insurance'
};

test('Medicaid is selectable in the insurance catalog', () => {
  assert.ok(findInsurer('medicaid'));
});

test('unverified insurance cannot qualify as a published match', () => {
  const status = service.insuranceStatus(
    [{ ...published, verified: false }],
    'healthpartners',
    ''
  );

  assert.equal(status, 'Insurance information unavailable');
});

test('insurance without a valid source cannot qualify', () => {
  const status = service.insuranceStatus(
    [{ ...published, sourceUrl: 'http://example.com' }],
    'healthpartners',
    ''
  );

  assert.equal(status, 'Insurance information unavailable');
});

test('flexible insurance search includes unknown coverage', () => {
  const providers = [
    { id: '1', insuranceListings: [published] },
    { id: '2', insuranceListings: [] }
  ];

  const results = service.filterInsurance(
    providers, 'healthpartners', '', false
  );

  assert.equal(results.length, 2);
});

test('strict insurance search excludes unknown coverage', () => {
  const providers = [
    { id: '1', insuranceListings: [published] },
    { id: '2', insuranceListings: [] }
  ];

  const results = service.filterInsurance(
    providers, 'healthpartners', '', true
  );

  assert.deepEqual(results.map(p => p.id), ['1']);
});

test('flexible search excludes published out-of-network providers', () => {
  const providers = [
    {
      id: '1',
      insuranceListings: [
        { ...published, networkStatus: 'out' }
      ]
    },
    { id: '2', insuranceListings: [] }
  ];

  const results = service.filterInsurance(
    providers, 'healthpartners', '', false
  );

  assert.deepEqual(results.map(p => p.id), ['2']);
});

test('published insurance matches rank above unknown coverage', () => {
  assert.ok(
    service.insuranceRank({
      insuranceStatus: 'Insurer listed · Exact plan not verified'
    }) <
    service.insuranceRank({
      insuranceStatus: 'Insurance information unavailable'
    })
  );
});

test('clinic booking cannot match a different explicit suite', () => {
  const clinic = service.findClinicLinks({
    street: '1215 TOWN CENTRE DR',
    suite: 'STE 999',
    city: 'EAGAN',
    state: 'MN',
    zip: '55123'
  });

  assert.equal(clinic, null);
});

test('clinic booking matches the correct normalized suite', () => {
  const clinic = service.findClinicLinks({
    specialty: 'Dermatology',
    street: '1215 Town Centre Drive',
    suite: 'Suite 200',
    city: 'Eagan',
    state: 'MN',
    zip: '55123'
  });

  assert.ok(clinic);
  assert.equal(clinic.bookingVerified, true);
});


test('clinic booking rejects an unrelated specialty at the same address', () => {
  const clinic = service.findClinicLinks({
    specialty: 'Neurology',
    street: '1215 Town Centre Drive',
    suite: 'Suite 200',
    city: 'Eagan',
    state: 'MN',
    zip: '55123'
  });

  assert.equal(clinic, null);
});

test('clinic booking does not infer affiliation when suite is missing', () => {
  const clinic = service.findClinicLinks({
    specialty: 'Dermatology',
    street: '1215 Town Centre Drive',
    suite: '',
    city: 'Eagan',
    state: 'MN',
    zip: '55123'
  });

  assert.equal(clinic, null);
});

test('clinic booking rejects missing specialty for restricted clinics', () => {
  const clinic = service.findClinicLinks({
    street: '1215 Town Centre Drive',
    suite: 'Suite 200',
    city: 'Eagan',
    state: 'MN',
    zip: '55123'
  });

  assert.equal(clinic, null);
});

test('booking URLs reject embedded credentials and IPv6 localhost', () => {
  const links = new BookingLinkService();

  assert.equal(
    links.isValid('https://user:password@example.com'),
    false
  );

  assert.equal(
    links.isValid('https://[::1]/appointment'),
    false
  );
});
