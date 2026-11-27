import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { buyerNotificationsQuery } from '@/features/buyer/notifications-queries';
import { useNotificationsActive } from '@/features/buyer/use-notifications-active';
import type { BuyerSession } from '@/features/buyer/session';

export function BuyerNotificationEntry({ session, onOpen }: { session: BuyerSession; onOpen: () => void }) {
  const active = useNotificationsActive(session);
  const query = useQuery({ ...buyerNotificationsQuery(session), enabled: active });
  return <Button variant="outline" label={query.data && !query.isError ? `Notifications · ${query.data.unreadCount} unread` : 'Notifications'} onPress={onOpen} />;
}
