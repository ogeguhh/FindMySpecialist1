const { test } = require('node:test');
const assert = require('node:assert/strict');

const SpecialistService = require('../src/services/SpecialistService');
const BookingLinkService = require('../src/services/BookingLinkService');

function makeProvider(index, zip = '55401') {
  return {
    id: String(1000000000 + index),
    name: `Test Provider ${index}`,
    lastName: `Provider ${index}`,
    specialty: 'Dermatology',
    street: `${100 + index} Test Street`,
    suite: '',
    city: 'Minneapolis',
    state: 'MN',
    zip,
    location: 'Minneapolis, MN'
  };
}

function createService(providers) {
  const calls = [];

  const repo = {
    async searchBySpecialtyAndZip() {
      return providers;
    }
  };

  const distanceService = {
    async geocodeLocation() {
      return {
        latitude: 44.98,
        longitude: -93.27
      };
    },

    async milesBetweenAddresses(origin, provider) {
      calls.push(provider.zip);
      return 2;
    }
  };

  const service = new SpecialistService(
    repo,
    new BookingLinkService(),
    distanceService,
    [],
    undefined,
    {}
  );

  return { service, calls };
}

const search = {
  specialties: ['Dermatology'],
  address: {
    city: 'Minneapolis',
    state: 'MN',
    zip: '55401'
  },
  maxDistance: 25
};

test('providers sharing a ZIP reuse one distance calculation', async () => {
  const providers = Array.from(
    { length: 100 },
    (_, index) => makeProvider(index)
  );

  const { service, calls } = createService(providers);

  const results = await service.search(search);

  assert.equal(results.length, 100);
  assert.equal(calls.length, 1);
});

test('different ZIP codes receive separate distance calculations', async () => {
  const providers = [
    makeProvider(1, '55401'),
    makeProvider(2, '55401'),
    makeProvider(3, '55402'),
    makeProvider(4, '55402'),
    makeProvider(5, '55403')
  ];

  const { service, calls } = createService(providers);

  const results = await service.search(search);

  assert.equal(results.length, 5);
  assert.equal(calls.length, 3);
});

test('large provider searches preserve every unique result', async () => {
  const providers = Array.from(
    { length: 4000 },
    (_, index) => makeProvider(index)
  );

  const { service, calls } = createService(providers);

  const results = await service.search(search);

  assert.equal(results.length, 4000);
  assert.equal(calls.length, 1);

  assert.equal(
    new Set(results.map(provider => provider.id)).size,
    4000
  );
});
