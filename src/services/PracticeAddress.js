// Address normalization used to match NPPES practice addresses against the
// clinic booking links and published insurance listings.
//
// NPPES records for the same office are often written differently, e.g.
//   street "3316 W 66TH ST",         suite "SUITE 200"
//   street "3316 W 66TH ST STE 200", suite ""
//   street "3316 W 66th St. #200",   suite ""
// All three produce the key "3316 W 66TH ST|STE 200|EDINA|MN|55435".

const WORD_FORMS = [
  [/\b(APARTMENT|APT)\b/g, 'APT'],
  [/\b(SUITE|STE)\b/g, 'STE'],
  [/\b(FLOOR|FLR|FL)\b/g, 'FL'],
  [/\b(BUILDING|BLDG)\b/g, 'BLDG'],
  [/\b(ROOM|RM)\b/g, 'RM'],
  [/\b(NORTH|SOUTH|EAST|WEST)\b/g, direction => direction[0]],
  [/\b(NORTHEAST|NORTHWEST|SOUTHEAST|SOUTHWEST)\b/g, direction =>
    direction[0] + direction[5]],
  [/\b(STREET|ST)\b/g, 'ST'],
  [/\b(AVENUE|AVE)\b/g, 'AVE'],
  [/\b(ROAD|RD)\b/g, 'RD'],
  [/\b(BOULEVARD|BLVD)\b/g, 'BLVD'],
  [/\b(DRIVE|DR)\b/g, 'DR'],
  [/\b(LANE|LN)\b/g, 'LN'],
  [/\b(PARKWAY|PKWY)\b/g, 'PKWY'],
  [/\b(EXPRESSWAY|EXPWY|EXPY)\b/g, 'EXPY'],
  [/\b(HIGHWAY|HWY)\b/g, 'HWY'],
  [/\b(COURT|CT)\b/g, 'CT'],
  [/\b(CIRCLE|CIR)\b/g, 'CIR'],
  [/\b(PLACE|PL)\b/g, 'PL'],
  [/\b(TERRACE|TER)\b/g, 'TER'],
  [/\bMO PAC\b/g, 'MOPAC']
];

function normalizePart(value) {
  let text = String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    // "#200" is a suite number.
    .replace(/#\s*/g, ' STE ')
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of WORD_FORMS) {
    text = text.replace(pattern, replacement);
  }

  return text.replace(/\s+/g, ' ').trim();
}

// Unit designators that can trail the street line, e.g. "... STE 200",
// "... FL 3", "... UNIT B", "... BLDG D101".
const UNIT_AT_END = /\s((?:STE|APT|UNIT|BLDG|RM|FL)\s+[A-Z0-9-]+(?:\s+(?:STE|APT|UNIT|BLDG|RM|FL)\s+[A-Z0-9-]+)*)$/;

// Floors don't identify a practice (one clinic can span floors and NPPES
// often omits them), so they are left out of the key.
function withoutFloors(unit) {
  return unit.replace(/\bFL\s+[A-Z0-9-]+/g, '').replace(/\s+/g, ' ').trim();
}

// Returns { street, suite } with any unit moved out of the street line.
function splitStreetAndSuite(street, suite) {
  let streetPart = normalizePart(street);
  let suitePart = normalizePart(suite);

  const match = streetPart.match(UNIT_AT_END);
  if (match) {
    streetPart = streetPart.slice(0, match.index).trim();
    // Keep the separate suite field when NPPES has one; otherwise use the
    // unit that was written into the street line.
    if (!suitePart) suitePart = match[1];
  }

  return { street: streetPart, suite: withoutFloors(suitePart) };
}

function practiceAddressKey(address = {}) {
  const { street, suite } = splitStreetAndSuite(address.street, address.suite);
  return [
    street,
    suite,
    normalizePart(address.city),
    normalizePart(address.state),
    normalizePart(address.zip).slice(0, 5)
  ].join('|');
}

// Same address with the suite left out, for a fallback match when one
// record has a suite and the other doesn't.
function buildingKey(address = {}) {
  const [street, , city, state, zip] = practiceAddressKey(address).split('|');
  return [street, '', city, state, zip].join('|');
}

module.exports = {
  normalizePart,
  practiceAddressKey,
  buildingKey,
  splitStreetAndSuite
};
