const fs = require('node:fs');
const path = require('node:path');

const BookingLinkService = require('../src/services/BookingLinkService');
const { practiceAddressKey } = require('../src/services/PracticeAddress');
const { findInsurer } = require('../src/services/InsuranceCatalog');

const bookingFile = path.join(
  __dirname, '../src/data/clinicBookingLinks.json'
);

const insuranceFile = path.join(
  __dirname, '../src/data/clinicInsurance.json'
);

const input = process.argv[2];
const apply = process.argv.includes('--apply');
const links = new BookingLinkService();

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

function validDate(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value &&
    value <= new Date().toISOString().slice(0, 10);
}

function run() {
  requireValid(input, 'Usage: npm run import:clinics -- FILE [--apply]');

  const records = JSON.parse(fs.readFileSync(input, 'utf8'));

  requireValid(Array.isArray(records), 'Expected an array of clinics.');

  const bookings = JSON.parse(fs.readFileSync(bookingFile, 'utf8'));
  const insurance = JSON.parse(fs.readFileSync(insuranceFile, 'utf8'));

  const existingKeys = new Set(
    Object.keys(bookings).map(key => {
      const [street, suite, city, state, zip] = key.split('|');
      return practiceAddressKey({ street, suite, city, state, zip });
    })
  );

  let addedClinics = 0;
  let addedInsurance = 0;
  let skipped = 0;

  for (const record of records) {
    const name = record.clinic;
    const address = record.address || {};

    requireValid(
      typeof name === 'string' && name.trim(),
      'Missing clinic name.'
    );

    requireValid(
      address.street && address.city &&
      /^[A-Z]{2}$/.test(address.state || '') &&
      /^\d{5}$/.test(address.zip || ''),
      `Invalid address: ${name}`
    );

    requireValid(
      validDate(record.dateChecked),
      `Invalid verification date: ${name}`
    );

    requireValid(
      links.isValid(record.sourceUrl),
      `Missing or invalid official source: ${name}`
    );

    const key = practiceAddressKey(address);

    if (existingKeys.has(key)) {
      console.log('SKIPPED existing address:', name);
      skipped++;
      continue;
    }

    if (record.bookingVerified === true) {
      requireValid(
        links.isValid(record.bookingUrl),
        `Invalid verified booking URL: ${name}`
      );
    }

    if (record.providerVerified === true) {
      requireValid(
        links.isValid(record.providerUrl),
        `Invalid verified website: ${name}`
      );
    }

    const entries = record.insurance || [];

    requireValid(
      Array.isArray(entries),
      `Invalid insurance entries: ${name}`
    );

    if (entries.length) {
      requireValid(
        links.isValid(record.insuranceSourceUrl),
        `Missing insurance source: ${name}`
      );
    }

    for (const entry of entries) {
      requireValid(
        findInsurer(entry.insurerId),
        `Unknown insurer: ${entry.insurerId}`
      );

      requireValid(
        ['in', 'out'].includes(entry.networkStatus),
        `Invalid network status: ${name}`
      );

      requireValid(
        entry.verified === true,
        `Unverified insurance entry: ${name}`
      );
    }

    bookings[key] = {
      clinic: name,
      bookingUrl: record.bookingVerified === true
        ? record.bookingUrl : null,
      bookingVerified: record.bookingVerified === true,
      providerUrl: record.providerVerified === true
        ? record.providerUrl : null,
      providerVerified: record.providerVerified === true,
      providerPageType: 'clinic',
      sourceUrl: record.sourceUrl,
      dateChecked: record.dateChecked
    };

    if (entries.length) {
      insurance.push({
        practice: name,
        address,
        sourceType: 'clinic',
        sourceUrl: record.insuranceSourceUrl,
        dateChecked: record.dateChecked,
        insurance: entries.map(entry => ({
          ...entry,
          insurer: findInsurer(entry.insurerId).name
        })),
        verificationNote:
          'Published clinic-level information; confirm individual coverage.'
      });

      addedInsurance++;
    }

    existingKeys.add(key);
    addedClinics++;

    console.log('READY:', name);
  }

  console.table({
    'Clinics to add': addedClinics,
    'Insurance sources to add': addedInsurance,
    'Existing addresses skipped': skipped,
    'Total clinic records': Object.keys(bookings).length,
    'Total insurance sources': insurance.length
  });

  if (!apply) {
    console.log('Preview only. No catalog files modified.');
    return;
  }

  fs.writeFileSync(
    bookingFile,
    JSON.stringify(bookings, null, 2) + '\n'
  );

  fs.writeFileSync(
    insuranceFile,
    JSON.stringify(insurance, null, 2) + '\n'
  );

  console.log('Catalog import completed.');
}

try {
  run();
} catch (error) {
  console.error('Import rejected:', error.message);
  process.exitCode = 1;
}
