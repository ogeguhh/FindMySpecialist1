const $ = id => document.getElementById(id);

async function request(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });

  const data = await response.json();

  if (response.status === 401) {
    FmsSession.clear();
    location.replace('/login.html');
    throw new Error('Please log in again.');
  }

  if (!response.ok) {
    throw new Error(data.message || 'Request failed.');
  }

  return data;
}

function showMessage(text, type = '') {
  $('message').textContent = text;
  $('message').className = type
    ? `notice ${type}`
    : 'notice';
}

function asList(value) {
  if (Array.isArray(value)) return value;

  return Object.entries(value || {}).map(
    ([id, item]) => ({ id, ...item })
  );
}

function addOption(select, value, label) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  select.append(option);
}

function clearSearchData() {
  for (const key of ['intake', 'specialties', 'filters']) {
    sessionStorage.removeItem(key);
  }
}

async function initialize() {
  const auth = await request('/api/auth/me');

  FmsSession.sync(auth);
  FmsSession.navigation(auth);

  if (auth.accessType !== 'Login') {
    location.replace('/login.html');
    return;
  }

  $('accountEmail').textContent = auth.email;
  $('accountAvatar').textContent =
    (auth.email || 'U').slice(0, 1).toUpperCase();

  const catalog = await request('/api/catalog');
  const insurers = asList(catalog.insuranceCatalog.insurers);

  const insurerSelect = $('accountInsurer');
  const planSelect = $('accountPlan');

  addOption(insurerSelect, '', 'No preferred insurer');

  for (const insurer of insurers) {
    addOption(insurerSelect, insurer.id, insurer.name);
  }

  function updatePlans(selectedPlan = '') {
    planSelect.replaceChildren();

    const insurer = insurers.find(
      item => item.id === insurerSelect.value
    );

    addOption(planSelect, '', 'Any plan');

    for (const plan of asList(insurer?.plans)) {
      addOption(planSelect, plan.id, plan.name);
    }

    planSelect.disabled = !insurer;

    if ([...planSelect.options].some(
      option => option.value === selectedPlan
    )) {
      planSelect.value = selectedPlan;
    }
  }

  insurerSelect.value = auth.preferences?.insurerId || '';

  if (!insurerSelect.value) {
    insurerSelect.value = '';
  }

  updatePlans(auth.preferences?.planId || '');

  insurerSelect.onchange = () => updatePlans();

  async function savePreferences(remove = false) {
    const controls = $('preferencesForm')
      .querySelectorAll('button');

    for (const control of controls) {
      control.disabled = true;
    }

    try {
      const result = await request('/api/auth/preferences', {
        method: 'POST',
        body: JSON.stringify({
          insurerId: remove ? '' : insurerSelect.value,
          planId: remove ? '' : planSelect.value
        })
      });

      insurerSelect.value =
        result.preferences?.insurerId || '';

      updatePlans(result.preferences?.planId || '');

      showMessage(remove
        ? 'Saved insurance preferences removed.'
        : 'Insurance preferences saved successfully.'
      );

    } catch (error) {
      showMessage(error.message, 'error');
    } finally {
      for (const control of controls) {
        control.disabled = false;
      }
    }
  }

  $('preferencesForm').onsubmit = event => {
    event.preventDefault();
    savePreferences();
  };

  $('resetPreferences').onclick = () => {
    savePreferences(true);
  };

  $('newSearch').onclick = () => {
    clearSearchData();
    location.href = '/intake.html';
  };

  $('clearSearchData').onclick = () => {
    clearSearchData();
    showMessage('Temporary search information cleared.');
  };

  $('accountLogout').onclick = async () => {
    const button = $('accountLogout');
    button.disabled = true;

    try {
      await request('/api/auth/logout', {
        method: 'POST'
      });

      FmsSession.clear();
      location.replace('/index.html');

    } catch (error) {
      showMessage(error.message, 'error');
      button.disabled = false;
    }
  };

  $('accountContent').hidden = false;
}

initialize().catch(error => {
  showMessage(error.message, 'error');
});
