
const zipCoordinates = require('../data/zipCoordinates.json');
const clinicBookingLinks = require('../data/clinicBookingLinks.json');
const clinicInsurance = require('../data/clinicInsurance.json');
const insuranceCatalog = require('../data/insuranceCatalog.json');
const { normalizePart, practiceAddressKey, buildingKey } = require('./PracticeAddress');
const { findPlan, getPlans, getInsurers } = require('./InsuranceCatalog');
const specialtyTaxonomies = require('../data/specialtyTaxonomy.json');

const EXACT_PLAN = 'Exact plan listed';
const PLAN_TYPE = 'Plan type listed · Exact plan not verified';
const INSURER_ONLY = 'Insurer listed · Exact plan not verified';
const UNAVAILABLE = 'Insurance information unavailable';
const OUT_OF_NETWORK = 'Listed as out of network';
const LISTINGS_AVAILABLE = 'Published insurance listings shown.';

// Re-key clinicBookingLinks.json so its keys can be written in any style
// ("SUITE 200", "STE 200", or the suite inside the street part).
function indexClinicLinks(links = {}) {
  const byAddress = new Map();
  const byBuilding = new Map();

  for (const [key, entry] of Object.entries(links)) {
    const [street, suite, city, state, zip] = key.split('|');
    const address = { street, suite, city, state, zip };
    byAddress.set(practiceAddressKey(address), entry);

    const building = buildingKey(address);
    if (!byBuilding.has(building)) byBuilding.set(building, []);
    byBuilding.get(building).push(entry);
  }

  return { byAddress, byBuilding };
}

function normalizeProviderName(value) {
  return normalizePart(value)
    .replace(/^(DR|DOCTOR)\s+/, '')
    .replace(/\s+(MD|DO|PHD|NP|PA)\s*$/, '');
}

class SpecialistService {
  constructor(
    repo,
    bookingLinks,
    distanceService,
    insuranceSources = clinicInsurance,
    catalog = insuranceCatalog,
    clinicLinks = clinicBookingLinks
  ) {
    this.repo = repo;
    this.bookingLinks = bookingLinks;
    this.distanceService = distanceService;
    this.insuranceSources = insuranceSources;
    this.insuranceCatalog = catalog;
    this.clinicLinks = indexClinicLinks(clinicLinks);
  }

  // Exact practice address first; otherwise the same building, but only when
  // every entry for that building points to the same clinic.
  findClinicLinks(provider) {
    const exact = this.clinicLinks.byAddress.get(practiceAddressKey(provider));
    if (exact) return exact;

    const sameBuilding = this.clinicLinks.byBuilding.get(buildingKey(provider)) ?? [];
    const clinics = new Set(sameBuilding.map(entry => entry.clinic));

    // Never substitute a different explicitly identified office suite.
    const providerSuite = practiceAddressKey(provider).split('|')[1];

    if (providerSuite) return null;

    return clinics.size === 1 ? sameBuilding[0] : null;
  }

  normalizeSpecialties(specialty, specialties = []) {
    const names = Array.isArray(specialties) ? [...specialties] : [];
    if (typeof specialty === 'string') names.push(specialty);

    return [...new Set(
      names
        .filter(name => typeof name === 'string')
        .map(name => name.trim())
        .filter(Boolean)
    )];
  }

  getInsuranceListings(provider) {
    const providerAddress = practiceAddressKey(provider);
    if (!providerAddress.replace(/\|/g, '')) return [];

    const matchedSources = this.insuranceSources
      .filter(source => practiceAddressKey(source.address) === providerAddress)
      .filter(source => {
        if (source.sourceType === 'clinic') return true;

        const providerNpi = String(provider.npi ?? provider.id ?? '');
        if (source.npi) return providerNpi === String(source.npi);

        return Boolean(provider.name && source.providerName) &&
          normalizeProviderName(provider.name) ===
          normalizeProviderName(source.providerName);
      });

    return matchedSources.flatMap(source => {
      const entries = source.insurance.map(entry => ({
        insurerId: entry.insurerId,
        insurer: entry.insurer,
        exactPlanName: entry.exactPlanName ?? null,
        planId: entry.planId ?? this.planIdForName(
          entry.insurerId,
          entry.exactPlanName
        ),
        planType: entry.planType ?? null,
        description: entry.description ?? null,
        networkStatus: entry.networkStatus,
        verified: entry.verified ?? null,
        sourceType: source.sourceType,
        sourceUrl: source.sourceUrl,
        dateChecked: source.dateChecked
      }));

      if (!entries.length && source.generalStatement) {
        return [{
          insurerId: null,
          insurer: null,
          exactPlanName: null,
          planType: null,
          description: source.generalStatement,
          networkStatus: null,
          sourceType: source.sourceType,
          sourceUrl: source.sourceUrl,
          dateChecked: source.dateChecked
        }];
      }

      return entries;
    });
  }

  insuranceStatus(listings, insurerId, planId) {
    if (!insurerId) {
      return listings.length ? LISTINGS_AVAILABLE : UNAVAILABLE;
    }

    const matchingInsurer = listings.filter(listing =>
      listing.insurerId === insurerId &&
      listing.verified === true &&
      this.bookingLinks.isValid(listing.sourceUrl)
    );

    const relevantExclusions = matchingInsurer.filter(listing =>
      listing.networkStatus === 'out' &&
      (!listing.planId && !listing.exactPlanName ||
        Boolean(planId && listing.planId === planId))
    );

    if (relevantExclusions.length) {
      return OUT_OF_NETWORK;
    }

    const inNetworkListings = matchingInsurer.filter(
      listing => listing.networkStatus === 'in'
    );

    if (!inNetworkListings.length) return UNAVAILABLE;
    if (!planId) return INSURER_ONLY;

    const plan = findPlan(insurerId, planId, this.insuranceCatalog);
    if (!plan) return UNAVAILABLE;

    if (inNetworkListings.some(listing =>
      listing.planId === plan.id ||
      (listing.exactPlanName &&
        normalizePart(listing.exactPlanName) === normalizePart(plan.name))
    )) return EXACT_PLAN;

    if (inNetworkListings.some(listing =>
      listing.planType &&
      normalizePart(listing.planType) === normalizePart(plan.name)
    )) return PLAN_TYPE;

    return INSURER_ONLY;
  }

  planIdForName(insurerId, planName) {
    if (!insurerId || !planName) return null;

    return getPlans(
      getInsurers(this.insuranceCatalog).find(
        insurer => insurer.id === insurerId
      )
    ).find(
      plan => normalizePart(plan.name) === normalizePart(planName)
    )?.id ?? null;
  }

  filterInsurance(providers, insurerId, planId, strictInsurance = true) {
    if (!insurerId) return providers;

    return providers.filter(provider => {
      const status = this.insuranceStatus(
        provider.insuranceListings,
        insurerId,
        planId
      );

      if (status === OUT_OF_NETWORK) return false;

      if (!strictInsurance) return true;

      return status === (planId ? EXACT_PLAN : INSURER_ONLY);
    });
  }

  insuranceRank(provider) {
    const ranks = {
      [EXACT_PLAN]: 0,
      [PLAN_TYPE]: 1,
      [INSURER_ONLY]: 2,
      [LISTINGS_AVAILABLE]: 3,
      [UNAVAILABLE]: 4,
      [OUT_OF_NETWORK]: 5
    };

    return ranks[provider.insuranceStatus] ?? 4;
  }

  publicProvider(provider) {
    const { npi, ...visibleProvider } = provider;
    return visibleProvider;
  }

  async search({
    specialty,
    specialties,
    address,
    maxDistance = '',
    insurerId = '',
    planId = '',
    strictInsurance = true
  } = {}) {
    const selected = this.normalizeSpecialties(specialty, specialties);

    if (!selected.length) {
      throw new Error('Choose a specialty.');
    }

    if (selected.some(name => !specialtyTaxonomies[name])) {
      throw new Error('Choose a supported specialty.');
    }

    const radius = maxDistance === '' ? 10 : Number(maxDistance);

    if (![5, 10, 15, 25, 50].includes(radius)) {
      throw new Error('Select a supported maximum distance.');
    }

    const origin = await this.distanceService.geocodeLocation(address);

    const zipDistance = point => {
      const rad = n => n * Math.PI / 180;
      const dLat = rad(point.latitude - origin.latitude);
      const dLon = rad(point.longitude - origin.longitude);

      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(origin.latitude)) *
        Math.cos(rad(point.latitude)) *
        Math.sin(dLon / 2) ** 2;

      return 3958.76 * 2 *
        Math.asin(Math.sqrt(Math.min(1, a)));
    };

    const nearbyZips = Object.entries(zipCoordinates)
      .filter(([, point]) => zipDistance(point) <= radius)
      .map(([zip]) => zip);

    if (!nearbyZips.includes(address.zip)) {
      nearbyZips.push(address.zip);
    }

    const queries = selected;
    const providersById = new Map();

    for (let start = 0; start < queries.length; start += 4) {
      const groups = await Promise.all(
        queries.slice(start, start + 4).map(specialty =>
          this.repo.searchBySpecialtyAndZip(
            specialty,
            address.state,
            address.zip,
            nearbyZips
          )
        )
      );

      for (const provider of groups.flat()) {
        if (
          provider.state === address.state &&
          !providersById.has(provider.id)
        ) {
          providersById.set(provider.id, provider);
        }
      }
    }

    const providers = [...providersById.values()];
    const mileageByAddress = new Map();

    const located = await Promise.all(
      providers.map(async provider => {
        const key = practiceAddressKey(provider);

        if (!mileageByAddress.has(key)) {
          mileageByAddress.set(
            key,
            this.distanceService.milesBetweenAddresses(
              origin,
              provider
            )
          );
        }

        let distanceMiles;

        try {
          distanceMiles = await mileageByAddress.get(key);
        } catch {
          return null;
        }

        if (!Number.isFinite(distanceMiles)) return null;
        if (distanceMiles > radius) return null;

        return this.publicProvider({
          ...this.withProviderPresentation(provider, insurerId, planId),
          distanceMiles
        });
      })
    );

    return this.filterInsurance(
      located.filter(Boolean),
      insurerId,
      planId,
      strictInsurance
    ).sort((a, b) =>
      (insurerId ? this.insuranceRank(a) - this.insuranceRank(b) : 0) ||
      a.distanceMiles - b.distanceMiles ||
      a.lastName.localeCompare(b.lastName) ||
      a.name.localeCompare(b.name)
    );
  }

  async details(id, {
    insurerId = '',
    planId = ''
  } = {}) {
    const provider = await this.repo.findById(id);

    if (!provider) return null;

    return {
      ...this.publicProvider(
        this.withProviderPresentation(provider, insurerId, planId)
      ),

      detailsStatus:
        provider.name &&
        provider.specialty &&
        provider.location
          ? 'Complete'
          : 'Partial'
    };
  }

  // Everything the results cards and the details page show for one provider:
  // booking/profile links, raw insurance listings, the filter status, and the
  // grouped "accepted insurance" list (empty when nothing has been published).
  withProviderPresentation(provider, insurerId = '', planId = '') {
    const insuranceListings = this.getInsuranceListings(provider);
    const withLinks = this.withProviderPage(
      this.withClinicBooking(provider),
      insuranceListings
    );

    return {
      ...withLinks,
      insuranceListings,
      insuranceStatus: this.insuranceStatus(
        insuranceListings,
        insurerId,
        planId
      ),
      acceptedInsurance: this.acceptedInsurance(insuranceListings),
      insuranceNotes: this.insuranceNotes(insuranceListings)
    };
  }

  // Groups in-network listings by insurer: [{ insurer, plans, sources }].
  // Returns [] when no accepted insurance has been published for this provider,
  // so the page can leave the insurance section out entirely.
  acceptedInsurance(listings = []) {
    const byInsurer = new Map();

    for (const listing of listings) {
      if (listing.networkStatus !== 'in' || !listing.insurer) continue;
      if (listing.verified !== true) continue;
      if (!this.bookingLinks.isValid(listing.sourceUrl)) continue;

      const key = listing.insurerId || normalizePart(listing.insurer);
      if (!byInsurer.has(key)) {
        byInsurer.set(key, {
          insurerId: listing.insurerId ?? null,
          insurer: listing.insurer,
          plans: [],
          sources: []
        });
      }

      const group = byInsurer.get(key);
      for (const plan of [listing.exactPlanName, listing.planType]) {
        if (plan && !group.plans.includes(plan)) group.plans.push(plan);
      }

      if (
        this.bookingLinks.isValid(listing.sourceUrl) &&
        !group.sources.some(item => item.url === listing.sourceUrl)
      ) {
        group.sources.push({
          url: listing.sourceUrl,
          type: listing.sourceType,
          dateChecked: listing.dateChecked ?? null
        });
      }
    }

    return [...byInsurer.values()].sort((a, b) =>
      a.insurer.localeCompare(b.insurer)
    );
  }

  // General statements a practice publishes instead of a list of insurers.
  insuranceNotes(listings = []) {
    return listings
      .filter(listing => !listing.insurer && listing.description)
      .map(listing => ({
        text: listing.description,
        url: this.bookingLinks.getBookingUrl(listing.sourceUrl),
        dateChecked: listing.dateChecked ?? null
      }));
  }

  // When no verified profile link is on file, fall back to the provider or
  // clinic page the insurance listing was checked against.
  withProviderPage(provider, listings = []) {
    if (provider.providerVerified) return provider;

    const source = [...listings]
      .filter(listing => listing.verified === true)
      .sort((a, b) =>
        (a.sourceType === 'provider' ? 0 : 1) -
        (b.sourceType === 'provider' ? 0 : 1)
      )
      .find(listing => this.bookingLinks.isValid(listing.sourceUrl));

    if (!source) return provider;

    return {
      ...provider,
      providerUrl: source.sourceUrl,
      providerVerified: true,
      providerPageType: source.sourceType === 'provider'
        ? 'provider' : 'clinic'
    };
  }

  withClinicBooking(provider) {
    const clinic = this.findClinicLinks(provider);

    return {
      ...provider,
      clinic: clinic?.clinic ?? null,
      providerPageType: clinic?.providerPageType || 'clinic',

      bookingUrl: this.bookingLinks.getBookingUrl(
        clinic?.bookingVerified === true
          ? clinic.bookingUrl
          : null
      ),

      bookingVerified:
        clinic?.bookingVerified === true &&
        this.bookingLinks.isValid(clinic?.bookingUrl),

      providerUrl: this.bookingLinks.getBookingUrl(
        clinic?.providerVerified === true
          ? clinic.providerUrl
          : null
      ),

      providerVerified:
        clinic?.providerVerified === true &&
        this.bookingLinks.isValid(clinic?.providerUrl)
    };
  }
}

module.exports = SpecialistService;
