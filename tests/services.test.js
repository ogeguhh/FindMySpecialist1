const test = require('node:test');
const assert = require('node:assert/strict');

const SymptomService = require('../src/services/SymptomService');
const MatchingService = require('../src/services/MatchingService');
const SpecialistService = require('../src/services/SpecialistService');
const BookingLinkService = require('../src/services/BookingLinkService');
const DistanceService = require('../src/DistanceService');
const MinnesotaZipService = require('../src/services/MinnesotaZipService');
const { practiceAddressKey } = require('../src/services/PracticeAddress');

const symptoms = new SymptomService();
const matching = new MatchingService(symptoms);
const booking = new BookingLinkService();

// Symptom selection and emergency handling
test('symptom search finds supported options', () => {
  assert.deepEqual(symptoms.search('headache'), [
    'Frequent Headaches',
    'Sudden Severe Headache'
  ]);
});

test('rejects empty symptom selection', () => {
  assert.equal(symptoms.validateSymptoms([]).status, 'Missing');
});

test('rejects more than three symptoms', () => {
  assert.equal(symptoms.validateSymptoms([
    'Acne', 'Skin Rash', 'Knee Pain', 'Frequent Headaches'
  ]).valid, false);
});

test('accepts three supported symptoms', () => {
  assert.equal(symptoms.validateSymptoms([
    'Acne', 'Skin Rash', 'Knee Pain'
  ]).valid, true);
});

test('urgent chest pain prevents routine matching', () => {
  assert.equal(matching.match(['Chest Pain']).status, 'Urgent');
});

test('sudden severe headache triggers urgent handling', () => {
  assert.equal(
    matching.match(['Sudden Severe Headache']).status,
    'Urgent'
  );
});

test('emergency symptoms override routine symptoms', () => {
  assert.equal(
    matching.match(['Acne', 'Chest Pain']).status,
    'Urgent'
  );
});

test('matches specialties alphabetically', () => {
  assert.deepEqual(
    matching.match(['Skin Rash', 'Knee Pain', 'Acne']).specialties,
    ['Dermatology', 'Orthopedics']
  );
});

test('prevents duplicate specialty recommendations', () => {
  assert.deepEqual(
    matching.match(['Acne', 'Skin Rash']).specialties,
    ['Dermatology']
  );
});

// Booking URL validation
test('accepts HTTPS booking links', () => {
  assert.equal(
    booking.getBookingUrl('https://example.com/appointments'),
    'https://example.com/appointments'
  );
});

test('rejects missing booking links', () => {
  assert.equal(booking.getBookingUrl(null), null);
});

test('rejects insecure HTTP booking links', () => {
  assert.equal(booking.getBookingUrl('http://example.com'), null);
});

test('rejects javascript booking links', () => {
  assert.equal(booking.getBookingUrl('javascript:alert(1)'), null);
});

test('rejects localhost booking links', () => {
  assert.equal(booking.getBookingUrl('https://localhost'), null);
});

// Practice address normalization
test('normalizes different suite formats', () => {
  const base = { city: 'Eagan', state: 'MN', zip: '55123' };

  const first = practiceAddressKey({
    ...base,
    street: '1215 Town Centre Drive',
    suite: 'Suite 200'
  });

  const second = practiceAddressKey({
    ...base,
    street: '1215 TOWN CENTRE DR STE 200'
  });

  const third = practiceAddressKey({
    ...base,
    street: '1215 Town Centre Dr #200'
  });

  assert.equal(first, second);
  assert.equal(second, third);
});

// Retain coverage for the legacy ZIP helper
test('Minnesota ZIP helper groups supported ZIP codes', () => {
  const zips = new MinnesotaZipService();
  assert.equal(zips.regionFor('55106'), 'Twin Cities');
  assert.equal(zips.regionFor('55401'), 'Twin Cities');
  assert.equal(zips.regionFor('55802'), 'Northeast Minnesota');
  assert.equal(zips.regionFor('60601'), null);
});

// Controlled provider fixtures avoid live API dependencies
const originAddress = {
  city: 'Minneapolis',
  state: 'MN',
  zip: '55401'
};

const provider = {
  id: '1000000001',
  npi: '1000000001',
  name: 'Test Dermatologist',
  lastName: 'Dermatologist',
  specialty: 'Dermatology',
  street: '100 Test Street',
  suite: 'Suite 200',
  city: 'Minneapolis',
  state: 'MN',
  zip: '55402',
  location: '100 Test Street, Minneapolis, MN',
  phone: '612-555-0100'
};

function createService({
  providers = [provider],
  insurance = [],
  clinicLinks = {},
  distanceError = null
} = {}) {
  const repo = {
    async searchBySpecialtyAndZip(specialty, state) {
      return providers.filter(p =>
        p.specialty === specialty && p.state === state
      );
    },
    async findById(id) {
      return providers.find(p => p.id === id) || null;
    }
  };

  const distance = {
    async geocodeLocation() {
      if (distanceError) throw distanceError;
      return { latitude: 44.98, longitude: -93.27 };
    },
    async milesBetweenAddresses(origin, destination) {
      return destination.testDistance ?? 3;
    }
  };

  return new SpecialistService(
    repo,
    booking,
    distance,
    insurance,
    undefined,
    clinicLinks
  );
}

test('async provider search returns matching specialists', async () => {
  const results = await createService().search({
    specialty: 'Dermatology',
    address: originAddress
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].name, provider.name);
});

test('search supports providers in nearby ZIP areas', async () => {
  const results = await createService().search({
    specialty: 'Dermatology',
    address: originAddress,
    maxDistance: 10
  });

  assert.equal(results[0].zip, '55402');
  assert.equal(results[0].distanceMiles, 3);
});

test('search excludes providers outside selected radius', async () => {
  const service = createService({
    providers: [{ ...provider, testDistance: 30 }]
  });

  const results = await service.search({
    specialty: 'Dermatology',
    address: originAddress,
    maxDistance: 10
  });

  assert.equal(results.length, 0);
});

test('search rejects unsupported radius', async () => {
  await assert.rejects(createService().search({
    specialty: 'Dermatology',
    address: originAddress,
    maxDistance: 999
  }), /supported maximum distance/);
});

test('search rejects unsupported specialty', async () => {
  await assert.rejects(createService().search({
    specialty: 'Unknown Specialty',
    address: originAddress
  }), /supported specialty/);
});

test('search propagates location verification errors', async () => {
  const service = createService({
    distanceError: new Error('Address mismatch')
  });

  await assert.rejects(service.search({
    specialty: 'Dermatology',
    address: originAddress
  }), /Address mismatch/);
});

test('provider details handles missing booking information', async () => {
  const result = await createService().details(provider.id);
  assert.equal(result.bookingUrl, null);
  assert.equal(result.bookingVerified, false);
});

test('unknown provider returns null', async () => {
  assert.equal(await createService().details('unknown'), null);
});

test('verified clinic booking appears in provider details', async () => {
  const service = createService({
    clinicLinks: {
      [practiceAddressKey(provider)]: {
        clinic: 'Test Dermatology Clinic',
        bookingUrl: 'https://example.com/book',
        bookingVerified: true
      }
    }
  });

  const result = await service.details(provider.id);

  assert.equal(result.clinic, 'Test Dermatology Clinic');
  assert.equal(result.bookingUrl, 'https://example.com/book');
  assert.equal(result.bookingVerified, true);
});

test('unverified booking link is not displayed', async () => {
  const service = createService({
    clinicLinks: {
      [practiceAddressKey(provider)]: {
        clinic: 'Test Dermatology Clinic',
        bookingUrl: 'https://example.com/book',
        bookingVerified: false
      }
    }
  });

  const result = await service.details(provider.id);
  assert.equal(result.bookingUrl, null);
  assert.equal(result.bookingVerified, false);
});

test('insurance filter excludes unknown coverage under current rules', async () => {
  const results = await createService().search({
    specialty: 'Dermatology',
    address: originAddress,
    insurerId: 'healthpartners'
  });

  assert.equal(results.length, 0);
});

test('published insurance match is included', async () => {
  const service = createService({
    insurance: [{
      address: provider,
      sourceType: 'clinic',
      sourceUrl: 'https://example.com/insurance',
      insurance: [{
        insurerId: 'healthpartners',
        insurer: 'HealthPartners',
        networkStatus: 'in',
        verified: true
      }]
    }]
  });

  const results = await service.search({
    specialty: 'Dermatology',
    address: originAddress,
    insurerId: 'healthpartners'
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].acceptedInsurance[0].insurer, 'HealthPartners');
});

// Test actual geocoding validation with a mocked ArcGIS response
test('geocoder rejects mismatched state and ZIP', async () => {
  const distance = new DistanceService({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        candidates: [{
          location: { x: -118.4, y: 34.1 },
          attributes: { Region: 'CA', Postal: '90210' }
        }]
      })
    })
  });

  await assert.rejects(
    distance.geocodeLocation({
      city: 'Minneapolis',
      state: 'MN',
      zip: '90210'
    }),
    error => error.code === 'ADDRESS_MISMATCH'
  );
});

test('distance calculation returns zero for identical coordinates', () => {
  const distance = new DistanceService();
  const point = { latitude: 44.98, longitude: -93.27 };

  assert.equal(distance.straightLineMiles(point, point), 0);
});
