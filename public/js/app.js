
const $ = id => document.getElementById(id);
const api = async (url, options = {}) => {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await response.json();
  if (response.status === 401 &&
      !url.startsWith('/api/auth/')) {
    FmsSession.expired();
  }

  if (!response.ok) throw new Error(data.message || 'Request failed.');
  return data;
};
const post = (url, body) => api(url, {
  method: 'POST',
  body: JSON.stringify(body)
});
const message = (text, type = '') => {
  const target = $('message');
  if (!target) return;
  target.textContent = text;
  target.className = type ? `notice ${type}` : 'notice';
};
const load = (key, fallback) => {
  try {
    const value = sessionStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
};
const store = (key, value) => sessionStorage.setItem(key, JSON.stringify(value));
const intakeState = () => load('intake', {});

const accessReady = (async () => {
  const current = await api('/api/auth/me');
  const hasAccess = current.accessType === 'Guest' || current.accessType === 'Login';
  const protectedPaths = new Set([
    '/intake.html',
    '/match.html',
    '/specialists.html',
    '/details.html'
  ]);

  for (const link of document.querySelectorAll('header nav a')) {
    if (!protectedPaths.has(new URL(link.href, location.href).pathname)) continue;
    link.hidden = !hasAccess;
    link.setAttribute('aria-hidden', String(!hasAccess));
    if (!hasAccess) link.removeAttribute('href');
  }

  FmsSession.sync(current);
  FmsSession.navigation(current);

  if (!hasAccess && protectedPaths.has(location.pathname)) {
    location.replace('/index.html?authRequired=1');
  }

  if (new URLSearchParams(location.search).has('authRequired')) {
    message('Continue as a guest or log in to access Symptoms, Match, Find, and Details.');
  }

  return current;
})().catch(error => {
  message(error.message, 'error');
  return null;
});

if ($('guest')) {
  const startButton = $('guest');
  startButton.disabled = true;

  accessReady.then(current => {
    if (!current) return;

    const loggedIn = current.accessType === 'Login';
    const guest = current.accessType === 'Guest';
    const active = loggedIn || guest;

    if (active) {
      startButton.textContent = 'Start a new search';

      const loginLink = document.querySelector('.hero a[href="/login.html"]');
      if (loginLink && loggedIn) {
        loginLink.href = '/account.html';
        loginLink.textContent = 'My Account';
      }

      const note = document.querySelector('.hero-note');
      if (note) {
        note.textContent = loggedIn
          ? 'You are signed in. Your saved insurance preferences are available.'
          : 'You are browsing as a guest.';
      }
    }

    startButton.disabled = false;

    startButton.onclick = async () => {
      startButton.disabled = true;

      try {
        if (!active) {
          await post('/api/auth/guest', {});
          FmsSession.clear();
        } else {
          for (const key of ['intake', 'specialties', 'filters']) {
            sessionStorage.removeItem(key);
          }
        }

        location.href = '/intake.html';
      } catch (error) {
        message(error.message, 'error');
        startButton.disabled = false;
      }
    };
  });
}

if ($('loginForm')) {
  $('loginForm').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"], button:not([type])');
    if (button) button.disabled = true;

    try {
      await post('/api/auth/login', {
        email: form.elements.email.value,
        password: form.elements.password.value
      });
      FmsSession.clear();
      location.href = '/intake.html';
    } catch (error) {
      message(error.message, 'error');
      if (button) button.disabled = false;
    }
  };
}

if ($('signupForm')) {
  $('signupForm').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"], button:not([type])');
    if (button) button.disabled = true;

    try {
      const credentials = {
        email: form.elements.email.value,
        password: form.elements.password.value
      };
      await post('/api/auth/register', credentials);
      await post('/api/auth/login', credentials);
      FmsSession.clear();
      location.href = '/intake.html';
    } catch (error) {
      message(error.message, 'error');
      if (button) button.disabled = false;
    }
  };
}

if ($('intakeForm')) {
  (async () => {
    const current = await accessReady;
    const form = $('intakeForm');
    const providerSelect = $('insuranceProvider');
    const planSelect = $('insurancePlan');
    const searchInput = $('symptomSearch');
    const choices = $('symptomChoices');
    const selected = new Set(intakeState().symptoms ?? []);

    const addOption = (select, value, label) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      select.append(option);
    };

    const catalog = await api('/api/catalog');
    addOption(providerSelect, '', 'Select a provider (optional)');
    const catalogInsurers = Array.isArray(catalog.insuranceCatalog.insurers)
      ? catalog.insuranceCatalog.insurers
      : Object.entries(catalog.insuranceCatalog.insurers).map(([id, insurer]) => ({
        id,
        ...insurer
      }));
    for (const insurer of catalogInsurers) {
      addOption(providerSelect, insurer.id, insurer.name);
    }
    const previous = { ...(current?.preferences ?? {}), ...intakeState() };
    providerSelect.value = previous.insurerId ?? previous.insuranceProviderId ?? '';

    const updatePlans = (planId = '') => {
      planSelect.replaceChildren();
      const insurer = catalogInsurers.find(item => item.id === providerSelect.value);
      const plans = insurer?.plans ?? [];
      const planList = Array.isArray(plans)
        ? plans
        : Object.entries(plans).map(([id, plan]) => ({ id, ...plan }));
      addOption(planSelect, '', 'Any plan');
      for (const plan of planList) {
        addOption(planSelect, plan.id, plan.name);
      }
      planSelect.disabled = !insurer;
      planSelect.value = planId;
    };
    providerSelect.onchange = () => {
      planSelect.value = '';
      updatePlans();
    };
    updatePlans(previous.planId ?? previous.insurancePlanId ?? '');

    for (const field of ['city', 'state', 'zip']) {
      $(field).value = previous[field] ?? '';
    }
    $('age').value = previous.age ?? '';

    const renderSymptoms = async () => {
      const { symptoms } = await api(
        `/api/symptoms?q=${encodeURIComponent(searchInput.value.trim())}`
      );
      choices.replaceChildren();
      for (const symptom of symptoms) {
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = symptom;
        checkbox.checked = selected.has(symptom);
        checkbox.disabled = !checkbox.checked && selected.size >= 3;
        checkbox.onchange = () => {
          if (checkbox.checked) selected.add(symptom);
          else selected.delete(symptom);
          $('selectedCount').textContent = `${selected.size} of 3 selected`;
          renderSymptoms().catch(error => message(error.message, 'error'));
        };
        label.append(checkbox, document.createTextNode(symptom));
        choices.append(label);
      }
      $('selectedCount').textContent = `${selected.size} of 3 selected`;
    };

    searchInput.oninput = () => {
      renderSymptoms().catch(error => message(error.message, 'error'));
    };
    await renderSymptoms();

    form.onsubmit = async event => {
      event.preventDefault();
      const intake = {
        city: $('city').value.trim(),
        state: $('state').value.trim().toUpperCase(),
        zip: $('zip').value.trim(),
        age: Number($('age').value),
        insurerId: providerSelect.value,
        planId: planSelect.value,
        symptoms: [...selected]
      };

      try {
        sessionStorage.removeItem('specialties');
        sessionStorage.removeItem('intake');
        sessionStorage.removeItem('filters');

        const result = await post('/api/intake/symptoms', intake);
        if (!result.valid) {
          message(result.message, result.status === 'Urgent' ? 'urgent' : 'error');
          return;
        }

        store('intake', result.intake);
        location.href = '/match.html';
      } catch (error) {
        message(error.message, 'error');
      }
    };
  })().catch(error => message(error.message, 'error'));
}

if ($('matchPage')) {
  $('findSpecialistsBtn').disabled = true;

  $('backToIntake').onclick = () => {
    location.href = '/intake.html';
  };

  (async () => {
    const current = await accessReady;

    if (!current ||
        !['Guest', 'Login'].includes(current.accessType)) {
      return;
    }

    const state = intakeState();

    if (!Array.isArray(state?.symptoms) ||
        state.symptoms.length === 0) {
      sessionStorage.removeItem('specialties');
      $('matchSummary').textContent =
        'Complete symptom intake before viewing specialty recommendations.';
      return;
    }
    const result = await post('/api/match', {
      symptoms: state.symptoms ?? []
    });
    $('matchSummary').textContent = result.message || result.matchStatus;
    const matches = $('matches');
    matches.replaceChildren();

    for (const specialty of result.specialties ?? []) {
      const item = document.createElement('p');
      item.textContent = specialty;
      matches.append(item);
    }
    store('specialties', result.specialties ?? []);

    $('backToIntake').onclick = () => {
      location.href = '/intake.html';
    };
    $('findSpecialistsBtn').disabled = !result.valid ||
      result.status === 'Urgent';

    $('findSpecialistsBtn').onclick = () => {
      location.href = '/specialists.html';
    };
  })().catch(error => message(error.message, 'error'));
}
