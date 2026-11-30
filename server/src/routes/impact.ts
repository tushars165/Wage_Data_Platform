import { checkEventProps, isClientEvent } from '../../../src/shared/impact/events';
import { KPI_KEYS, type ImpactResponse, type KpiKey } from '../../../src/shared/impact/types';
import { accessContext, type AccessContext } from '../access';
import { config } from '../config';
import type { Database } from '../db/client';
import { kpiBaselines } from '../db/schema';
import { ApiError } from '../errors';
import { track } from '../events';
import type { ApiRequest, Route } from '../http';
import { ALL_SCOPE, kpisFor, loadBaselines, loadEvents, loadHistory } from '../impact';
import { requireUser } from '../sessions';

const forbidden = (message: string) => new ApiError('forbidden', message, { status: 403 });
const invalid = (message: string, details?: unknown) => new ApiError('validation', message, { status: 400, details });

/**
 * Impact metrics (BF-0):
 * - POST /events: the few events only the browser knows about (payroll import used, editing time).
 * - GET /impact: KPIs for the organization or one partner, with formulas, inputs, baselines and nightly history.
 * - PUT /impact/baselines/:kpiKey: an organization admin records a "before the platform" value.
 */
export function impactRoutes(db: Database): Route[] {
  const context = async (request: ApiRequest) => accessContext(db, await requireUser(db, request));

  /** Which scopes the caller may see: organization roles see all partners; a partner admin only their own. */
  function allowedScopes(ctx: AccessContext): Array<{ id: string; name: string }> {
    if (!ctx.permissions.includes('view-impact-metrics')) throw forbidden('You do not have access to impact metrics.');
    if (ctx.user.role.startsWith('organization')) return [{ id: ALL_SCOPE, name: 'All partners' }, ...ctx.snapshot.partners.map((item) => ({ id: item.id, name: item.name }))];
    const partner = ctx.snapshot.partners.find((item) => item.id === ctx.user.partnerId);
    if (ctx.user.role === 'partner-admin' && partner) return [{ id: partner.id, name: partner.name }];
    throw forbidden('Impact metrics are available to organization and partner admins.');
  }

  return [
    {
      method: 'POST', path: '/events', rateLimit: { name: 'events', max: 120 },
      async handler(request) {
        const body = await request.json<{ event?: unknown; props?: unknown } | undefined>();
        if (!isClientEvent(body?.event)) throw invalid('Unknown or server-only event.');
        const checked = checkEventProps(body.event, body.props);
        if (!checked.ok) throw invalid('The event properties are not allowed.', { problems: checked.problems });
        if (checked.props.sample) throw invalid('Sample events come only from the seed data.');
        const ctx = await context(request);
        const reportId = String(checked.props.reportId ?? '');
        const report = ctx.snapshot.wageReports.find((item) => item.id === reportId);
        if (!report || !ctx.reportIds.has(reportId)) throw new ApiError('not-found', `wage-reports/${reportId} was not found.`, { status: 404 });
        if (checked.props.fromReportId && !ctx.reportIds.has(String(checked.props.fromReportId))) throw new ApiError('not-found', 'The report copied from was not found.', { status: 404 });
        const partnerId = ctx.snapshot.suppliers.find((item) => item.id === report.supplierId)?.partnerId;
        await track(db, body.event, { userId: ctx.user.id, partnerId, props: checked.props });
      },
    },
    {
      method: 'GET', path: '/impact',
      async handler(request): Promise<ImpactResponse> {
        const ctx = await context(request);
        const scopes = allowedScopes(ctx);
        const asked = request.query('scope');
        const scope = asked ?? scopes[0].id;
        if (!scopes.some((item) => item.id === scope)) throw forbidden('You cannot see impact metrics for that scope.');
        // `?asOf=` replays a past date; outside production only, like the cron jobs' `?today=`.
        const askedDate = request.query('asOf');
        const asOf = !config.production && askedDate && /^\d{4}-\d{2}-\d{2}$/.test(askedDate) ? askedDate : new Date().toISOString().slice(0, 10);
        const [usage, baselines, history] = await Promise.all([loadEvents(db), loadBaselines(db), loadHistory(db, scope)]);
        const visibleBaselines = baselines.filter((item) => scope === ALL_SCOPE ? !item.partnerId : !item.partnerId || item.partnerId === scope);
        return { scope, asOf, kpis: kpisFor(ctx.snapshot, usage, baselines, scope, asOf), baselines: visibleBaselines, history, scopes };
      },
    },
    {
      method: 'PUT', path: '/impact/baselines/:kpiKey',
      async handler(request) {
        const user = await requireUser(db, request);
        if (user.role !== 'organization-admin') throw forbidden('Only an organization admin can set baselines.');
        const kpiKey = request.params.kpiKey as KpiKey;
        if (!KPI_KEYS.includes(kpiKey)) throw new ApiError('not-found', `There is no KPI "${request.params.kpiKey}".`, { status: 404 });
        const body = await request.json<{ scope?: unknown; value?: unknown; source?: unknown; sample?: unknown } | undefined>();
        const scope = typeof body?.scope === 'string' ? body.scope : ALL_SCOPE;
        const ctx = await accessContext(db, user);
        if (scope !== ALL_SCOPE && !ctx.snapshot.partners.some((item) => item.id === scope)) throw invalid('Unknown partner.');
        const value = body?.value;
        const source = typeof body?.source === 'string' ? body.source.trim() : '';
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100_000) throw invalid('`value` must be a number from 0 to 100000.');
        if (source.length < 3 || source.length > 200) throw invalid('`source` must say where the value comes from (3–200 characters).');
        const row = { scope, kpiKey, value, source, sample: body?.sample === true, setBy: user.id, setAt: new Date().toISOString() };
        await db.insert(kpiBaselines).values(row).onConflictDoUpdate({ target: [kpiBaselines.scope, kpiBaselines.kpiKey], set: row });
      },
    },
  ];
}
