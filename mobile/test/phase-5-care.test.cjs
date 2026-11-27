const assert=require('node:assert/strict');
const test=require('node:test');
const {readFileSync,existsSync}=require('node:fs');
const {join,dirname,resolve}=require('node:path');
const {createHash}=require('node:crypto');
const ts=require('typescript');
const root=join(__dirname,'..');
const compiled = new Map();
function loader(overrides = {}) {
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} }; modules.set(file, module);
    if (!compiled.has(file)) compiled.set(file, new Function('exports', 'require', 'module', ts.transpileModule(readFileSync(file, 'utf8'), { fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText));
    compiled.get(file)(module.exports, (name) => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (/\.(png|jpg)$/.test(name)) return name;
      if (!name.startsWith('.') && !name.startsWith('@/')) return require(name);
      const path = name.startsWith('@/') ? join(root, 'src', name.slice(2)) : resolve(dirname(file), name);
      return load(existsSync(`${path}.ts`) ? `${path}.ts` : `${path}.tsx`);
    }, module);
    return module.exports;
  }
  return (path) => load(join(root, path));
}
const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }) };
const native = new Proxy({ StyleSheet: { create: (value) => value } }, { get: (o, k) => o[k] ?? k });
function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap((node) => nodes(node, predicate));
  if (!tree?.props) return [];
  return [...(predicate(tree) ? [tree] : []), ...Object.values(tree.props).flatMap((value) => nodes(value, predicate))];
}
function hooks() {
  const states = [], effects = []; let cursor = 0, queued = [], externalUpdates = 0;
  return { module: {
    useState(value) { const slot = cursor++; if (!(slot in states)) states[slot] = typeof value === 'function' ? value() : value; return [states[slot], (value) => { states[slot] = typeof value === 'function' ? value(states[slot]) : value; }]; },
    useRef(value) { const slot = cursor++; return states[slot] ??= { current: value }; },
    useEffect(fn, deps) { const slot = cursor++; if (!effects[slot] || deps.some((v, i) => v !== effects[slot].deps[i])) queued.push(() => { effects[slot]?.cleanup?.(); effects[slot] = { deps, cleanup: fn() }; }); },
    useCallback(fn) { return fn; },
    useSyncExternalStore(subscribe,getSnapshot) { const slot=cursor++;if(!effects[slot]||effects[slot].deps[0]!==subscribe)queued.push(()=>{effects[slot]?.cleanup?.();effects[slot]={deps:[subscribe],cleanup:subscribe(()=>{externalUpdates++;})};});return getSnapshot(); },
  }, render(fn, props) { cursor = 0; queued = []; const tree = fn(props); queued.forEach((fn) => fn()); return tree; }, unmount() { effects.forEach((effect) => effect?.cleanup?.()); }, externalUpdates:()=>externalUpdates };
}
const id='507f1f77bcf86cd799439011',imageId='507f1f77bcf86cd799439012';
const signal=()=>new AbortController().signal;
function harness(handler=()=>({})){
 let state={status:'signedOut',user:null};const listeners=[],calls=[];
 const useSession=selector=>selector(state);useSession.getState=()=>state;useSession.subscribe=fn=>listeners.push(fn);
 const apiClient={get:async(url,config)=>{calls.push({method:'get',url,...config});return handler(calls.at(-1));},post:async(url,data,config)=>{calls.push({method:'post',url,data,...config});return handler(calls.at(-1));},patch:async(url,data,config)=>{calls.push({method:'patch',url,data,...config});return handler(calls.at(-1));}};
 const load=loader({'@/features/auth/session-store':{useSession},'@/lib/api-client':{apiClient,unwrap:p=>p.then(r=>r.data.data)}});
 const session=load('src/features/property-care/session.ts');
 function signIn(accountId='buyer-a',role='buyer'){state={status:accountId?'signedIn':'signedOut',user:accountId?{id:accountId,role}:null};listeners.forEach(fn=>fn(state));return session.currentCareSession();}
 return {load,calls,signIn,useSession,...session,api:load('src/features/property-care/api.ts')};
}
const input={title:'Leaking kitchen sink',description:'The sink has been leaking since yesterday.',category:'plumbing',propertyType:'house',address:{line:'Private street',area:'Locality',city:'Lahore'}};
test('confirmed mutations replace cached detail with redacted server data before refreshing',async()=>{const state=hooks(),events=[];const session={role:'technician',accountId:'t',version:1};const client={cancelQueries:async()=>events.push('cancel'),setQueryData:(key,value)=>events.push({key,value}),invalidateQueries:()=>events.push('refresh')};const load=loader({react:state.module,'react-native':native,'expo-router':{},'@tanstack/react-query':{useQueryClient:()=>client},'@/lib/api-client':{getApiErrorMessage:e=>e.message},'./session':{careKey:()=>['private','property-care','technician','t',1],currentCare:()=>true,careMutation:async(_s,_k,fn)=>fn(signal())}});const {useCareAction}=load('src/features/property-care/hooks.ts');const action=state.render(useCareAction,session);await action.run(`request:${id}`,async()=>({id,isCurrent:false,status:null}));assert.equal(events[0],'cancel');assert.deepEqual(events[1].value,{id,isCurrent:false,status:null});assert.equal(events[2],'refresh');});
test('late mutation confirmation cannot write cached data after account change',async()=>{const state=hooks(),writes=[];let current=true,finish;const session={role:'buyer',accountId:'a',version:1},client={cancelQueries:async()=>{},setQueryData:(...args)=>writes.push(args),invalidateQueries:()=>writes.push('refresh')};const load=loader({react:state.module,'react-native':native,'expo-router':{},'@tanstack/react-query':{useQueryClient:()=>client},'@/lib/api-client':{getApiErrorMessage:e=>e.message},'./session':{careKey:()=>[],currentCare:()=>current,careMutation:async(_s,_k,fn)=>fn(signal())}});const action=state.render(load('src/features/property-care/hooks.ts').useCareAction,session);const pending=action.run(`request:${id}`,()=>new Promise(r=>finish=r));current=false;finish({id});await pending;assert.deepEqual(writes,[]);});
test('both approved entry replacements match their complete expected content',()=>{
 const care=readFileSync(join(root,'src/app/care/index.tsx'),'utf8').replaceAll('\r','');
 const technician=readFileSync(join(root,'src/app/technician/index.tsx'),'utf8').replaceAll('\r','');
 assert.equal(care,"import { CareWorkspace } from '@/components/property-care/CareWorkspace';\n\nexport default function CareHome() {\n  return <CareWorkspace />;\n}\n");
 assert.equal(technician,"import { TechnicianWorkspace } from '@/components/technician/TechnicianWorkspace';\n\nexport default function TechnicianHome() {\n  return <TechnicianWorkspace />;\n}\n");
});
function detailHarness(role='buyer') {
 const state=hooks(),calls=[],errors=[];
 const record={id,reference:'GS-TEST',title:'Service request',categoryLabel:'Plumbing',area:'Locality',city:'Lahore',status:'pending',statusLabel:'Pending',isCurrent:true,images:[],workNotes:[],timeline:[],payments:[],complaints:[],quotation:null,feedback:null,actions:{}};
 const client={careApi:{detail:async()=>record},requestPath:s=>s.role==='buyer'?`/maintenance/requests/${id}`:`/maintenance/technician/jobs/${id}`,postCare:async(path,body)=>{calls.push({path,body});return record;},uploadCare:async()=>record};
 const load=loader({'react/jsx-runtime':jsx,react:state.module,'react-native':native,'@/components/ui/Button':{Button:'Button'},'@/components/ui/Field':{Field:'Field'},'./PhotoUpload':{PhotoUpload:'PhotoUpload'},'./PrivateMaintenanceImage':{PrivateMaintenanceImage:'PrivatePhoto'},'./UI':{Card:'Card',Line:'Line',Choice:'Choice',Feedback:'Feedback',Result:({query,children})=>children(query.data),confirm:(_t,_m,fn)=>fn(),call(){}},'@/features/property-care/api':client,'@/features/property-care/session':{currentCare:()=>true},'@/features/property-care/hooks':{useCareRead:()=>({data:record}),useCareAction:()=>({busy:false,error:'',notice:'',setError:e=>errors.push(e),run:async(_k,request)=>request(signal())})}});
 const {RequestDetail}=load('src/components/property-care/RequestDetail.tsx');
 function expand(tree){if(Array.isArray(tree))return tree.map(expand);if(!tree?.props)return tree;if(typeof tree.type==='function')return expand(tree.type(tree.props));return {...tree,props:{...tree.props,children:expand(tree.props.children)}};}
 const render=()=>expand(state.render(RequestDetail,{session:{role,accountId:'test',version:1},active:true,id,open(){}}));
 const press=label=>{const button=nodes(render(),n=>n.props.label===label)[0];assert.ok(button,`Missing ${label}`);return button.props.onPress();};
 return {record,calls,errors,render,press};
}
test('customer cancellation and quotation actions follow server eligibility flags and exact payloads',()=>{const h=detailHarness();assert.equal(nodes(h.render(),n=>n.props.label==='Cancel request').length,0);h.record.actions.canCancel=true;h.press('Cancel request');assert.deepEqual(h.calls.pop(),{path:`/maintenance/requests/${id}/cancel`,body:{reason:undefined}});h.record.actions.canRespondToQuotation=true;h.record.quotation={status:'sent',total:50,version:2,additionalCharges:[]};h.press('Approve quotation');assert.deepEqual(h.calls.pop().body,{decision:'approve',note:undefined});h.press('Reject quotation');assert.equal(h.calls.pop().body.decision,'reject');});
test('technician acceptance/rejection and progress buttons use dedicated technician operations',()=>{const h=detailHarness('technician');h.record.actions={canAccept:true,canReject:true,canMarkOnTheWay:true,canStartWork:true};h.press('Accept assignment');assert.equal(h.calls.pop().path,`/maintenance/technician/jobs/${id}/accept`);h.press('Reject assignment');assert.equal(h.calls.length,0);assert.match(h.errors.pop(),/five/);const field=nodes(h.render(),n=>n.props.label==='Rejection reason')[0];field.props.onChangeText('Unavailable for this visit');h.press('Reject assignment');assert.match(h.calls.pop().body.reason,/Unavailable/);h.press('On the way');assert.deepEqual(h.calls.pop().body,{status:'on_the_way'});h.press('Start work');assert.deepEqual(h.calls.pop().body,{status:'in_progress'});});
test('reassigned technician detail suppresses all private fields and mutations',()=>{const h=detailHarness('technician');h.record.isCurrent=false;h.record.address={line:'PRIVATE',area:'A',city:'B'};h.record.contact={name:'PRIVATE PERSON',phone:'03001234567'};h.record.actions={canAccept:true,canStartWork:true};const tree=h.render();assert.doesNotMatch(JSON.stringify(tree),/PRIVATE/);assert.equal(nodes(tree,n=>n.type==='Button').length,0);});
test('work completion requires checked items and an after photo and never sends final completed status',()=>{const h=detailHarness('technician');h.record.status='in_progress';h.record.actions={canSubmitCompletion:true};h.press('Submit for customer confirmation');assert.equal(h.calls.length,0);for(const toggle of nodes(h.render(),n=>n.type==='Switch'))toggle.props.onValueChange(true);h.press('Submit for customer confirmation');assert.equal(h.calls.length,0);h.record.images=[{id:imageId,kind:'after',uploadedAt:'2026-11-19'}];h.press('Submit for customer confirmation');const sent=h.calls.pop();assert.equal(sent.path,`/maintenance/technician/jobs/${id}/complete`);assert.equal(sent.body.checklist.length,4);assert.ok(sent.body.checklist.every(c=>c.done));assert.equal(sent.body.status,undefined);});
test('customer completion confirmation and feedback are separate operations controlled by server flags',()=>{const h=detailHarness();h.record.actions.canConfirmCompletion=true;h.press('Confirm completed work');assert.equal(h.calls.pop().path,`/maintenance/requests/${id}/confirm-completion`);assert.equal(nodes(h.render(),n=>n.props.label==='Submit feedback once').length,0);h.record.actions={canSubmitFeedback:true};h.press('Submit feedback once');assert.deepEqual(h.calls.pop(),{path:`/maintenance/requests/${id}/feedback`,body:{rating:5,comment:undefined}});});
test('work notes and complaints validate drafts before submitting supported payloads',()=>{const tech=detailHarness('technician');tech.record.actions.canAddNotes=true;const tree=tech.render();const field=nodes(tree,n=>n.type==='Field'&&n.props.label.includes('note'))[0];assert.ok(field);field.props.onChangeText('Work tested');const button=nodes(tech.render(),n=>n.props.label&&/Add.*note/i.test(n.props.label))[0];assert.ok(button);button.props.onPress();assert.equal(tech.calls.pop().body.note,'Work tested');const buyer=detailHarness();buyer.record.actions.canRaiseComplaint=true;buyer.press('Raise complaint');assert.equal(buyer.calls.length,0);for(const field of nodes(buyer.render(),n=>n.type==='Field')){if(field.props.label==='Complaint subject')field.props.onChangeText('Leaking again');if(field.props.label==='Complaint details')field.props.onChangeText('The repaired pipe is leaking again.');}buyer.press('Raise complaint');assert.match(buyer.calls.pop().path,/complaints$/);});
test('real shared Axios client attaches the bearer token to maintenance photo transport',async()=>{const load=loader({'@/config/env':{API_BASE_URL:'https://example.test/api/v1',API_ORIGIN:'https://example.test'},'@/lib/secure-storage':{getToken:async()=>'mock-care-token'}});const {apiClient}=load('src/lib/api-client.ts');let seen;apiClient.defaults.adapter=async config=>{seen=config;return {config,status:200,statusText:'OK',headers:{'content-type':'image/png'},data:new Uint8Array([1,2,3]).buffer};};await load('src/features/property-care/private-image.ts').privatePhoto(id,imageId,signal());assert.equal(seen.headers.get('Authorization'),'Bearer mock-care-token');assert.equal(seen.baseURL,'https://example.test/api/v1');});
test('private image UI scopes memory cache and removes data on background and unmount',()=>{const state=hooks(),removed=[],cancelled=[];let current=true,options;const session={role:'buyer',accountId:'buyer-a',version:7};const client={removeQueries:q=>removed.push(q),cancelQueries:q=>{cancelled.push(q);return Promise.resolve();}};const load=loader({'react/jsx-runtime':jsx,react:state.module,'react-native':native,'@/components/ui/Button':{Button:'Button'},'./UI':{Line:'Line'},'@/features/property-care/session':{careKey:s=>['private','property-care',s.role,s.accountId,s.version],careRequest:async(_s,fn,sig)=>fn(sig),currentCare:()=>current},'@/features/property-care/private-image':{privatePhoto:async()=>''},'@tanstack/react-query':{useQueryClient:()=>client,useQuery:o=>{options=o;return {data:'data:image/png;base64,AQID'};}}});const {PrivateMaintenanceImage}=load('src/components/property-care/PrivateMaintenanceImage.tsx');let tree=state.render(PrivateMaintenanceImage,{session,active:true,requestId:id,imageId});assert.equal(tree.type,'Image');assert.equal(options.gcTime,0);assert.deepEqual(options.queryKey.slice(0,5),['private','property-care','buyer','buyer-a',7]);tree=state.render(PrivateMaintenanceImage,{session,active:false,requestId:id,imageId});assert.equal(tree,null);assert.ok(removed.length);current=false;assert.equal(state.render(PrivateMaintenanceImage,{session,active:true,requestId:id,imageId}),null);state.unmount();assert.ok(cancelled.length);});
test('customer request validation covers exact required fields, dates, types and contact limits',()=>{const {validateRequest}=harness().load('src/features/property-care/validation.ts');validateRequest(input);for(const patch of [{title:'x'},{description:'short'},{category:'invented'},{propertyType:'villa'},{address:{line:'',area:'A',city:'B'}},{contactPhone:'123'},{preferredVisitDate:'invalid'},{preferredTimeSlot:'midnight'}])assert.throws(()=>validateRequest({...input,...patch}));});
test('buyer and technician use separate account/session private keys; other roles are excluded',()=>{const h=harness(),a=h.signIn();const b=h.signIn('tech-a','technician');assert.notDeepEqual(h.careKey(a),h.careKey(b));assert.equal(h.signIn('agent','agent'),undefined);assert.equal(h.signIn('admin','admin'),undefined);});
test('account switch aborts private requests and rejects transport completions that ignore abort',async()=>{const h=harness(),a=h.signIn();let finish,seen;const read=h.careRequest(a,s=>{seen=s;return new Promise(r=>finish=r);});h.signIn('buyer-b');assert.ok(seen.aborted);finish('secret A');await assert.rejects(read,/ended/);});
test('sign-out aborts work and re-login creates a new version for the same account',async()=>{const h=harness(),a=h.signIn();h.signIn(null);await assert.rejects(h.careRequest(a,async()=>1));assert.notEqual(h.signIn().version,a.version);});
test('consequential actions lock rapid duplicate submissions and release after completion',async()=>{const h=harness(),s=h.signIn();let finish;const first=h.careMutation(s,'feedback',()=>new Promise(r=>finish=r));await assert.rejects(h.careMutation(s,'feedback',async()=>1),/progress/);finish(2);assert.equal(await first,2);assert.equal(await h.careMutation(s,'feedback',async()=>3),3);});
test('request creation and paginated customer retrieval use the existing envelope and parameters',async()=>{const h=harness(()=>({data:{data:{id}}}));await h.api.careApi.create(input,signal());await h.api.careApi.requests('active',2,signal());assert.equal(h.calls[0].url,'/maintenance/requests');assert.deepEqual(h.calls[0].data,input);assert.deepEqual(h.calls[1].params,{scope:'active',page:2,limit:20});});
test('technician jobs and profile use technician endpoints and server bucket counts',async()=>{const h=harness(()=>({data:{data:{items:[],counts:{new:83},total:0,totalPages:0}}}));const data=await h.api.careApi.jobs('completed',3,signal());assert.equal(data.counts.new,83);assert.deepEqual(h.calls[0].params,{bucket:'completed',page:3,limit:20});await h.api.careApi.profile(signal());assert.equal(h.calls[1].url,'/maintenance/technician/profile');});
test('manager detail paths cannot be redirected to another service',()=>{const h=harness();assert.equal(h.api.requestPath({role:'technician'},id),`/maintenance/technician/jobs/${id}`);assert.throws(()=>h.api.requestPath({role:'buyer'},'../admin'));});
test('private photo transport authenticates through the shared client and returns memory-only image data',async()=>{const bytes=Uint8Array.from([255,216,255,1]);const h=harness(()=>({data:bytes.buffer,headers:{'content-type':'image/jpeg'}}));const image=h.load('src/features/property-care/private-image.ts');const uri=await image.privatePhoto(id,imageId,signal());assert.equal(uri,`data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`);assert.equal(h.calls[0].url,`/maintenance/requests/${id}/images/${imageId}`);assert.equal(h.calls[0].responseType,'arraybuffer');assert.equal(h.calls[0].headers['Cache-Control'],'no-store');assert.doesNotMatch(h.calls[0].url,/token|https/);});
test('private photo rejects external paths, non-image bodies, 404, abort and failed networking',async()=>{let failure='html';const h=harness(()=>{if(failure==='404')throw {response:{status:404}};if(failure==='network')throw Error('Network unavailable');return {data:new Uint8Array([1]).buffer,headers:{'content-type':failure==='html'?'text/html':'image/png'}};});const {privatePhoto}=h.load('src/features/property-care/private-image.ts');await assert.rejects(privatePhoto('https://external.test',imageId,signal()));await assert.rejects(privatePhoto(id,imageId,signal()),/Invalid/);failure='404';await assert.rejects(privatePhoto(id,imageId,signal()));failure='network';await assert.rejects(privatePhoto(id,imageId,signal()));failure='image';const c=new AbortController();c.abort();await assert.rejects(privatePhoto(id,imageId,c.signal),/cancelled/);});
test('binary encoding handles all byte values and padding without a dependency',()=>{const {encodeBytes}=harness().load('src/features/property-care/private-image.ts');for(let size=0;size<260;size++){const data=Uint8Array.from({length:size},(_,i)=>i%256);assert.equal(encodeBytes(data),Buffer.from(data).toString('base64'));}});
test('private photo late account completion is rejected before reaching the active session',async()=>{let finish;const h=harness(()=>new Promise(r=>finish=r)),a=h.signIn();const photo=h.load('src/features/property-care/private-image.ts');const pending=h.careRequest(a,s=>photo.privatePhoto(id,imageId,s));h.signIn('b');finish({data:new Uint8Array([1]).buffer,headers:{'content-type':'image/png'}});await assert.rejects(pending);});
test('photo uploads enforce batch size and type and use role-specific private routes',async()=>{const h=harness(()=>({data:{data:{id}}}));const file={uri:'file://private',name:'photo.jpg',type:'image/jpeg',size:100};await h.api.uploadCare({role:'buyer'},id,[file],'problem',signal());await h.api.uploadCare({role:'technician'},id,[file],'after',signal());assert.equal(h.calls[0].url,`/maintenance/requests/${id}/images`);assert.equal(h.calls[1].url,`/maintenance/technician/jobs/${id}/photos`);assert.deepEqual(h.calls[1].params,{kind:'after'});assert.throws(()=>h.api.uploadCare({role:'buyer'},id,Array(7).fill(file),'problem',signal()));assert.throws(()=>h.api.uploadCare({role:'buyer'},id,[{...file,type:'application/pdf'}],'problem',signal()));});
test('upload failure propagates; explicit retry never creates a second maintenance request',async()=>{let fail=true;const h=harness(()=>{if(fail)throw Error('Failed upload');return {data:{data:{id}}};});const file={uri:'file://photo',name:'p.jpg',type:'image/jpeg',size:10};await assert.rejects(h.api.uploadCare({role:'buyer'},id,[file],'problem',signal()));fail=false;await h.api.uploadCare({role:'buyer'},id,[file],'problem',signal());assert.ok(h.calls.every(c=>c.url===`/maintenance/requests/${id}/images`));});
test('recorded payment balance uses approved total and payment amounts without checkout',()=>{const {paymentBalance}=harness().load('src/features/property-care/validation.ts');assert.equal(paymentBalance({quotation:null,payments:[]}),undefined);assert.equal(paymentBalance({quotation:{status:'sent',total:100},payments:[]}),undefined);assert.deepEqual(paymentBalance({quotation:{status:'approved',total:100.25},payments:[{amount:50},{amount:20.10}]}),{total:100.25,paid:70.1,balance:30.15});});
test('generic notifications use their own feed/read contracts and preserve authoritative counts',async()=>{const h=harness(()=>({data:{data:{items:[],unreadCount:170,total:500}}}));const feed=await h.api.careApi.notifications(signal());assert.equal(feed.unreadCount,170);assert.equal(h.calls[0].url,'/notifications');assert.deepEqual(h.calls[0].params,{limit:100});await h.api.careApi.read(id,signal());await h.api.careApi.readAll(signal());assert.equal(h.calls[1].method,'patch');assert.equal(h.calls[2].url,'/notifications/read-all');});
test('notification mapping rejects other-role, external, admin and malformed destinations',()=>{const {notificationRequest}=harness().load('src/features/property-care/validation.ts');assert.equal(notificationRequest(`/buyer/maintenance/${id}`,'buyer'),id);assert.equal(notificationRequest(`/technician/jobs/${id}`,'technician'),id);for(const link of [`/admin/maintenance/requests/${id}`,`https://test/care/requests/${id}`,`/technician/jobs/${id}`,`/care/requests/${id}?token=x`])assert.equal(notificationRequest(link,'buyer'),undefined);});

function fillRequestDraft(store, category = 'electrical') {
  store.updateForm({ ...input, category, propertyType: 'apartment', preferredTimeSlot: 'evening', contactName: 'Customer', contactPhone: '03001234567' });
  store.setInstructions('Use the service entrance.');
}

test('care request draft survives blur/remount in memory and contains no photo state',()=>{
  const h=harness(),session=h.signIn(),drafts=h.load('src/features/property-care/request-draft.ts');
  const first=drafts.getCareRequestDraft(session,'electrical');fillRequestDraft(first,'painting');
  drafts.selectCareRequestCategory(session,'carpentry');
  const remounted=drafts.getCareRequestDraft(session,'plumbing');
  assert.strictEqual(remounted,first);
  assert.equal(remounted.getSnapshot().form.category,'carpentry');
  assert.equal(remounted.getSnapshot().form.title,input.title);
  assert.equal(remounted.getSnapshot().form.address.line,'Private street');
  assert.equal(remounted.getSnapshot().instructions,'Use the service entrance.');
  const snapshot=remounted.getSnapshot();
  assert.equal('file' in snapshot,false);assert.equal('files' in snapshot,false);assert.equal('photo' in snapshot,false);assert.equal('uri' in snapshot,false);
});

test('care request drafts are cleared and isolated when the session identity changes',()=>{
  const h=harness(),a=h.signIn(),drafts=h.load('src/features/property-care/request-draft.ts'),storeA=drafts.getCareRequestDraft(a);
  fillRequestDraft(storeA);const b=h.signIn('buyer-b'),storeB=drafts.getCareRequestDraft(b);
  assert.equal(storeA.getSnapshot().form.title,'');
  assert.equal(storeA.getSnapshot().instructions,'');
  assert.equal(storeB.getSnapshot().form.title,'');
  assert.notStrictEqual(storeA,storeB);
});

test('care category route values validate the session and preserve normal fallback behavior',()=>{
  const drafts=harness().load('src/features/property-care/request-draft.ts'),session={role:'buyer',accountId:'a',version:7};
  assert.equal(drafts.careCategoryFromRoute('electrical','7',session),'electrical');
  assert.equal(drafts.careCategoryFromRoute('invented','7',session),undefined);
  assert.equal(drafts.careCategoryFromRoute(['electrical'],'7',session),undefined);
  assert.equal(drafts.careCategoryFromRoute('electrical','6',session),undefined);
  assert.equal(drafts.createRequestDraftStore().getSnapshot().form.category,'plumbing');
  assert.equal(drafts.createRequestDraftStore('invented').getSnapshot().form.category,'plumbing');
  assert.equal(drafts.createRequestDraftStore('carpentry').getSnapshot().form.category,'carpentry');
});

test('service selection passes and stores the exact category without discarding other draft fields',()=>{
  const state=hooks(),selected=[],opened=[],session={role:'buyer',accountId:'a',version:1};
  const load=loader({'react/jsx-runtime':jsx,react:state.module,'react-native':native,'expo-router':{},'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'@tanstack/react-query':{},'@/components/ui/Button':{Button:'Button'},'@/features/auth/session-store':{useSession:{}},'@/features/property-care/session':{},'@/features/property-care/api':{careApi:{categories:async()=>[]}},'@/features/property-care/hooks':{useCareRead:()=>({data:[{key:'carpentry',label:'Carpentry',description:'Wood repairs'}]})},'@/features/property-care/request-draft':{careCategoryFromRoute:()=>undefined,selectCareRequestCategory:(_session,category)=>selected.push(category)},'./UI':{Card:'Card',Choice:'Choice',Line:'Line',Result:({query,children})=>children(query.data)},'./RequestEditor':{},'./RequestDetail':{},'./CareNotifications':{}});
  const {Services}=load('src/components/property-care/CareWorkspace.tsx');
  const expand=tree=>Array.isArray(tree)?tree.map(expand):!tree?.props?tree:typeof tree.type==='function'?expand(tree.type(tree.props)):{...tree,props:{...tree.props,children:expand(tree.props.children)}};
  const tree=expand(state.render(Services,{session,active:true,open:(...args)=>opened.push(args)}));
  nodes(tree,node=>node.props.label==='Request a service')[0].props.onPress();
  assert.deepEqual(selected,['carpentry']);
  assert.deepEqual(opened,[['new',undefined,'carpentry']]);
});

test('care request submission blocks repeated taps and clears private draft data after success',async()=>{
  const drafts=harness().load('src/features/property-care/request-draft.ts'),store=drafts.createRequestDraftStore();fillRequestDraft(store);
  let finish,calls=0;const first=drafts.submitRequestDraft(store,body=>{calls++;assert.match(body.description,/Additional instructions/);return new Promise(resolve=>finish=resolve);});
  assert.equal(store.getSnapshot().outcome,'submitting');
  await assert.rejects(drafts.submitRequestDraft(store,async()=>({id})),/already being submitted/);
  assert.equal(calls,1);finish({id});assert.equal(await first,id);
  assert.equal(store.getSnapshot().outcome,'confirmed');
  assert.equal(store.getSnapshot().createdId,id);
  assert.equal(store.getSnapshot().form.title,'');
  assert.equal(store.getSnapshot().form.address.line,'');
  assert.equal(store.getSnapshot().instructions,'');
});

test('definite care rejection preserves the draft and permits a corrected retry',async()=>{
  const drafts=harness().load('src/features/property-care/request-draft.ts'),store=drafts.createRequestDraftStore();fillRequestDraft(store);let calls=0;
  await assert.rejects(drafts.submitRequestDraft(store,async()=>{calls++;throw {response:{status:422}};}));
  assert.equal(store.getSnapshot().outcome,'ready');assert.equal(store.getSnapshot().form.title,input.title);
  assert.equal(await drafts.submitRequestDraft(store,async()=>{calls++;return {id};}),id);assert.equal(calls,2);
});

test('uncertain care creation survives remount and cannot be blindly submitted again',async()=>{
  const drafts=harness().load('src/features/property-care/request-draft.ts'),session={role:'buyer',accountId:'a',version:1},store=drafts.getCareRequestDraft(session);fillRequestDraft(store);let calls=0,rejectRequest,captured;
  const pending=drafts.submitRequestDraft(store,body=>{calls++;captured=body;return new Promise((_resolve,reject)=>rejectRequest=reject);});
  store.updateForm(current=>({...current,title:'Different request'}));store.setInstructions('Different instructions');store.setCategory('painting');
  assert.equal(store.getSnapshot().form.title,input.title);assert.equal(store.getSnapshot().instructions,'Use the service entrance.');assert.equal(store.getSnapshot().form.category,'electrical');
  assert.equal(captured.title,input.title);assert.equal(captured.category,'electrical');
  rejectRequest(Error('timeout'));await assert.rejects(pending,/timeout/);
  assert.equal(store.getSnapshot().outcome,'uncertain');
  const remounted=drafts.getCareRequestDraft(session);assert.strictEqual(remounted,store);
  await assert.rejects(drafts.submitRequestDraft(remounted,async()=>{calls++;return {id};}),/Check your request list/);
  assert.equal(calls,1);assert.equal(remounted.getSnapshot().form.title,input.title);
});

const flush=()=>new Promise(resolve=>setImmediate(resolve));
function photoPickerHarness() {
  const state=hooks(),resolvers=[],uploads=[];
  const load=loader({'react/jsx-runtime':jsx,react:state.module,'expo-image-picker':{launchImageLibraryAsync:()=>new Promise(resolve=>resolvers.push(resolve))},'@/components/ui/Button':{Button:'Button'},'./UI':{Line:'Line'}});
  const {PhotoUpload}=load('src/components/property-care/PhotoUpload.tsx');
  const asset={uri:'file://private-photo.jpg',fileName:'private-photo.jpg',mimeType:'image/jpeg',fileSize:100};
  const render=props=>state.render(PhotoUpload,{remaining:3,disabled:false,onUpload:async files=>uploads.push(files),...props});
  const start=tree=>nodes(tree,node=>node.props.label?.startsWith('Select & upload'))[0].props.onPress();
  const resolveNext=()=>resolvers.shift()({canceled:false,assets:[asset]});
  return {state,uploads,render,start,resolveNext};
}

test('private photo picker uploads only when its exact screen and session context is still active',async()=>{
  const h=photoPickerHarness();let current=true;
  const tree=h.render({contextKey:'buyer:a:1:request:problem',canUpload:()=>current});h.start(tree);h.resolveNext();await flush();
  assert.equal(h.uploads.length,1);assert.equal(h.uploads[0][0].uri,'file://private-photo.jpg');
});

test('private photo picker result after blur cannot start an upload',async()=>{
  const h=photoPickerHarness(),contextKey='buyer:a:1:request:problem';
  const tree=h.render({contextKey,canUpload:()=>true});h.start(tree);h.render({contextKey,canUpload:()=>false});h.resolveNext();await flush();
  assert.equal(h.uploads.length,0);
});

test('private photo picker result after unmount cannot start an upload or write stale component state',async()=>{
  const h=photoPickerHarness();
  const tree=h.render({contextKey:'buyer:a:1:request:problem',canUpload:()=>true});h.start(tree);h.state.unmount();h.resolveNext();await flush();
  assert.equal(h.uploads.length,0);
});

test('private photo picker result cannot cross a request or account session replacement',async()=>{
  const h=photoPickerHarness();let props={contextKey:'buyer:a:1:request-a:problem',canUpload:()=>true};
  let tree=h.render(props);h.start(tree);props={contextKey:'buyer:b:2:request-b:problem',canUpload:()=>true};h.render(props);tree=h.render(props);
  h.resolveNext();await flush();assert.equal(h.uploads.length,0);
  tree=h.render(props);h.start(tree);h.resolveNext();await flush();assert.equal(h.uploads.length,1);
});

test('unmounted care actions reject a late callback before mutation transport starts',async()=>{
  const state=hooks(),session={role:'buyer',accountId:'a',version:1};let transports=0;
  const load=loader({react:state.module,'react-native':native,'expo-router':{},'@tanstack/react-query':{useQueryClient:()=>({})},'@/lib/api-client':{getApiErrorMessage:e=>e.message},'./session':{careKey:()=>[],currentCare:()=>true,careMutation:async(_s,_k,fn)=>fn(signal())}});
  const action=state.render(load('src/features/property-care/hooks.ts').useCareAction,session);state.unmount();
  await action.run('upload',async()=>{transports++;});assert.equal(transports,0);
});

function careComponentHarness() {
  const base=harness(),session=base.signIn(),drafts=base.load('src/features/property-care/request-draft.ts'),workspaceState=hooks();
  const queryClient={cancelQueries:async()=>{},removeQueries(){},invalidateQueries(){},setQueryData(){}};
  const appListeners=[];let focusEffect,createHandler=async()=>({id});
  const careNative=new Proxy({StyleSheet:{create:value=>value},AppState:{currentState:'active',addEventListener:(_name,listener)=>{appListeners.push(listener);return{remove(){}};}}},{get:(o,k)=>o[k]??k});
  const sessionScope={careKey:base.careKey,currentCare:base.currentCare,careRequest:base.careRequest,careMutation:base.careMutation,currentCareSession:base.currentCareSession};
  function makeEditor(state) {
    const load=loader({'react/jsx-runtime':jsx,react:state.module,'react-native':careNative,'expo-router':{useFocusEffect(){}},'@tanstack/react-query':{useQueryClient:()=>queryClient},'@/lib/api-client':{getApiErrorMessage:e=>e.message},'./session':sessionScope,'@/features/property-care/session':sessionScope,'@/features/property-care/request-draft':drafts,'@/features/property-care/api':{careApi:{create:(body,sig)=>createHandler(body,sig)}},'@/components/ui/Button':{Button:'Button'},'@/components/ui/Field':{Field:'Field'},'./UI':{Card:'Card',Choice:'Choice',Feedback:'Feedback',Line:'Line',confirm:(_t,_m,fn)=>fn()}});
    return load('src/components/property-care/RequestEditor.tsx').RequestEditor;
  }
  const editorState=hooks(),editor=makeEditor(editorState);
  const load=loader({'react/jsx-runtime':jsx,react:workspaceState.module,'react-native':careNative,'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'expo-router':{useFocusEffect:callback=>{focusEffect=callback;},useLocalSearchParams:()=>({view:'new',category:'electrical',careSession:String(base.currentCareSession()?.version)}),useRouter:()=>({push(){},replace(){},back(){},canGoBack:()=>false})},'@tanstack/react-query':{useQueryClient:()=>queryClient,useIsFetching:()=>0,useQuery:()=>({data:undefined,isError:false,isFetching:false,refetch(){}})},'@/lib/api-client':{getApiErrorMessage:e=>e.message},'@/features/auth/session-store':{useSession:base.useSession},'./session':sessionScope,'@/features/property-care/session':sessionScope,'@/features/property-care/request-draft':drafts,'@/features/property-care/api':{careApi:{}},'@/components/ui/Button':{Button:'Button'},'./UI':{Card:'Card',Choice:'Choice',Line:'Line',Result:()=>null},'./RequestEditor':{RequestEditor:editor},'./RequestDetail':{},'./CareNotifications':{}});
  const {CareWorkspace}=load('src/components/property-care/CareWorkspace.tsx');
  function workspaceElement(){const entry=CareWorkspace();return entry.type(entry.props);}
  const renderWorkspace=()=>{const element=workspaceElement();return workspaceState.render(element.type,element.props);};
  const focus=()=>focusEffect();
  return {base,session,drafts,editorState,editor,makeEditor,renderWorkspace,focus,setCreate:handler=>{createHandler=handler;}};
}

function editCareField(tree,label,value){const field=nodes(tree,node=>node.type==='Field'&&node.props.label===label)[0];assert.ok(field,`Missing ${label}`);field.props.onChangeText(value);}

test('actual CareWorkspace blur/remount restores RequestEditor draft and exact uncertain payload',async()=>{
  const h=careComponentHarness();let workspace=h.renderWorkspace();const blur=h.focus();workspace=h.renderWorkspace();
  let editorNode=nodes(workspace,node=>node.type===h.editor)[0];assert.ok(editorNode,'RequestEditor was not mounted after focus');
  let editorTree=h.editorState.render(h.editor,editorNode.props);
  editCareField(editorTree,'Title','Leaking kitchen sink');editCareField(editorTree,'Description','The sink has been leaking since yesterday.');editCareField(editorTree,'Additional instructions (optional)','Use the service entrance.');editCareField(editorTree,'Private street address','Private street');editCareField(editorTree,'Locality','Locality');editCareField(editorTree,'City','Lahore');
  assert.ok(h.editorState.externalUpdates()>0,'RequestEditor did not subscribe to the draft store');
  blur();workspace=h.renderWorkspace();assert.equal(nodes(workspace,node=>node.type===h.editor).length,0);h.editorState.unmount();
  const blurAgain=h.focus();workspace=h.renderWorkspace();editorNode=nodes(workspace,node=>node.type===h.editor)[0];const remountState=hooks(),remounted=h.makeEditor(remountState);editorTree=remountState.render(remounted,editorNode.props);
  assert.equal(nodes(editorTree,node=>node.type==='Field'&&node.props.label==='Title')[0].props.value,'Leaking kitchen sink');
  assert.equal(nodes(editorTree,node=>node.type==='Choice'&&node.props.label==='Service')[0].props.value,'electrical');
  let rejectCreate,captured;h.setCreate(body=>{captured=structuredClone(body);return new Promise((_resolve,reject)=>{rejectCreate=reject;});});
  nodes(editorTree,node=>node.props.label==='Submit request')[0].props.onPress();editCareField(editorTree,'Title','Changed after submit');rejectCreate(Error('timeout'));await flush();
  const snapshot=h.drafts.getCareRequestDraft(h.session).getSnapshot();assert.equal(snapshot.outcome,'uncertain');assert.equal(snapshot.form.title,'Leaking kitchen sink');assert.equal(captured.title,'Leaking kitchen sink');assert.equal(captured.description,'The sink has been leaking since yesterday.\n\nAdditional instructions: Use the service entrance.');
  blurAgain();h.renderWorkspace();remountState.unmount();h.focus();workspace=h.renderWorkspace();editorNode=nodes(workspace,node=>node.type===h.editor)[0];const uncertainState=hooks(),uncertainEditor=h.makeEditor(uncertainState),uncertainTree=uncertainState.render(uncertainEditor,editorNode.props);
  assert.match(JSON.stringify(uncertainTree),/outcome needs review/);
});

test('pending component create cannot affect a replacement Care session',async()=>{
  const h=careComponentHarness(),store=h.drafts.getCareRequestDraft(h.session);fillRequestDraft(store);let finish,opens=0;
  h.setCreate(()=>new Promise(resolve=>{finish=resolve;}));
  const state=hooks(),Editor=h.makeEditor(state),tree=state.render(Editor,{session:h.session,active:true,open:()=>{opens++;}});
  nodes(tree,node=>node.props.label==='Submit request')[0].props.onPress();
  const next=h.base.signIn('buyer-b');finish({id});await flush();
  assert.equal(h.drafts.getCareRequestDraft(next).getSnapshot().form.title,'');assert.equal(h.drafts.getCareRequestDraft(next).getSnapshot().outcome,'ready');
  assert.equal(store.getSnapshot().form.title,'');assert.equal(opens,0);
});

test('confirmed request navigation is one-shot before the component rerenders',()=>{
  const h=careComponentHarness(),store=h.drafts.getCareRequestDraft(h.session);let opens=0;
  store.setOutcome('confirmed',id);
  const state=hooks(),Editor=h.makeEditor(state),tree=state.render(Editor,{session:h.session,active:true,open:()=>{opens++;}});
  const openConfirmed=nodes(tree,node=>node.props.label==='Open confirmed request')[0];
  assert.ok(openConfirmed);
  openConfirmed.props.onPress();openConfirmed.props.onPress();
  assert.equal(opens,1);
});
