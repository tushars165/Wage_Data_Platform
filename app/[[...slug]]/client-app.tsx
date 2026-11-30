'use client';

import dynamic from 'next/dynamic';

/** The app reads browser storage and the URL as it starts, so it renders in the browser only. */
const App = dynamic(() => import('../../src/app/Root'), { ssr: false });

export function ClientApp() {
  return <App />;
}
