// Shared rendering for the results cards (specialists.js) and the details page (details.js).
// Load this file before either page script.
(function () {
  function safeHttpsUrl(url) {
    if (typeof url !== 'string') return null;
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' &&
        !parsed.username &&
        !parsed.password &&
        !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
        ? parsed.href : null;
    } catch {
      return null;
    }
  }

  function verifiedUrl(url, verified) {
    return verified === true ? safeHttpsUrl(url) : null;
  }

  function el(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function externalLink(url, text, className) {
    const link = el('a', className, text);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', `${text} (opens in a new tab)`);
    return link;
  }

  // "Accepted Insurance" section. Nothing is added when the provider has no
  // published accepted insurance, so viewers only see it when it is listed.
  function appendAcceptedInsurance(parent, provider, { compact = false } = {}) {
    const insurers = (provider.acceptedInsurance ?? []).filter(
      group => group && group.insurer
    );
    const notes = (provider.insuranceNotes ?? []).filter(note => note && note.text);
    if (!insurers.length && !notes.length) {
      const section = el('section', 'accepted-insurance');
      section.append(el('strong', null, 'Insurance Information'));
      section.append(el(
        'p',
        'muted',
        provider.insuranceStatus === 'Listed as out of network'
          ? 'Published information lists this selection as out of network.'
          : 'Coverage information unavailable. Confirm with your insurer.'
      ));
      parent.append(section);
      return section;
    }

    const section = el('section', 'accepted-insurance' + (compact ? ' compact' : ''));
    section.append(el(compact ? 'strong' : 'h3', null, 'Published Insurance Information'));

    // If every insurer was checked against the same page, show that source once.
    const allSources = insurers.flatMap(group => group.sources ?? []);
    const uniqueUrls = [...new Set(allSources.map(item => item.url))];
    const sharedSource = uniqueUrls.length === 1 ? allSources[0] : null;

    if (insurers.length) {
      const list = el('ul');
      for (const group of insurers) {
        const item = el('li');
        item.append(el('span', 'insurer', group.insurer));
        item.append(el(
          'span',
          'plans',
          group.plans?.length ? group.plans.join(', ') : 'Insurer listed (exact plans not verified)'
        ));

        if (!compact && !sharedSource) {
          for (const source of group.sources ?? []) {
            const url = safeHttpsUrl(source.url);
            if (!url) continue;
            const meta = el('span', 'source');
            meta.append(externalLink(
              url,
              source.type === 'provider' ? 'Provider page' : 'Clinic page'
            ));
            if (source.dateChecked) {
              meta.append(document.createTextNode(` · checked ${source.dateChecked}`));
            }
            item.append(meta);
          }
        }
        list.append(item);
      }
      section.append(list);
    }

    if (!compact && sharedSource && safeHttpsUrl(sharedSource.url)) {
      const meta = el('p', 'source');
      meta.append(document.createTextNode('Source: '));
      meta.append(externalLink(
        safeHttpsUrl(sharedSource.url),
        sharedSource.type === 'provider' ? 'Provider page' : 'Clinic page'
      ));
      if (sharedSource.dateChecked) {
        meta.append(document.createTextNode(` · checked ${sharedSource.dateChecked}`));
      }
      section.append(meta);
    }

    for (const note of notes) {
      const p = el('p', 'insurance-note', note.text);
      const url = safeHttpsUrl(note.url);
      if (url && !compact) {
        p.append(document.createTextNode(' · '));
        p.append(externalLink(url, 'Source'));
      }
      section.append(p);
    }

    // Only meaningful when the visitor filtered by an insurer.
    if (provider.insuranceStatus === 'Insurance information unavailable') {
      section.append(el(
        'p',
        'muted insurance-status',
        'Coverage for your selection is unconfirmed. Confirm with your insurer.'
      ));
    } else if (provider.insuranceStatus &&
        /plan|insurer|network/i.test(provider.insuranceStatus)) {
      section.append(el('p', 'muted insurance-status', provider.insuranceStatus));
    }

    if (!compact) {
      section.append(el(
        'p',
        'muted',
        'Listings come from the provider\'s or clinic\'s own website and do not guarantee coverage. Confirm with your insurer.'
      ));
    }

    parent.append(section);
    return section;
  }

  // "Book Online" (verified booking page) and "Provider Page" (verified profile)
  // buttons. Both open the provider's own site in a new tab.
  function appendProviderLinks(parent, provider, { compact = false } = {}) {
    const booking = verifiedUrl(provider.bookingUrl, provider.bookingVerified);
    const profile = verifiedUrl(provider.providerUrl, provider.providerVerified);

    const wrap = el('div', 'provider-links' + (compact ? ' compact' : ''));

    if (booking) wrap.append(externalLink(booking, 'Book Online', 'button book-online'));
    if (profile && profile !== booking) {
      wrap.append(externalLink(
        profile,
        provider.providerPageType === 'provider'
          ? 'Provider Profile' : 'Clinic Website',
        'button secondary-link'
      ));
    }

    const phone = String(provider.phone || '').replace(/[^0-9]/g, '');

    if (phone.length === 10 ||
        (phone.length === 11 && phone.startsWith('1'))) {
      const call = el('a', 'button secondary-link', 'Call Office');
      call.href = 'tel:+' + (phone.length === 10 ? '1' : '') + phone;
      wrap.append(call);
    }

    if (!booking && !profile) {
      if (compact && !wrap.children.length) return null;
      wrap.append(el(
        'p',
        'muted',
        wrap.querySelector('a[href^="tel:"]')
          ? 'No verified online booking link. Call the office to ask about appointments.'
          : 'No verified online booking link or usable office phone number is available.'
      ));
    } else if (!compact) {
      wrap.append(el(
        'p',
        'muted',
        booking
          ? 'You will book on the provider\'s own website. FindMySpecialist does not schedule appointments.'
          : 'No verified online booking page yet. The provider page may list how to book.'
      ));
    }

    parent.append(wrap);
    return wrap;
  }

  window.ProviderSections = { appendAcceptedInsurance, appendProviderLinks };
})();
