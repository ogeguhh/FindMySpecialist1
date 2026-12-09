
const $ = id => document.getElementById(id);

async function requestJson(url) {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json'
    }
  });

  const data = await response.json();

  if (response.status === 401 &&
      !url.startsWith('/api/auth/')) {
    FmsSession.expired();
  }

  if (!response.ok) {
    throw new Error(
      data.error || data.message || 'Request failed.'
    );
  }

  return data;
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

  const params = new URLSearchParams(location.search);
  const id = params.get('id');

  if (!id) {
    throw new Error(
      'Choose a provider from Find Specialists.'
    );
  }

  const selection = new URLSearchParams({
    insurerId: params.get('insurerId') || '',
    planId: params.get('planId') || ''
  });

  const provider = await requestJson(
    `/api/providers/${encodeURIComponent(id)}?${selection}`
  );

  const details = $('providerDetails');

  for (const [label, value] of [
    ['Name', provider.name],
    ['Specialty', provider.specialty],
    ['Clinic', provider.clinic],
    [
      'Location',
      [provider.location, provider.zip]
        .filter(Boolean)
        .join(' ')
    ],
    ['Phone', provider.phone]
  ]) {
    appendText(
      details,
      'p',
      `${label}: ${value || 'Not provided'}`
    );
  }

  // Shown only when accepted insurance has been published for this provider.
  ProviderSections.appendAcceptedInsurance($('insuranceDetails'), provider);

  // Book Online / Provider Page buttons.
  ProviderSections.appendProviderLinks(details, provider);

  const backParams = new URLSearchParams(params);
  backParams.delete('id');

  $('backToResults').href =
    `/specialists.html?${backParams}`;
}

initialize().catch(error => {
  const message = $('message');
  message.textContent = error.message;
  message.className = 'notice error';
});
