import { Button } from '@/components/ui/Button';
import { careApi } from '@/features/property-care/api';
import { useCareAction, useCareRead } from '@/features/property-care/hooks';
import { notificationRequest } from '@/features/property-care/validation';
import type { CareProps } from './CareWorkspace';
import { Card, Feedback, Line, Result, confirm } from './UI';
export function CareNotifications({session,active,open}:CareProps){
  const query=useCareRead(session,['notifications'],careApi.notifications,active,true),action=useCareAction(session);
  return <Card title="Property Care account notifications"><Line>This is the generic account feed, separate from real-estate buyer notifications.</Line><Result query={query}>{feed=><><Line>{feed.unreadCount} unread · Showing {feed.items.length} of {feed.total}</Line>{feed.total>feed.items.length?<Line>The API returns at most 100 records without further pagination.</Line>:null}<Button label="Mark all account notifications read" variant="outline" disabled={action.busy||!active||feed.unreadCount===0} onPress={()=>confirm('Mark all account notifications read?','This includes generic account notifications outside the visible page.',()=>void action.run('notifications',signal=>careApi.readAll(signal)))}/>{!feed.items.length?<Line>No notifications.</Line>:feed.items.map(item=>{const id=notificationRequest(item.link,session.role);return <Card key={item.id} title={item.title}><Line>{item.message}</Line><Line>{item.readAt?'Read':'Unread'} · {new Date(item.createdAt).toLocaleString()}</Line>{id?<Button label="Open related request / job" onPress={()=>open('detail',id)}/>:null}{!item.readAt?<Button label="Mark read" variant="outline" disabled={action.busy||!active} onPress={()=>void action.run('notifications',signal=>careApi.read(item.id,signal))}/>:null}</Card>;})}</>}</Result><Feedback {...action}/></Card>;
}
