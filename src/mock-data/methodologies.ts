import type { MethodologyVersionRecord } from '../shared/types';

/** Versions created in the app are stored in the browser. The built-in versions live in code (src/shared/methodology/registry.ts). */
export const methodologyVersions: MethodologyVersionRecord[] = [];
