import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Native or WebAssembly database drivers: load them from node_modules instead of bundling them.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  poweredByHeader: false,
  // Local development data (embedded database, emailed links) must never be bundled into a deployment.
  outputFileTracingExcludes: { '*': ['server/.data/**', 'server/test/**'] },
  async headers() {
    return [{
      source: '/((?!api/).*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    }];
  },
};

export default nextConfig;
