import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { ACCOUNTS, PASSWORD, startApp } from './helpers';

describe('sign-in, sessions and passwords', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  before(async () => { t = await startApp(); });
  after(async () => { await t.close(); });

  it('signs in with a hashed password and sets an httpOnly session cookie', async () => {
    const response = await t.call({ method: 'POST', url: '/api/v1/auth/login', body: { email: ' Org.Admin@Example.demo ', password: PASSWORD } });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().user.id, 'user-org-admin');
    assert.equal('token' in response.json(), false, 'no token in the body');
    assert.equal('passwordHash' in response.json().user, false, 'hash never leaves the server');
    const cookie = String(response.headers['set-cookie']);
    assert.match(cookie, /wp_session=/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Path=\/api/);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const wrong = await t.call({ method: 'POST', url: '/api/v1/auth/login', body: { email: ACCOUNTS.orgAdmin, password: 'Wrong12345' } });
    const unknown = await t.call({ method: 'POST', url: '/api/v1/auth/login', body: { email: 'nobody@example.demo', password: PASSWORD } });
    assert.equal(wrong.statusCode, 401);
    assert.equal(wrong.body, unknown.body);
    assert.equal(wrong.json().code, 'invalid-credentials');
  });

  it('reports the signed-in user and ends the session at sign-out', async () => {
    const cookie = await t.login(ACCOUNTS.partnerAdmin);
    assert.equal((await t.call({ url: '/api/v1/auth/me', cookie })).json().id, 'user-partner-admin');
    assert.equal((await t.call({ method: 'POST', url: '/api/v1/auth/logout', cookie })).statusCode, 204);
    assert.equal((await t.call({ url: '/api/v1/auth/me', cookie })).statusCode, 401);
  });

  it('rejects state-changing requests without the CSRF header', async () => {
    const cookie = await t.login(ACCOUNTS.orgAdmin);
    const response = await t.call({ method: 'POST', url: '/api/v1/auth/logout', cookie, csrf: false });
    assert.equal(response.statusCode, 403);
    assert.match(response.json().message, /x-wage-platform/);
    assert.equal((await t.call({ url: '/api/v1/auth/me', cookie })).statusCode, 200, 'session still valid');
  });

  it('resets a password through an emailed one-time link', async () => {
    t.mails.length = 0;
    const unknown = await t.call({ method: 'POST', url: '/api/v1/auth/forgot-password', body: { email: 'nobody@example.demo' } });
    assert.equal(unknown.statusCode, 204);
    assert.equal(t.mails.length, 0, 'no email for unknown addresses, same 204 answer');

    const oldCookie = await t.login(ACCOUNTS.supplierUser);
    assert.equal((await t.call({ method: 'POST', url: '/api/v1/auth/forgot-password', body: { email: ACCOUNTS.supplierUser } })).statusCode, 204);
    assert.equal(t.mails.length, 1);
    const token = /reset-password\?token=([A-Za-z0-9_-]+)/.exec(t.mails[0].text)?.[1];
    assert.ok(token, 'link in the email');

    const info = await t.call({ url: `/api/v1/auth/password-token?token=${token}` });
    assert.deepEqual(info.json(), { purpose: 'reset', email: ACCOUNTS.supplierUser, name: 'Ana Costa', role: 'supplier-user' });

    const weak = await t.call({ method: 'POST', url: '/api/v1/auth/set-password', body: { token, password: 'short' } });
    assert.equal(weak.statusCode, 400);
    assert.equal((await t.call({ method: 'POST', url: '/api/v1/auth/set-password', body: { token, password: 'NewSecret42' } })).statusCode, 204);
    assert.equal((await t.call({ method: 'POST', url: '/api/v1/auth/set-password', body: { token, password: 'Another42x' } })).statusCode, 404, 'link works once');

    assert.equal((await t.call({ url: '/api/v1/auth/me', cookie: oldCookie })).statusCode, 401, 'old sessions end');
    assert.equal((await t.call({ method: 'POST', url: '/api/v1/auth/login', body: { email: ACCOUNTS.supplierUser, password: PASSWORD } })).statusCode, 401, 'old password no longer works');
    await t.login(ACCOUNTS.supplierUser, 'NewSecret42');
  });

  it('invites a new user, who sets a password and signs in', async () => {
    t.mails.length = 0;
    const cookie = await t.login(ACCOUNTS.orgAdmin);
    const created = await t.call({ method: 'PUT', url: '/api/v1/users/user-demo-900', cookie, body: { id: 'user-demo-900', name: 'Ivy Invite', email: 'ivy@example.demo', role: 'supplier-user', supplierId: 'sup-001', permittedFacilityIds: ['fac-001'], active: true } });
    assert.equal(created.statusCode, 200, created.body);
    assert.equal((await t.call({ method: 'POST', url: '/api/v1/auth/login', body: { email: 'ivy@example.demo', password: PASSWORD } })).statusCode, 401, 'no password before accepting');
    const token = /accept-invite\?token=([A-Za-z0-9_-]+)/.exec(t.mails[0]?.text ?? '')?.[1];
    assert.ok(token, 'invitation email sent');
    assert.equal((await t.call({ url: `/api/v1/auth/password-token?token=${token}` })).json().purpose, 'invite');
    assert.equal((await t.call({ method: 'POST', url: '/api/v1/auth/set-password', body: { token, password: 'Welcome2026' } })).statusCode, 204);
    await t.login('ivy@example.demo', 'Welcome2026');
  });

  it('limits sign-in attempts per client', async () => {
    let last = 0;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      last = (await t.call({ method: 'POST', url: '/api/v1/auth/login', body: { email: 'flood@example.demo', password: 'Wrong12345' }, remoteAddress: '10.9.9.9' })).statusCode;
    }
    assert.equal(last, 429);
  });

  it('lets a user change their own name, but nothing else, without manage-users', async () => {
    const cookie = await t.login(ACCOUNTS.orgSupport);
    const before = (await t.call({ url: '/api/v1/auth/me', cookie })).json();
    const renamed = await t.call({ method: 'PUT', url: '/api/v1/auth/me', cookie, body: { name: '  Ana C. Costa ' } });
    assert.equal(renamed.statusCode, 200);
    assert.equal(renamed.json().name, 'Ana C. Costa');
    assert.equal(renamed.json().role, before.role);
    assert.equal('passwordHash' in renamed.json(), false);
    assert.equal((await t.call({ url: '/api/v1/auth/me', cookie })).json().name, 'Ana C. Costa');
    const logs = await t.list(cookie, 'activity-logs');
    assert.ok(logs.some((row) => row.action === 'profile-updated' && row.actorId === before.id), 'logged');

    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/auth/me', cookie, body: { name: '   ' } })).statusCode, 400);
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/auth/me', cookie, body: { name: 'X', role: 'organization-admin' } })).statusCode, 400, 'role is not editable here');
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/auth/me', body: { name: 'Nobody' } })).statusCode, 401);
    await t.call({ method: 'PUT', url: '/api/v1/auth/me', cookie, body: { name: before.name } });
  });

  it('changes a password with the current one and signs out the other sessions only', async () => {
    const here = await t.login(ACCOUNTS.supplierAdmin);
    const elsewhere = await t.login(ACCOUNTS.supplierAdmin);
    const wrong = await t.call({ method: 'POST', url: '/api/v1/auth/change-password', cookie: here, body: { currentPassword: 'Wrong12345', newPassword: 'Fresh5678' } });
    assert.equal(wrong.statusCode, 401);
    assert.equal(wrong.json().code, 'invalid-credentials');
    assert.equal((await t.call({ url: '/api/v1/auth/me', cookie: here })).statusCode, 200, 'a wrong current password does not end the session');
    const weak = await t.call({ method: 'POST', url: '/api/v1/auth/change-password', cookie: here, body: { currentPassword: PASSWORD, newPassword: 'short' } });
    assert.equal(weak.statusCode, 400);
    const same = await t.call({ method: 'POST', url: '/api/v1/auth/change-password', cookie: here, body: { currentPassword: PASSWORD, newPassword: PASSWORD } });
    assert.equal(same.statusCode, 400);

    const ok = await t.call({ method: 'POST', url: '/api/v1/auth/change-password', cookie: here, body: { currentPassword: PASSWORD, newPassword: 'Fresh5678' } });
    assert.equal(ok.statusCode, 204);
    assert.equal((await t.call({ url: '/api/v1/auth/me', cookie: here })).statusCode, 200, 'this session stays');
    assert.equal((await t.call({ url: '/api/v1/auth/me', cookie: elsewhere })).statusCode, 401, 'other sessions end');
    await t.login(ACCOUNTS.supplierAdmin, 'Fresh5678');
    assert.equal((await t.call({ method: 'POST', url: '/api/v1/auth/change-password', cookie: here, body: { currentPassword: 'Fresh5678', newPassword: PASSWORD } })).statusCode, 204);
  });
});
