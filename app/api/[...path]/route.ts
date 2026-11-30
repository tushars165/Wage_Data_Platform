import { MissingDatabaseError, getApi } from '../../../server/src/runtime';

/** Every /api request goes to the API in server/src (api.ts lists the routes). */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handle(request: Request): Promise<Response> {
  try {
    return await (await getApi())(request);
  } catch (error) {
    // The API could not start (no database setting, or the database is unreachable): answer in the contract's error format.
    console.error(JSON.stringify({ msg: 'API failed to start', error: error instanceof Error ? error.message : String(error) }));
    const message = error instanceof MissingDatabaseError ? error.message : 'The service cannot reach its database right now. Try again in a moment.';
    return Response.json({ code: 'server', message }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
