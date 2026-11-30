import { ClientApp } from './client-app';

/**
 * Every page address (/login, /admin/..., /supplier/...) renders the same React app; React Router inside it picks
 * the screen. The API lives under app/api.
 */
export default function Page() {
  return <ClientApp />;
}
