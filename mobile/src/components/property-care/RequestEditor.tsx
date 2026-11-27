import { useRef, useSyncExternalStore } from 'react';
import { Field } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { careApi } from '@/features/property-care/api';
import { useCareAction } from '@/features/property-care/hooks';
import { categories, propertyTypes } from '@/features/property-care/validation';
import { clearCareRequestDraft, getCareRequestDraft, submitRequestDraft } from '@/features/property-care/request-draft';
import type { CareProps } from './CareWorkspace';
import { Card, Choice, Feedback, Line, confirm } from './UI';
export function RequestEditor({session,active,open,initialCategory}:CareProps) {
  const store=getCareRequestDraft(session,initialCategory),draft=useSyncExternalStore(store.subscribe,store.getSnapshot),form=draft.form,instructions=draft.instructions;
  const action=useCareAction(session);
  const openingConfirmedRequest=useRef(false);
  if(draft.outcome==='confirmed'&&draft.createdId)return <Card title="Request confirmed"><Line>Your request was confirmed by the server.</Line><Button label="Open confirmed request" onPress={()=>{if(openingConfirmedRequest.current)return;openingConfirmedRequest.current=true;const id=draft.createdId!;clearCareRequestDraft(session);open('detail',id);}}/></Card>;
  if(draft.outcome==='uncertain')return <Card title="Request outcome needs review"><Line>The server may already have created this request. Check your request list before starting over so you do not create a duplicate.</Line><Button label="Check my requests" onPress={()=>open('requests')}/><Button label="Discard uncertain attempt and start over" variant="outline" onPress={()=>confirm('Start over?','Only discard this attempt after checking your request list. The existing API cannot prove whether the earlier request was created.',()=>store.reset(initialCategory))}/></Card>;
  return <Card title="Request a maintenance service"><Line>Create your request first, then attach problem photos in its private detail screen.</Line>
    <Field label="Title" value={form.title} maxLength={120} onChangeText={title=>store.updateForm(p=>({...p,title}))}/><Field label="Description" value={form.description} multilineRows={5} maxLength={3000} onChangeText={description=>store.updateForm(p=>({...p,description}))}/><Field label="Additional instructions (optional)" value={instructions} maxLength={500} onChangeText={store.setInstructions}/>
    <Choice label="Service" value={form.category} values={categories} onChange={store.setCategory}/><Choice label="Property type" value={form.propertyType} values={propertyTypes} onChange={propertyType=>store.updateForm(p=>({...p,propertyType}))}/>
    {(['line','area','city'] as const).map(key=><Field key={key} label={key==='line'?'Private street address':key==='area'?'Locality':'City'} value={form.address[key]} maxLength={key==='line'?300:100} onChangeText={value=>store.updateForm(p=>({...p,address:{...p.address,[key]:value}}))}/>)}
    <Field label="Preferred visit date (YYYY-MM-DD, optional)" value={form.preferredVisitDate??''} onChangeText={preferredVisitDate=>store.updateForm(p=>({...p,preferredVisitDate:preferredVisitDate||undefined}))}/><Choice label="Time slot" value={form.preferredTimeSlot??'anytime'} values={['morning','afternoon','evening','anytime']} onChange={preferredTimeSlot=>store.updateForm(p=>({...p,preferredTimeSlot}))}/>
    <Field label="Contact name (optional account override)" value={form.contactName??''} maxLength={100} onChangeText={contactName=>store.updateForm(p=>({...p,contactName:contactName||undefined}))}/><Field label="Contact phone (optional account override)" value={form.contactPhone??''} keyboardType="phone-pad" onChangeText={contactPhone=>store.updateForm(p=>({...p,contactPhone:contactPhone.replace(/[\s-]/g,'')||undefined}))}/>
    {draft.outcome==='submitting'?<Line>Submitting this request. Keep this screen open while the server confirms the outcome.</Line>:null}<Feedback {...action}/><Button label="Submit request" loading={draft.outcome==='submitting'||action.busy} disabled={draft.outcome!=='ready'||!active} onPress={()=>void action.run('create',signal=>submitRequestDraft(store,body=>careApi.create(body,signal)),id=>{clearCareRequestDraft(session);open('detail',id);})}/>
  </Card>;
}
