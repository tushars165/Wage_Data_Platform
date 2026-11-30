import { Navigate } from 'react-router-dom';
import { useSession } from '../providers/SessionProvider';

export function HomeRedirect() {
  const { user } = useSession();
  return <Navigate to={user ? (user.role.startsWith('supplier') ? '/supplier/dashboard' : '/admin/dashboard') : '/login'} replace />;
}
