import { Navigate, Outlet } from 'react-router-dom';
import { useSession } from '../providers/SessionProvider';

export function RequirePortal({ portal }: { portal: 'supplier' | 'admin' }) {
  const { user } = useSession();
  const isSupplier = user?.role.startsWith('supplier') ?? false;
  return isSupplier === (portal === 'supplier') ? <Outlet /> : <Navigate to={isSupplier ? '/supplier/dashboard' : '/admin/dashboard'} replace />;
}
