window.FmsSession = (() => {
  const keys = ['intake', 'specialties', 'filters', 'fmsSessionId'];

  function clear() {
    for (const key of keys) {
      sessionStorage.removeItem(key);
    }
  }

  function sync(auth) {
    const id = auth?.sessionId;

    if (!id || sessionStorage.getItem('fmsSessionId') !== id) {
      clear();
    }

    if (id) {
      sessionStorage.setItem('fmsSessionId', id);
    }
  }

  function expired() {
    clear();
    location.replace('/index.html?authRequired=1');
  }

  function navigation(auth) {
    const nav = document.querySelector('header nav');
    if (!nav) return;

    const loggedIn = auth.accessType === 'Login';
    const guest = auth.accessType === 'Guest';
    const active = loggedIn || guest;

    for (const link of nav.querySelectorAll('a')) {
      const route = new URL(link.href, location.href).pathname;

      if (['/login.html', '/signup.html'].includes(route)) {
        link.hidden = loggedIn;
      }

      if (['/intake.html', '/match.html',
           '/specialists.html', '/details.html'].includes(route)) {
        link.hidden = !active;
      }
    }

    if (!active || document.getElementById('sessionLogout')) return;

    const status = document.createElement('span');
    status.textContent = loggedIn
      ? 'Signed in: ' + auth.email
      : 'Guest session';
    status.style.marginLeft = '12px';
    nav.append(status);

    const logout = document.createElement('button');
    logout.id = 'sessionLogout';
    logout.type = 'button';
    logout.textContent = loggedIn ? 'Log Out' : 'End Guest Session';
    logout.style.marginLeft = '12px';

    logout.onclick = async () => {
      logout.disabled = true;

      try {
        const response = await fetch('/api/auth/logout', {
          method: 'POST'
        });

        if (!response.ok) throw new Error('Logout failed.');

        clear();
        location.replace('/index.html');
      } catch (error) {
        alert(error.message);
        logout.disabled = false;
      }
    };

    nav.append(logout);
  }

  return { clear, sync, expired, navigation };
})();
