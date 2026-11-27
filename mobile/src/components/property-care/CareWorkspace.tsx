import { useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { useSession } from '@/features/auth/session-store';
import { careKey, currentCareSession, type CareSession } from '@/features/property-care/session';
import { careCategoryFromRoute, selectCareRequestCategory } from '@/features/property-care/request-draft';
import { careApi } from '@/features/property-care/api';
import { useCareActive, useCareRead } from '@/features/property-care/hooks';
import { Card, Choice, Line, Result } from './UI';
import { RequestEditor } from './RequestEditor';
import { RequestDetail } from './RequestDetail';
import { CareNotifications } from './CareNotifications';
import type { CustomerMaintenanceRequest } from '@/features/property-care/types';
import { paymentBalance } from '@/features/property-care/validation';
export interface CareProps { session:CareSession;active:boolean;initialCategory?:string;open:(view:string,id?:string,category?:string)=>void }
export function CareWorkspace() { return <MaintenanceWorkspace role="buyer" />; }
export function MaintenanceWorkspace({role}:{role:CareSession['role']}) {
  useSession(state=>state.user); const session=currentCareSession();
  return session?.role===role ? <Workspace key={session.version} session={session} /> : null;
}
function Workspace({session}:{session:CareSession}) {
  const router=useRouter(),params=useLocalSearchParams(),client=useQueryClient();
  const active=useCareActive(session), fetching=useIsFetching({queryKey:careKey(session)});
  const tech=session.role==='technician',base=tech?'/technician':'/care';
  const views=tech?['dashboard','jobs','history','profile','notifications','detail']:['dashboard','services','new','requests','history','quotations','payments','passport','complaints','notifications','detail'];
  const view=typeof params.view==='string' && views.includes(params.view)?params.view:'dashboard';
  const id=typeof params.id==='string' && /^[a-f\d]{24}$/i.test(params.id) && params.careSession===String(session.version)?params.id:undefined;
  const initialCategory=careCategoryFromRoute(params.category,params.careSession,session);
  const open=(view:string,id?:string,category?:string)=>{if(currentCareSession()===session)router.push({pathname:base,params:{view,...(id?{id}:{}),...(category?{category}:{}),careSession:String(session.version)}});};
  const props={session,active,open,initialCategory};
  const profile=useCareRead(session,['profile'],careApi.profile,active&&tech,true);
  const allowed=!tech || (profile.data?.isActive===true&&!profile.isError);
  return <SafeAreaView style={{flex:1,backgroundColor:'#f3f7fb'}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:16,maxWidth:760,width:'100%',alignSelf:'center',paddingBottom:40}} refreshControl={<RefreshControl refreshing={fetching>0} onRefresh={()=>{if(active)void client.invalidateQueries({queryKey:careKey(session)});}} />}>
    <Button label="Back" variant="outline" onPress={()=>router.canGoBack()?router.back():router.replace(base)} /><Choice label={tech?'Technician workspace':'Property Care'} value={view} values={views.filter(v=>v!=='detail')} onChange={v=>open(v)} />
    {tech?<Card title="Technician access"><Result query={profile}>{p=><><Line>{p.name} · {p.availability}</Line>{!p.isActive?<Line>This technician profile is inactive.</Line>:null}{view==='profile'?<><Line>{p.email} · {p.phone}</Line><Line>{p.categories.join(', ')} · {p.skills.join(', ')}</Line><Line>{p.city} · {p.serviceAreas.join(', ')}</Line></>:null}</>}</Result></Card>:null}
    {allowed&&active?(view==='notifications'?<CareNotifications {...props}/>:view==='detail'?id?<RequestDetail key={id} {...props} id={id}/>:<Line>Open this record from your current account&apos;s list.</Line>:view==='new'&&!tech?<RequestEditor {...props}/>:view==='services'&&!tech?<Services {...props}/>:view==='profile'?null:<RequestList key={view} {...props} view={view}/>):null}
    <Button label="Marketplace" variant="outline" onPress={()=>router.push('/home')}/><Button label="Sign out" variant="outline" onPress={()=>void useSession.getState().signOut(null,'/care-login')}/>
  </ScrollView></SafeAreaView>;
}
export function Services({session,active,open}:CareProps){const query=useCareRead(session,['categories'],careApi.categories,active);return <Card title="Maintenance services"><Result query={query}>{items=>items.map(item=><Card key={item.key} title={item.label}><Line>{item.description}</Line><Button label="Request a service" onPress={()=>{selectCareRequestCategory(session,item.key);open('new',undefined,item.key);}}/></Card>)}</Result></Card>;}
function RequestList({session,active,open,view}:CareProps&{view:string}) {
  const tech=session.role==='technician';const [page,setPage]=useState(1),[filter,setFilter]=useState(tech?(view==='history'?'completed':'new'):(view==='history'||view==='passport'?'completed':'all'));
  const list=useCareRead<import('@/features/property-care/types').Paginated<import('@/features/property-care/types').MaintenanceListItem | import('@/features/property-care/types').TechnicianJob> & {counts?:Record<string,number>}>(session,['list',filter,page],signal=>tech?careApi.jobs(filter,page,signal):careApi.requests(filter,page,signal),active,true);
  return <><Card title={tech?'Your jobs':'Your maintenance requests'}><Choice label={tech?'Job bucket':'Request scope'} value={filter} values={tech?['new','accepted','in_progress','completed','rejected','all']:['all','active','completed','cancelled']} onChange={value=>{setPage(1);setFilter(value);}}/>
    {tech?<Line>The completed bucket includes work awaiting customer confirmation and disputed jobs.</Line>:<Button label="Request a service" onPress={()=>open('new')}/>}
    <Result query={list}>{data=><><Line>{data.total} records · Page {data.page} of {Math.max(data.totalPages,1)}</Line>{'counts' in data?Object.entries(data.counts??{}).map(([name,value])=><Line key={name}>{name.replaceAll('_',' ')}: {value}</Line>):null}{!data.items.length?<Line>No records in this scope.</Line>:data.items.map(item=><Card key={item.id} title={item.title}><Line>{item.reference} · {item.statusLabel} · {item.area}, {item.city}</Line><Button label="Open request / job" onPress={()=>open('detail',item.id)}/>{!tech&&['quotations','payments','passport','complaints'].includes(view)?<RecordSummary {...{session,active}} id={item.id} view={view}/>:null}</Card>)}</>}</Result>
    <Button label="Previous page" variant="outline" disabled={page<=1||list.isFetching} onPress={()=>setPage(p=>p-1)}/><Button label="Next page" variant="outline" disabled={list.isFetching||!list.data||page>=list.data.totalPages} onPress={()=>setPage(p=>p+1)}/></Card></>;
}
function RecordSummary({session,active,id,view}:{session:CareSession;active:boolean;id:string;view:string}) {const query=useCareRead(session,['detail',id],s=>careApi.detail(session,id,s) as Promise<CustomerMaintenanceRequest>,active);return <Result query={query}>{p=><>{view==='quotations'?<Line>{p.quotation?`${p.quotation.status} · ${p.quotation.currency} ${p.quotation.total}`:'No sent quotation'}</Line>:view==='payments'?<Line>{paymentBalance(p)?`Recorded ${paymentBalance(p)!.paid} · Balance PKR ${paymentBalance(p)!.balance}`:'No approved quotation'} · {p.paymentStatus}</Line>:view==='complaints'?p.complaints.map(c=><Line key={c.id}>{c.subject} · {c.status} · {c.resolutionNote}</Line>):<Line>{p.completedAt?`Completed ${new Date(p.completedAt).toLocaleString()}`:'Not finally completed'}</Line>}</>}</Result>;}
