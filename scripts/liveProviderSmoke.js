const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');

const Application = require('../src/Application');

async function main() {
  const app = new Application().app;
  const server = app.listen(0, '127.0.0.1');

  try {
    if (!server.listening) {
      await new Promise(resolve =>
        server.once('listening', resolve)
      );
    }

    const base = `http://127.0.0.1:${server.address().port}`;

    let cookie = '';

    async function request(path, body) {
      const response = await fetch(`${base}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cookie ? { Cookie: cookie } : {})
        },
        ...(body === undefined
          ? {}
          : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(120000)
      });

      const cookies = response.headers.getSetCookie();

      if (cookies.length) {
        cookie = cookies
          .map(value => value.split(';')[0])
          .join('; ');
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          `${response.status}: ${data.error || data.message}`
        );
      }

      return data;
    }

    await request('/api/health');
    await request('/api/auth/guest', {});

    console.log('\nGuest session established.');

    const specialties = Object.keys(
      require('../src/data/specialtyTaxonomy.json')
    );

    const report = [];
    let selectedProvider = null;

    for (const specialty of specialties) {
      const start = performance.now();

      try {
        const data = await request('/api/providers/search', {
          city: 'Minneapolis',
          state: 'MN',
          zip: '55401',
          maxDistance: 25,
          specialties: [specialty],
          insurerId: '',
          planId: '',
          strictInsurance: false
        });

        assert.ok(Array.isArray(data.results));

        assert.equal(
          data.totalResults,
          data.results.length
        );

        assert.equal(
          new Set(data.results.map(p => p.id)).size,
          data.results.length
        );

        for (const provider of data.results) {
          assert.ok(provider.id);
          assert.ok(provider.name);
          assert.equal(provider.state, 'MN');
          assert.ok(Number.isFinite(provider.distanceMiles));
          assert.ok(provider.distanceMiles <= 25);
        }

        if (!selectedProvider && data.results.length) {
          selectedProvider = data.results[0];
        }

        report.push({
          specialty,
          providers: data.results.length,
          bookingLinks: data.results.filter(
            p => p.bookingVerified
          ).length,
          seconds: ((performance.now() - start) / 1000).toFixed(2),
          status: data.results.length ? 'PASS' : 'EMPTY'
        });

      } catch (error) {
        report.push({
          specialty,
          providers: 0,
          bookingLinks: 0,
          seconds: ((performance.now() - start) / 1000).toFixed(2),
          status: error.message
        });
      }
    }

    console.log('\n===== LIVE PROVIDER SEARCH =====');
    console.table(report);

    if (selectedProvider) {
      const profile = await request(
        `/api/providers/${encodeURIComponent(selectedProvider.id)}`
      );

      assert.equal(profile.id, selectedProvider.id);

      console.log('\n===== LIVE PROVIDER PROFILE =====');

      console.table([{
        name: profile.name,
        specialty: profile.specialty,
        location: profile.location,
        phoneAvailable: Boolean(profile.phone),
        bookingVerified: profile.bookingVerified,
        websiteVerified: profile.providerVerified,
        insuranceStatus: profile.insuranceStatus
      }]);
    }

    const passed = report.filter(
      row => row.status === 'PASS'
    ).length;

    console.log(
      `\nLive specialty searches passed: ${passed}/${specialties.length}`
    );

    if (passed !== specialties.length || !selectedProvider) {
      process.exitCode = 1;
    }

  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
