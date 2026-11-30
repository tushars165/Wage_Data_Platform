import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { ACCOUNTS, startApp } from './helpers';

const pdf = Buffer.from('%PDF-1.4\n% test document\n');
const record = (id: string, reportId: string) => ({ id, reportId, category: 'payroll', fileName: 'payroll summary.pdf', mimeType: 'application/pdf', sizeBytes: pdf.length, addedAt: '2026-11-01T10:00:00.000Z' });

describe('supporting-document files', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  before(async () => { t = await startApp(); });
  after(async () => { await t.close(); });

  it('uploads after the record, checks type and size, and serves it to people in scope', async () => {
    const supplier = await t.login(ACCOUNTS.supplierAdmin);
    const upload = (id: string, body: Buffer, type = 'application/pdf') => t.call({ method: 'PUT', url: `/api/v1/supporting-documents/${id}/file`, cookie: supplier, raw: body, headers: { 'content-type': type } });

    assert.equal((await upload('doc-new', pdf)).statusCode, 404, 'record first');
    // The report for assign-002 is not saved yet; documents can still be attached to it.
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/supporting-documents/doc-new', cookie: supplier, body: record('doc-new', 'report-assign-002') })).statusCode, 200);
    assert.equal((await upload('doc-new', pdf, 'image/png')).statusCode, 400, 'type must match');
    assert.equal((await upload('doc-new', Buffer.concat([pdf, pdf]))).statusCode, 400, 'size must match');
    assert.equal((await upload('doc-new', pdf)).statusCode, 204);

    const download = await t.call({ url: '/api/v1/supporting-documents/doc-new/file', cookie: supplier });
    assert.equal(download.statusCode, 200);
    assert.equal(download.headers['content-type'], 'application/pdf');
    assert.match(String(download.headers['content-disposition']), /inline; filename\*=UTF-8''payroll%20summary\.pdf/);
    assert.match(String(download.headers['content-security-policy']), /sandbox/);
    assert.deepEqual(download.rawPayload, pdf);

    const admin = await t.login(ACCOUNTS.orgAdmin);
    assert.equal((await t.call({ url: '/api/v1/supporting-documents/doc-new/file', cookie: admin })).statusCode, 200, 'admins in scope can open it');
    const supplierUser = await t.login(ACCOUNTS.supplierUser);
    assert.equal((await t.call({ url: '/api/v1/supporting-documents/doc-new/file', cookie: supplierUser })).statusCode, 404, 'fac-002 is outside this user\'s facilities');
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/supporting-documents/doc-new/file', cookie: admin, raw: pdf, headers: { 'content-type': 'application/pdf' } })).statusCode, 403, 'only the supplier uploads');

    assert.equal((await t.call({ method: 'DELETE', url: '/api/v1/supporting-documents/doc-new', cookie: supplier })).statusCode, 204);
    assert.equal((await t.call({ url: '/api/v1/supporting-documents/doc-new/file', cookie: supplier })).statusCode, 404, 'file deleted with its record');
  });

  it('refuses documents for submitted reports and files over the size limit', async () => {
    const supplier = await t.login(ACCOUNTS.supplierAdmin);
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/supporting-documents/doc-late', cookie: supplier, body: record('doc-late', 'report-001') })).statusCode, 409);
    const big = Buffer.alloc(10 * 1024 * 1024 + 1);
    const response = await t.call({ method: 'PUT', url: '/api/v1/supporting-documents/doc-001/file', cookie: supplier, raw: big, headers: { 'content-type': 'application/pdf' } });
    assert.equal(response.statusCode, 413);
  });
});
