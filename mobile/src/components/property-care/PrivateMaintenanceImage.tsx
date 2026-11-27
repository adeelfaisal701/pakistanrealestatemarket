import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { careKey, careRequest, currentCare, type CareSession } from '@/features/property-care/session';
import { privatePhoto } from '@/features/property-care/private-image';
import { Line } from './UI';
export function PrivateMaintenanceImage({session,requestId,imageId,active}: {session:CareSession;requestId:string;imageId:string;active:boolean}) {
  const client = useQueryClient(), [decodeFailed,setDecodeFailed] = useState(false);
  const key = [...careKey(session),'photo',requestId,imageId];
  const query = useQuery({queryKey:key,queryFn:({signal})=>careRequest(session,s=>privatePhoto(requestId,imageId,s),signal),enabled:active && currentCare(session),gcTime:0,staleTime:0,retry:false});
  useEffect(()=>{if(!active){const cleanupKey=[...careKey(session),'photo',requestId,imageId];void client.cancelQueries({queryKey:cleanupKey,exact:true});client.removeQueries({queryKey:cleanupKey,exact:true});}},[active,session,requestId,imageId,client]);
  useEffect(()=>()=>{ const cleanupKey=[...careKey(session),'photo',requestId,imageId];void client.cancelQueries({queryKey:cleanupKey,exact:true}); client.removeQueries({queryKey:cleanupKey,exact:true}); },[session,requestId,imageId,client]);
  if (!active || !currentCare(session)) return null;
  if (query.isError || decodeFailed) return <><Line>Private photo unavailable. It may no longer be shared with this account.</Line><Button label="Retry private photo" variant="outline" onPress={()=>{setDecodeFailed(false);void query.refetch();}} /></>;
  return query.data ? <Image source={{uri:query.data}} style={{width:'100%',height:220}} resizeMode="contain" accessibilityLabel="Private maintenance photo" onError={()=>setDecodeFailed(true)} /> : <Line>Loading private photo…</Line>;
}
