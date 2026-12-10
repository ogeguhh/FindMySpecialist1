

const $ = id => document.getElementById(id);

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });

  const data = await response.json();

  if (response.status === 401 &&
      !url.startsWith('/api/auth/')) {
    FmsSession.expired();
  }

  if (!response.ok) {
    throw new Error(data.error || data.message || 'Request failed.');
  }

  return data;
}

function showMessage(text, type = '') {
  const target = $('message');
  target.textContent = text;
  target.className = type ? `notice ${type}` : 'notice';
}

function catalogInsurers(catalog) {
  const insurers = catalog.insurers ?? [];

  return Array.isArray(insurers)
    ? insurers
    : Object.entries(insurers).map(
        ([id, insurer]) => ({ id, ...insurer })
      );
}

function catalogPlans(insurer) {
  const plans = insurer?.plans ?? [];

  return Array.isArray(plans)
    ? plans
    : Object.entries(plans).map(
        ([id, plan]) => ({ id, ...plan })
      );
}

function appendText(parent, tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

async function initialize() {
  const auth = await requestJson('/api/auth/me');
  FmsSession.sync(auth);
  FmsSession.navigation(auth);

  if (!['Guest', 'Login'].includes(auth.accessType)) {
    location.replace('/index.html?authRequired=1');
    return;
  }

  const catalogResponse = await requestJson('/api/catalog');
  const insurers = catalogInsurers(
    catalogResponse.insuranceCatalog
  );

  const form = $('searchForm');
  $('savePrefs').hidden = auth.accessType !== 'Login';

  const strictLabel = document.createElement('label');
  const strictInsurance = document.createElement('input');

  strictInsurance.type = 'checkbox';
  strictInsurance.id = 'strictInsurance';

  strictLabel.append(
    strictInsurance,
    document.createTextNode(' Only show providers with matching published insurance information')
  );

  strictLabel.className = 'checkbox-option';
  $('advancedFilters').append(strictLabel);
  const insurerInput = $('insurerId');
  const planInput = $('planId');
  const selectedParams = new URLSearchParams(location.search);

  for (const insurer of insurers) {
    const option = document.createElement('option');
    option.value = insurer.id;
    option.textContent = insurer.name;
    insurerInput.append(option);
  }

  function updatePlans() {
    const priorValue = planInput.value;
    planInput.replaceChildren();

    const anyPlan = document.createElement('option');
    anyPlan.value = '';
    anyPlan.textContent = 'Any plan';
    planInput.append(anyPlan);

    const insurer = insurers.find(
      item => item.id === insurerInput.value
    );

    for (const plan of catalogPlans(insurer)) {
      const option = document.createElement('option');
      option.value = plan.id;
      option.textContent = plan.name;
      planInput.append(option);
    }

    planInput.disabled = !insurer;

    if (
      insurer &&
      [...planInput.options].some(
        option => option.value === priorValue
      )
    ) {
      planInput.value = priorValue;
    }
  }

  insurerInput.value = insurers.some(
    insurer => insurer.id === selectedParams.get('insurerId')
  )
    ? selectedParams.get('insurerId')
    : '';

  updatePlans();

  if (selectedParams.get('planId')) {
    planInput.value = selectedParams.get('planId');
  }

  insurerInput.addEventListener('change', () => {
    planInput.value = '';
    updatePlans();
  });

  // Restore the location entered during intake.
  let savedIntake = {};

  try {
    savedIntake = JSON.parse(
      sessionStorage.getItem('intake') || '{}'
    );
  } catch {
    savedIntake = {};
  }

  const initial = {
    ...(auth.intake || {}),
    ...savedIntake
  };

  for (const field of ['city', 'state', 'zip']) {
    $(field).value = initial[field] || '';
  }

  if (
    initial.insurerId &&
    !selectedParams.has('insurerId')
  ) {
    insurerInput.value = initial.insurerId;
    updatePlans();
    planInput.value = initial.planId || '';
  }

  let currentPage = 1;
  let latestResults = null;

  const sortLabel = document.createElement('label');
  sortLabel.textContent = 'Sort providers';

  const sortSelect = document.createElement('select');
  sortSelect.id = 'providerSort';

  for (const [value, label] of [
    ['recommended', 'Recommended'],
    ['distance', 'Nearest first'],
    ['name', 'Name A–Z'],
    ['booking', 'Booking links first']
  ]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    sortSelect.append(option);
  }

  sortLabel.append(sortSelect);
  $('sortContainer').append(sortLabel);

  function sortedResults(results) {
    const sorted = [...results];

    switch (sortSelect.value) {
      case 'distance':
        return sorted.sort((a, b) =>
          a.distanceMiles - b.distanceMiles
        );

      case 'name':
        return sorted.sort((a, b) =>
          a.name.localeCompare(b.name)
        );

      case 'booking':
        return sorted.sort((a, b) =>
          Number(b.bookingVerified === true) -
          Number(a.bookingVerified === true) ||
          a.distanceMiles - b.distanceMiles
        );

      default:
        return sorted;
    }
  }

  function readFilters() {
    try {
      return JSON.parse(
        sessionStorage.getItem('filters') || '{}'
      ) || {};
    } catch {
      return {};
    }
  }

  function saveFilters() {
    sessionStorage.setItem('filters', JSON.stringify({
      city: $('city').value,
      state: $('state').value,
      zip: $('zip').value,
      maxDistance: $('maxDistance').value,
      insurerId: insurerInput.value,
      planId: planInput.value,
      strictInsurance: strictInsurance.checked,
      sort: sortSelect.value
    }));
  }

  sortSelect.addEventListener('change', () => {
    saveFilters();
    currentPage = 1;

    if (latestResults) {
      renderResults(
        latestResults.results,
        latestResults.notice,
        latestResults.filters,
        latestResults.specialties
      );
    }
  });
  const pageSize = 12;

  function renderResults(
    results,
    notice,
    filters,
    specialties
  ) {
    const root = $('results');
    root.replaceChildren();

    if (!results.length) {
      appendText(
        root,
        'p',
        notice ||
          'No providers matched this specialty and distance.'
      );
      appendText(
        root,
        'p',
        'Try increasing your search distance or removing insurance restrictions.'
      );

      return;
    }

    const totalPages = Math.ceil(results.length / pageSize);
    currentPage = Math.min(Math.max(currentPage, 1), totalPages);

    const start = (currentPage - 1) * pageSize;
    const visible = sortedResults(results)
      .slice(start, start + pageSize);

    appendText(
      root,
      'p',
      `Showing ${start + 1}–${start + visible.length} of ${results.length} providers`
    );

    for (const provider of visible) {
      const card = document.createElement('article');
      card.className = 'provider';

      const profileHeader = document.createElement('div');
      profileHeader.className = 'provider-card-header';

      const avatar = document.createElement('div');
      avatar.className = 'provider-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.textContent = provider.name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(part => part[0].toUpperCase())
        .join('');

      const identity = document.createElement('div');
      identity.className = 'provider-identity';

      appendText(identity, 'h3', provider.name);
      appendText(identity, 'p', provider.specialty || 'Medical provider');

      profileHeader.append(avatar, identity);
      card.append(profileHeader);

      appendText(
        card,
        'p',
        [
          provider.clinic,
          [provider.location, provider.zip]
            .filter(Boolean)
            .join(' ')
        ].filter(Boolean).join(' • ')
      );

      appendText(
        card,
        'p',
        provider.phone
          ? `Phone: ${provider.phone}`
          : 'Phone unavailable'
      );

      appendText(
        card,
        'p',
        `Approx. ${provider.distanceMiles.toFixed(1)} miles from your ZIP area.`
      );

      ProviderSections.appendAcceptedInsurance(card, provider, { compact: true });

      const detailParams = new URLSearchParams({
        id: provider.id
      });

      const detailsLink = document.createElement('a');
      detailsLink.href = `/details.html?${detailParams}`;
      detailsLink.textContent = 'View provider profile';
      detailsLink.className = 'button outline';
      card.append(detailsLink);

      // Verified booking page and/or provider page; nothing when neither exists.
      ProviderSections.appendProviderLinks(card, provider, { compact: true });

      root.append(card);
    }

    if (totalPages > 1) {
      const pagination = document.createElement('div');
      pagination.className = 'button-row pagination';

      const previous = document.createElement('button');
      previous.type = 'button';
      previous.textContent = 'Previous';
      previous.disabled = currentPage === 1;

      previous.onclick = () => {
        currentPage--;
        renderResults(results, notice, filters, specialties);
        root.scrollIntoView({ behavior: 'smooth' });
      };

      const next = document.createElement('button');
      next.type = 'button';
      next.textContent = 'Next';
      next.disabled = currentPage === totalPages;

      next.onclick = () => {
        currentPage++;
        renderResults(results, notice, filters, specialties);
        root.scrollIntoView({ behavior: 'smooth' });
      };

      pagination.append(previous);
      appendText(
        pagination,
        'span',
        `Page ${currentPage} of ${totalPages}`
      );
      pagination.append(next);
      root.append(pagination);
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();

    if (form.querySelector('button[type="submit"]').disabled) return;
    if (!form.reportValidity()) return;

    let specialties = [];

    try {
      specialties = JSON.parse(
        sessionStorage.getItem('specialties') || '[]'
      );
    } catch {
      sessionStorage.removeItem('specialties');
    }

    if (
      !Array.isArray(specialties) ||
      specialties.length === 0
    ) {
      showMessage(
        'Complete symptom matching before searching for specialists.',
        'error'
      );
      return;
    }

    const button = form.querySelector(
      'button[type="submit"]'
    );

    const originalButtonText = button.textContent;
    const lockedControls = [
      ...form.querySelectorAll('input, select, button'),
      sortSelect
    ].filter(control => !control.disabled);

    const submittedFilters = {
      city: $('city').value.trim(),
      state: $('state').value.trim().toUpperCase(),
      zip: $('zip').value.trim(),
      maxDistance: $('maxDistance').value,
      insurerId: insurerInput.value,
      planId: planInput.value,
      strictInsurance: strictInsurance.checked,
      sort: sortSelect.value
    };

    for (const control of lockedControls) {
      control.disabled = true;
    }

    button.disabled = true;
    currentPage = 1;
    latestResults = null;
    button.textContent = 'Searching…';
    form.setAttribute('aria-busy', 'true');

    showMessage('Searching public provider directories. This may take a moment…');
    $('results').replaceChildren();

    const loading = document.createElement('div');
    loading.className = 'search-loading';

    for (let i = 0; i < 3; i++) {
      const skeleton = document.createElement('div');
      skeleton.className = 'skeleton-card';
      skeleton.setAttribute('aria-hidden', 'true');
      loading.append(skeleton);
    }

    $('results').append(loading);

    try {
      const filters = {
        insurerId: insurerInput.value,
        planId: planInput.value
      };

      const result = await requestJson(
        '/api/providers/search',
        {
          method: 'POST',
          body: JSON.stringify({
            city: $('city').value.trim(),
            state: $('state').value.trim().toUpperCase(),
            zip: $('zip').value.trim(),
            maxDistance: $('maxDistance').value,
            specialties,
            strictInsurance: strictInsurance.checked,
            ...filters
          })
        }
      );

      const summary = result.insuranceSummary;
      const total = result.totalResults ?? result.results.length;

      let notice = `${total} ${total === 1 ? 'provider' : 'providers'} found.`;

      if (filters.insurerId && summary) {
        if (summary.publishedMatches === 0) {
          notice += ' No published insurance matches are available for your selection.';
        } else {
          notice += ` ${summary.publishedMatches} match the published insurance listings.`;
        }

        if (summary.coverageUnconfirmed > 0) {
          notice += ` Coverage is unconfirmed for ${summary.coverageUnconfirmed} providers.`;
          notice += ' This does not mean they reject your insurance.';
        }

        notice += ' Confirm coverage with your insurer or clinic.';
      }

      showMessage(notice);

      latestResults = {
        results: result.results,
        notice: result.noResultsMessage,
        filters,
        specialties
      };

      sessionStorage.setItem(
        'filters',
        JSON.stringify(submittedFilters)
      );

      renderResults(
        result.results,
        result.noResultsMessage,
        filters,
        specialties
      );
    } catch (error) {
      $('results').replaceChildren();
      showMessage(error.message, 'error');
    } finally {
      for (const control of lockedControls) {
        control.disabled = false;
      }

      button.disabled = false;
      button.textContent = originalButtonText;
      form.removeAttribute('aria-busy');
    }
  });

  $('clearFilters').addEventListener('click', () => {
    insurerInput.value = '';
    planInput.value = '';
    strictInsurance.checked = false;
    sortSelect.value = 'recommended';
    latestResults = null;
    currentPage = 1;
    sessionStorage.removeItem('filters');
    updatePlans();
    $('results').replaceChildren();
    showMessage('');

    if (form.checkValidity()) {
      form.requestSubmit();
    }
  });

  $('savePrefs').addEventListener('click', async () => {
    try {
      await requestJson('/api/auth/preferences', {
        method: 'POST',
        body: JSON.stringify({
          insurerId: insurerInput.value,
          planId: planInput.value
        })
      });

      showMessage(
        'Insurance preferences saved. Your location is not stored in your account.'
      );
    } catch (error) {
      showMessage(error.message, 'error');
    }
  });
  // Restore filters when returning from provider details.
  const saved = readFilters();

  for (const field of ['city', 'state', 'zip', 'maxDistance']) {
    if (typeof saved[field] === 'string') {
      $(field).value = saved[field];
    }
  }

  if (typeof saved.insurerId === 'string') {
    insurerInput.value = saved.insurerId;
    updatePlans();

    if (typeof saved.planId === 'string') {
      planInput.value = saved.planId;
    }
  }

  strictInsurance.checked = saved.strictInsurance === true;

  if (['recommended', 'distance', 'name', 'booking'].includes(saved.sort)) {
    sortSelect.value = saved.sort;
  }

  // Automatically search after a completed symptom match.
  let matchedSpecialties = [];

  try {
    matchedSpecialties = JSON.parse(
      sessionStorage.getItem('specialties') || '[]'
    );
  } catch {
    sessionStorage.removeItem('specialties');
  }

  if (
    Array.isArray(matchedSpecialties) &&
    matchedSpecialties.length &&
    form.checkValidity()
  ) {
    form.requestSubmit();
  }
}

initialize().catch(
  error => showMessage(error.message, 'error')
);
