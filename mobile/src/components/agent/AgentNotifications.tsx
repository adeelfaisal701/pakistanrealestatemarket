import { useRouter } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { agentApi } from '@/features/agent/api';
import { useAgentAction, useAgentRead } from '@/features/agent/hooks';
import { isCurrentAgentSession } from '@/features/agent/session';
import { useSession } from '@/features/auth/session-store';
import { parsePushReference, pushDestination } from '@/features/push/destinations';
import type { AgentScreenProps } from './AgentWorkspace';
import { Card, Feedback, Result, TextLine } from './shared';

export function AgentNotifications({ session, active }: AgentScreenProps) {
  const router = useRouter();
  const user = useSession(state => state.user);
  const query = useAgentRead(session, ['notifications'], agentApi.notifications, active);
  const action = useAgentAction(session);
  return (
    <Card title="Account notifications">
      <Feedback {...action} />
      <Button label="Refresh notifications" variant="outline" disabled={!active || query.isFetching || action.busy} onPress={() => void query.refetch()} />
      <Result query={query}>{feed => <>
        <TextLine>{feed.unreadCount} unread</TextLine>
        {!feed.items.length && <TextLine>No notifications.</TextLine>}
        {feed.items.map(item => {
          const reference = parsePushReference({ feed: 'user', notificationId: item.id, area: 'marketplace' });
          const destination = reference && user ? pushDestination(reference, { id: item.id, link: item.link }, user) : undefined;
          return (
            <Card key={item.id} title={item.title}>
              <TextLine>{item.message}</TextLine>
              <TextLine>{item.readAt ? 'Read' : 'Unread'}</TextLine>
              <TextLine>{new Date(item.createdAt).toLocaleString()}</TextLine>
              {reference && (destination || !item.readAt) && <Button
                label={destination ? 'Open notification' : 'Mark read'}
                disabled={!active || action.busy}
                onPress={() => {
                  if (!active || !isCurrentAgentSession(session)) return;
                  if (item.readAt) {
                    if (destination) router.push(destination);
                    return;
                  }
                  void action.run('notifications', signal => agentApi.readNotification(item.id, signal), () => {
                    if (destination) router.push(destination);
                  });
                }}
              />}
            </Card>
          );
        })}
      </>}</Result>
    </Card>
  );
}
