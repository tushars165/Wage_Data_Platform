import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { ACCOUNTS, startApp } from './helpers';

const ids = (rows: Array<{ id: string }>) => rows.map((row) => row.id).sort();

describe('who can see and change what', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  before(async () => { t = await startApp(); });
  after(async () => { await t.close(); });

  it('supplier users see only their own supplier and permitted facilities', async () => {
    const user = await t.login(ACCOUNTS.supplierUser);
    assert.deepEqual(ids(await t.list(user, 'suppliers')), ['sup-001']);
    assert.deepEqual(ids(await t.list(user, 'facilities')), ['fac-001']);
    const reports = await t.list(user, 'wage-reports');
    assert.ok(reports.length > 0 && reports.every((report) => report.facilityId === 'fac-001'));
    assert.equal((await t.call({ url: '/api/v1/wage-reports/report-002', cookie: user })).statusCode, 404, "another supplier's report is invisible");

    const snapshot = (await t.call({ url: '/api/v1/records', cookie: user })).json();
    assert.deepEqual(ids(snapshot.records.facilities), ['fac-001'], 'the one-request load applies the same rules');
    assert.equal(Object.keys(snapshot.records).length, 15);
    assert.deepEqual(snapshot.rolePermissions, {});

    const admin = await t.login(ACCOUNTS.supplierAdmin);
    assert.deepEqual(ids(await t.list(admin, 'facilities')), ['fac-001', 'fac-002', 'fac-003', 'fac-004']);
    const users = await t.list(admin, 'users');
    assert.ok(users.every((row) => row.id === 'user-supplier-admin' || row.supplierId === 'sup-001'), 'only own supplier\'s users');
  });

  it('partner admins see only their partner\'s suppliers; organization support only permitted facilities', async () => {
    const partner = await t.login(ACCOUNTS.partnerAdmin);
    const suppliers = await t.list(partner, 'suppliers');
    assert.ok(suppliers.length > 0 && suppliers.every((row) => row.partnerId === 'partner-001'));
    const support = await t.login(ACCOUNTS.orgSupport);
    assert.deepEqual(ids(await t.list(support, 'facilities')), ['fac-001', 'fac-005', 'fac-009']);
  });

  it('enforces permissions and scope on writes', async () => {
    const supplier = await t.login(ACCOUNTS.supplierAdmin);
    const probe = { id: 'sup-900', partnerId: 'partner-001', organizationId: 'org-001', name: 'Probe', country: 'Portugal', operatingModel: 'partner-managed', status: 'active' };
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/suppliers/sup-900', cookie: supplier, body: probe })).statusCode, 403, 'suppliers cannot manage suppliers');

    const partner = await t.login(ACCOUNTS.partnerAdmin);
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/suppliers/sup-900', cookie: partner, body: { ...probe, partnerId: 'partner-002' } })).statusCode, 403, 'not for another partner');
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/suppliers/sup-900', cookie: partner, body: probe })).statusCode, 200, 'own partner is fine');
    const escalate = await t.call({ method: 'PUT', url: '/api/v1/users/user-demo-901', cookie: partner, body: { id: 'user-demo-901', name: 'Escalate', email: 'esc@example.demo', role: 'organization-admin', organizationId: 'org-001', permittedFacilityIds: [] } });
    assert.equal(escalate.statusCode, 403, 'partner admins cannot create organization admins');
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/regional-benchmarks/bench-x', cookie: partner, body: { id: 'bench-x', country: 'Portugal', region: '', currency: 'EUR', monthlyLivingWage: 1, effectiveFrom: '2026-01-01', effectiveTo: null, source: 'x', illustrative: true } })).statusCode, 403, 'no manage-benchmarks');
  });

  it('role permissions are changed by organization admins only, and enforced at once', async () => {
    const partner = await t.login(ACCOUNTS.partnerAdmin);
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/role-permissions/partner-admin', cookie: partner, body: { permissions: ['manage-benchmarks'] } })).statusCode, 403);

    const admin = await t.login(ACCOUNTS.orgAdmin);
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/role-permissions/organization-admin', cookie: admin, body: { permissions: ['view-reports'] } })).statusCode, 409, 'cannot lock itself out');
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/role-permissions/partner-admin', cookie: admin, body: { permissions: ['view-reports'] } })).statusCode, 204);
    assert.deepEqual((await t.call({ url: '/api/v1/role-permissions', cookie: partner })).json(), { 'partner-admin': ['view-reports'] });
    const probe = { id: 'sup-901', partnerId: 'partner-001', organizationId: 'org-001', name: 'Probe 2', country: 'Portugal', operatingModel: 'partner-managed', status: 'active' };
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/suppliers/sup-901', cookie: partner, body: probe })).statusCode, 403, 'removed permission applies');
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/role-permissions/partner-admin', cookie: admin, body: { permissions: null } })).statusCode, 204);
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/suppliers/sup-901', cookie: partner, body: probe })).statusCode, 200, 'default restored');
  });

  it('demo reset restores the data and keeps the caller signed in', async () => {
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const other = await t.login(ACCOUNTS.supplierUser);
    assert.equal((await t.call({ method: 'POST', url: '/api/v1/demo/reset', cookie: admin })).statusCode, 204);
    assert.equal((await t.call({ url: '/api/v1/auth/me', cookie: admin })).statusCode, 200);
    assert.equal((await t.call({ url: '/api/v1/auth/me', cookie: other })).statusCode, 401);
    assert.equal((await t.call({ url: '/api/v1/suppliers/sup-900', cookie: admin })).statusCode, 404);
  });
});
