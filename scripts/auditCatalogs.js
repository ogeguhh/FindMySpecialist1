const bookings = require('../src/data/clinicBookingLinks.json');
const insurance = require('../src/data/clinicInsurance.json');
const catalog = require('../src/data/insuranceCatalog.json');

const BookingLinkService = require('../src/services/BookingLinkService');
const { practiceAddressKey } = require('../src/services/PracticeAddress');
const { getInsurers } = require('../src/services/InsuranceCatalog');

const links = new BookingLinkService();
const errors = [];
const warnings = [];
const addresses = new Set();
const insuranceAddresses = new Set();
const insurerIds = new Set(
  getInsurers(catalog).map(insurer => insurer.id)
);

let verifiedBookings = 0;
let verifiedWebsites = 0;
let verifiedInsurance = 0;

for (const [key, record] of Object.entries(bookings)) {
  const parts = key.split('|');

  if (parts.length !== 5) {
    errors.push(`Invalid booking address: ${key}`);
    continue;
  }

  const [street, suite, city, state, zip] = parts;
  const address = practiceAddressKey({
    street, suite, city, state, zip
  });

  if (!street || !city || !/^[A-Z]{2}$/.test(state) ||
      !/^\d{5}$/.test(zip)) {
    errors.push(`Incomplete address: ${key}`);
  }

  if (addresses.has(address)) {
    errors.push(`Duplicate normalized address: ${key}`);
  }

  addresses.add(address);

  if (!record.clinic) {
    errors.push(`Missing clinic name: ${key}`);
  }

  if (record.bookingVerified === true) {
    if (!links.isValid(record.bookingUrl)) {
      errors.push(`Invalid verified booking URL: ${key}`);
    } else {
      verifiedBookings++;
    }
  }

  if (record.providerVerified === true) {
    if (!links.isValid(record.providerUrl)) {
      errors.push(`Invalid verified website: ${key}`);
    } else {
      verifiedWebsites++;
    }
  }

  if ((record.bookingVerified || record.providerVerified) &&
      !record.dateChecked) {
    warnings.push(`Missing verification date: ${key}`);
  }
}

for (const source of insurance) {
  const name = source.practice || 'Unknown practice';

  if (!source.address?.street ||
      !source.address?.city ||
      !source.address?.state ||
      !source.address?.zip) {
    errors.push(`Incomplete insurance address: ${name}`);
    continue;
  }

  insuranceAddresses.add(
    practiceAddressKey(source.address)
  );

  if (!links.isValid(source.sourceUrl)) {
    errors.push(`Invalid insurance source: ${name}`);
  }

  if (!['clinic', 'provider'].includes(source.sourceType)) {
    errors.push(`Invalid source type: ${name}`);
  }

  if (source.sourceType === 'provider' &&
      !source.npi && !source.providerName) {
    errors.push(`Missing provider identity: ${name}`);
  }

  if (!source.dateChecked) {
    warnings.push(`Missing insurance verification date: ${name}`);
  }

  for (const entry of source.insurance || []) {
    if (!insurerIds.has(entry.insurerId)) {
      warnings.push(
        `Insurer missing from selectable catalog: ${entry.insurerId}`
      );
    }

    if (!['in', 'out'].includes(entry.networkStatus)) {
      warnings.push(`Unknown network status: ${name}`);
    }

    if (entry.verified === true) verifiedInsurance++;
  }
}

console.log('\n===== FINDMYSPECIALIST DATA AUDIT =====');

console.table({
  'Clinic booking records': Object.keys(bookings).length,
  'Verified booking links': verifiedBookings,
  'Verified clinic/provider websites': verifiedWebsites,
  'Insurance source records': insurance.length,
  'Distinct insurance addresses': insuranceAddresses.size,
  'Verified insurance entries': verifiedInsurance,
  'Selectable insurers': insurerIds.size,
  'Errors': errors.length,
  'Warnings': warnings.length
});

for (const warning of warnings) {
  console.warn('WARNING:', warning);
}

for (const error of errors) {
  console.error('ERROR:', error);
}

process.exitCode = errors.length ? 1 : 0;
