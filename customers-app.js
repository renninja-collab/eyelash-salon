
'use strict';
const DB='https://jpiyjtwdnqgfjdvmvxgq.supabase.co';
const KEY='sb_publishable_0WJdc3bQYjImcdamMrF4aw_T-bOzFAk';
const STORAGE='eyelash-salon-admin-session-v1';
const el=id=>document.getElementById(id);
let session=null,customers=[],active=null,visits=[];
const setMessage=(s,error=false)=>{el('message').className='status '+(error?'error':'success');el('message').textContent=s;};
const clearMessage=()=>el('message').className='hidden';
const digits=s=>String(s||'').replace(/[^0-9]/g,'');
const num=(s,d=0)=>Number.isFinite(Number(s))?Number(s):d;
const jpDate=d=>d?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d+'T12:00:00+09:00')):'未記録';
const dateJst=t=>t?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(t)):'未記録';
function safeError(r,d){return new Error(d?.message||d?.error_description||d?.msg||'通信エラー ('+r.status+')');}
async function auth(path,body,token){
 const res=await fetch(DB+'/auth/v1/'+path,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
 let d={};try{d=await res.json();}catch{}if(!res.ok)throw safeError(res,d);return d;
}
function saveSession(d){session={access_token:d.access_token,refresh_token:d.refresh_token,
 expires_at:d.expires_at||Math.floor(Date.now()/1000)+(d.expires_in||3600),email:d.user?.email||session?.email||''};
 sessionStorage.setItem(STORAGE,JSON.stringify(session));SalonSecurity.touch();}
async function token(){
 if(!session?.access_token||!SalonSecurity.fresh())throw new Error('再ログインが必要です。');
 if(session.expires_at&&Math.floor(Date.now()/1000)>=session.expires_at-90){
  const refreshed=await auth('token?grant_type=refresh_token',{refresh_token:session.refresh_token});saveSession(refreshed);
 }
 return session.access_token;
}
async function api(path,opt={}){
 const jwt=await token();
 const res=await fetch(DB+'/rest/v1/'+path,{method:opt.method||'GET',headers:{apikey:KEY,Authorization:'Bearer '+jwt,
 ...(opt.body?{'Content-Type':'application/json'}:{}),...(opt.prefer?{Prefer:opt.prefer}:{})},...(opt.body?{body:JSON.stringify(opt.body)}:{})});
 let d=null;const raw=await res.text();try{d=raw?JSON.parse(raw):null;}catch{d={message:raw};}
 if(!res.ok)throw safeError(res,d);return d;
}
function textNode(tag,value,cl){const n=document.createElement(tag);n.textContent=String(value??'');if(cl)n.className=cl;return n;}
function divText(tag,value,container,cl){const n=textNode(tag,value,cl);container.append(n);return n;}
function run(btn,task){if(btn.disabled)return;btn.disabled=true;clearMessage();Promise.resolve().then(task).catch(e=>{setMessage(e.message,true);console.error(e);}).finally(()=>btn.disabled=false);}
function showApp(){el('login-panel').classList.add('hidden');el('private-area').classList.remove('hidden');refresh().catch(e=>setMessage(e.message,true));}
function showLogin(){el('login-panel').classList.remove('hidden');el('private-area').classList.add('hidden');el('customer-detail').classList.add('hidden');}
async function refresh(){
 customers=await api('salon_customers?select=*&order=customer_number.asc&limit=1000');
 renderList();
 const chosen=new URLSearchParams(location.search).get('customer');
 if(chosen&&customers.some(c=>String(c.id)===chosen))await openCustomer(Number(chosen));
 else if(active&&customers.some(c=>c.id===active.id))await openCustomer(active.id);
 await report();
}
function renderList(){
 const term=el('customer-search').value.trim().toLowerCase();
 const matches=customers.filter(c=>([c.customer_number,c.name,c.name_kana,c.phone,c.email,c.instagram_username]
  .some(x=>String(x??'').toLowerCase().includes(term)||digits(term).length>=4&&digits(x).includes(digits(term)))));
 el('count').textContent=matches.length+'件 / '+customers.length+'件';
 const list=el('customer-list');list.replaceChildren();
 if(!matches.length){list.textContent='該当するお客様がいません。';return;}
 for(const c of matches){
  const item=textNode('div','','item');
  const btn=textNode('button',(c.customer_number?'No.'+c.customer_number:'採番待ち')+'　'+c.name);
  btn.type='button';btn.setAttribute('aria-label',(c.customer_number?'No.'+c.customer_number+' ':'')+c.name+' の詳細を開く');btn.addEventListener('click',()=>openCustomer(c.id,true).catch(e=>{el('detail-error').textContent='詳細の読み込みに失敗しました：'+e.message;el('detail-error').classList.remove('hidden');}));
  btn.append(textNode('small','詳細を開く ›','muted'));
  item.append(btn);
  item.append(textNode('small',(c.name_kana||'フリガナ未登録')+(c.phone?'　'+c.phone:'')));
  list.append(item);
 }
}
let detailRequest=0;
function closeCustomer(){
 detailRequest++;active=null;visits=[];
 el('customer-detail').classList.add('hidden');
 el('detail-error').classList.add('hidden');
 history.replaceState(null,'','./customers.html');
 el('customer-search').scrollIntoView({block:'center',behavior:'smooth'});
}
el('detail-close').addEventListener('click',closeCustomer);
async function openCustomer(id,scroll=false){
 const c=customers.find(x=>String(x.id)===String(id));if(!c)throw new Error('お客様が見つかりません。一覧を更新してください。');
 const request=++detailRequest;
 active=c;
 history.replaceState(null,'','./customers.html?customer='+encodeURIComponent(id));
 el('customer-detail').classList.remove('hidden');
 el('detail-error').classList.add('hidden');
 el('detail-counts').textContent='読み込み中...';visits=[];
 el('detail-title').textContent=(c.customer_number?'顧客 No.'+c.customer_number:'顧客番号：採番待ち')+'　'+c.name;
 const pairs={'edit-name':c.name,'edit-kana':c.name_kana,'edit-phone':c.phone,'edit-email':c.email,
 'edit-instagram':c.instagram_username,'edit-past-count':c.historical_visit_count,
 'edit-past-first':c.historical_first_visit,'edit-past-last':c.historical_last_visit,'edit-note':c.treatment_notes,'edit-historical-note':c.historical_last_treatment_note};
 el('historical-edit-fold').open=false;
 el('historical-edit-fold').classList.toggle('hidden',!c.imported_customer&&!num(c.historical_visit_count)&&!c.historical_first_visit&&!c.historical_last_visit&&!c.historical_last_treatment_note);
 el('historical-note-area').classList.toggle('hidden',!c.imported_customer&&!c.historical_last_treatment_note);
 for(const [key,value] of Object.entries(pairs))el(key).value=value??'';
 if(scroll)el('customer-detail').scrollIntoView({behavior:'smooth',block:'start'});
 el('visits-list').textContent='読み込み中...';
 el('linked-bookings').textContent='読み込み中...';
 const [visitResult,bookingResult]=await Promise.allSettled([
  api('salon_customer_visits?select=id,booking_id,visited_on,visited_at,treatment_notes,next_visit_note,created_at,next_visit_note_updated_at&customer_id=eq.'+id+'&order=visited_on.desc,id.desc&limit=500'),
  api('salon_bookings?select=id,booking_number,start_at,status,attendance_status,menu_name&customer_id=eq.'+id+'&order=start_at.desc&limit=100')
 ]);
 if(request!==detailRequest)return;
 const v=visitResult.status==='fulfilled'?visitResult.value:null,b=bookingResult.status==='fulfilled'?bookingResult.value:null;
 visits=v||[];
 const total=num(c.historical_visit_count)+visits.length;
 const dates=[c.historical_first_visit,c.historical_last_visit,...visits.map(x=>x.visited_on)].filter(Boolean).sort();
 const firstDates=[c.historical_first_visit,...visits.map(x=>x.visited_on)].filter(Boolean).sort();
 const older=c.imported_customer&&num(c.historical_visit_count)===0;
 el('detail-counts').textContent=visitResult.status==='rejected'?'来店回数・日付の取得に失敗しました。登録情報は下の欄で確認できます。':'累計来店回数：'+total+'回'
  +(older?'（既存のお客様の過去回数は未入力）':'')
  +'\n最終来店日：'+(dates.length?jpDate(dates.at(-1)):'未登録')
  +'\n初回来店日：'+(firstDates.length?jpDate(firstDates[0]):'未登録');
 const list=el('visits-list');list.replaceChildren();
 if(visitResult.status==='rejected')list.textContent='来店履歴を読み込めませんでした。一覧を更新して再試行してください。';
 else if(!visits.length)list.textContent='移行後の来店履歴はまだありません。';
 for(const visit of visits){
  const block=textNode('div','','item');
  divText('strong',jpDate(visit.visited_on),block);
  divText('p','【施術メモ】 '+(visit.next_visit_note||visit.treatment_notes||'未記録'),block,'muted');
  divText('p','記録日：'+dateJst(visit.created_at),block,'muted');
  if(visit.next_visit_note||visit.treatment_notes)divText('p','最終記入：'+dateJst(visit.next_visit_note_updated_at||visit.created_at),block,'muted');
  const editBtn=textNode('button','この日の施術メモを編集','secondary');editBtn.type='button';
  editBtn.addEventListener('click',()=>editVisit(visit));
  block.append(editBtn);list.append(block);
 }
 const linked=el('linked-bookings');linked.replaceChildren();
 if(bookingResult.status==='rejected')linked.textContent='予約履歴を読み込めませんでした。一覧を更新して再試行してください。';
 else if(!b?.length)linked.textContent='紐付けされた予約はありません。';
 for(const x of b||[]){divText('div',(x.booking_number||'予約')+'　'+dateJst(x.start_at)+'　'+x.menu_name+'　'+
 ({completed:'来店完了',no_show:'未来店',unmarked:'未記録'}[x.attendance_status]||x.status),linked,'item');}
}
async function editVisit(v){
 const note=prompt('【施術メモ】\n今回の施術内容や、次回来店時に確認したいことを記録できます。',v.next_visit_note||v.treatment_notes||'');
 if(note===null)return;
 if(note.length>2000){setMessage('施術メモは2000文字以内で入力してください。',true);return;}
 await api('salon_customer_visits?id=eq.'+v.id,{method:'PATCH',
 body:{treatment_notes:note,next_visit_note:note,updated_at:new Date().toISOString()},
 prefer:'return=representation'});
 await openCustomer(active.id);setMessage('施術メモを保存しました。次回のカレンダーに反映されます。');
}
function updateRegistrationMode(){
 const importing=el('new-mode').value==='import';
 for(const id of ['import-number','import-history'])el(id).classList.toggle('hidden',!importing);
 for(const id of ['walkin-dates','walkin-help'])el(id).classList.toggle('hidden',importing);
 el('new-number').required=importing;
 el('new-visit-day').required=!importing;el('new-visit-time').required=!importing;
}
function clearRegistration(){
 for(const id of ['new-number','new-name','new-kana','new-phone','new-email','new-instagram','new-past-first','new-past-last','new-visit-day','new-main-note','new-visit-note'])el(id).value='';
 el('new-past-count').value='0';el('new-visit-time').value='12:00';
}
async function createCustomer(){
 const importing=el('new-mode').value==='import';
 const name=el('new-name').value.trim(),number=importing?el('new-number').value.trim():'';
 const mainNote=el('new-main-note').value.trim(),visitNote=el('new-visit-note').value.trim();
 if(mainNote.length>2000||visitNote.length>2000)throw new Error('メモはそれぞれ2000文字以内で入力してください。');
 if(!name)throw new Error('お名前を入力してください。');
 if(importing&&(!/^\d+$/.test(number)||!Number.isSafeInteger(Number(number))||Number(number)<1||Number(number)>2147483647))
  throw new Error('既存の顧客番号を正の整数で入力してください。');
 if(importing&&customers.some(c=>Number(c.customer_number)===Number(number)))throw new Error('この顧客番号はすでに登録されています。');
 const same=customers.filter(c=>digits(el('new-phone').value).length>=10&&digits(c.phone)===digits(el('new-phone').value)||
  c.name===name&&name.length>1);
 if(same.length&&!confirm('同名・同じ電話番号のお客様がいます。重複登録にならないか確認しましたか？'))return;
 if(!importing) {
  const day=el('new-visit-day').value,kana=el('new-kana').value.trim();
  if(!day||!el('new-visit-time').value)throw new Error('新しいお客様は、初回来店日と施術開始時刻を入力してください。');
  if(!/^[ァ-ヶー・　 ]{2,100}$/.test(kana))throw new Error('フリガナは全角カタカナで入力してください。');
  if(!confirm('実際に来店した新規のお客様として登録しますか？\n顧客番号は施術日時順に後から自動採番されます。'))return;
  const result=await api('rpc/salon_admin_register_walk_in_v3',{method:'POST',body:{
   p_name:name,p_name_kana:kana,p_phone:el('new-phone').value.trim(),p_email:el('new-email').value.trim(),
   p_instagram:el('new-instagram').value.trim(),p_visited_on:day,
   p_time:el('new-visit-time').value,p_notes:el('new-visit-note').value.trim(),
   p_next_visit_note:visitNote,p_main_note:mainNote
  }});
  clearRegistration();
  await refresh();await openCustomer(result.customer_id);
  setMessage('実来店と施術メモを保存しました。顧客番号は採番待ちです。');
  return;
 }
 const first=el('new-past-first').value,last=el('new-past-last').value;
 const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
 if(first>today||last>today||(first&&last&&first>last))throw new Error('過去の来店日を確認してください。');
 const count=Number(el('new-past-count').value||0);
 if(!Number.isInteger(count)||count<0||count>10000)throw new Error('来店回数を確認してください。');
 const body={name,name_kana:el('new-kana').value.trim()||null,phone:el('new-phone').value.trim()||null,
 email:el('new-email').value.trim()||null,instagram_username:el('new-instagram').value.trim()||null,
 historical_visit_count:count,historical_first_visit:first||null,historical_last_visit:last||null,imported_customer:true,
 customer_number:Number(number),treatment_notes:mainNote||null,
  historical_last_treatment_note:visitNote||null,historical_last_treatment_note_written_at:visitNote?new Date().toISOString():null};
 const results=await api('salon_customers',{method:'POST',body,prefer:'return=representation'});
 if(!results?.[0])throw new Error('顧客の登録を確認できません。');
 clearRegistration();
 await refresh();await openCustomer(results[0].id);setMessage('既存顧客 No.'+results[0].customer_number+' を登録しました。');
}
async function updateCustomer(){
 if(!active)return;
 const name=el('edit-name').value.trim();
 if(!name)throw new Error('名前を入力してください。');
 const payload={name,name_kana:el('edit-kana').value.trim()||null,phone:el('edit-phone').value.trim()||null,
 email:el('edit-email').value.trim()||null,instagram_username:el('edit-instagram').value.trim()||null,
 treatment_notes:el('edit-note').value.trim()||null,updated_at:new Date().toISOString()};
 if(payload.treatment_notes&&payload.treatment_notes.length>2000)throw new Error('メモは2000文字までです。');
 const rows=await api('salon_customers?id=eq.'+active.id,{method:'PATCH',body:payload,prefer:'return=representation'});
 if(!rows?.length)throw new Error('更新を確認できません。');
 await refresh();setMessage('お客様の情報を保存しました。');
}
async function saveHistoricalData(){
 if(!active)throw Error('お客様を選択してください。');
 const id=active.id;
 if(el('historical-edit-fold').classList.contains('hidden'))throw Error('移行前データの修正対象ではありません。');
 const raw=el('edit-past-count').value,count=Number(raw);
 const first=el('edit-past-first').value||null,last=el('edit-past-last').value||null;
 const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
 if(raw===''||!Number.isInteger(count)||count<0||count>10000)throw Error('来店回数は0〜10000の整数で入力してください。');
 if((first&&first>today)||(last&&last>today)||(first&&last&&first>last))throw Error('来店日の前後関係を確認してください。');
 const payload={historical_visit_count:count,historical_first_visit:first,historical_last_visit:last,updated_at:new Date().toISOString()};
 if(!el('historical-note-area').classList.contains('hidden')){
  const note=el('edit-historical-note').value.trim();
  if(note.length>2000)throw Error('施術メモは2000文字以内です。');
  if(note!==(active.historical_last_treatment_note||'')){payload.historical_last_treatment_note=note||null;payload.historical_last_treatment_note_written_at=note?new Date().toISOString():null;}
 }
 if(!confirm('移行前の来店データを修正しますか？ 累計回数・初回・最終来店日の表示にも反映されます。'))return;
 const rows=await api('salon_customers?id=eq.'+id,{method:'PATCH',body:payload,prefer:'return=representation'});
 if(rows?.length!==1)throw Error('移行前データを保存できませんでした。');
 await refresh();setMessage('移行前のデータを保存しました。');
}
async function createVisit(){
 if(!active)throw new Error('お客様を選択してください。');
 const date=el('visit-day').value,notes=el('visit-notes').value.trim();
 if(!date)throw new Error('来店日を選択してください。');
 if(date>new Date(Date.now()+9*3600000).toISOString().slice(0,10))throw new Error('未来の日付は入力できません。');
 if(!confirm(active.name+' の '+date+' の来店記録を追加しますか？'))return;
 await api('salon_customer_visits',{method:'POST',body:{customer_id:active.id,visited_on:date,treatment_notes:notes,next_visit_note:notes},prefer:'return=representation'});
 el('visit-day').value='';el('visit-notes').value='';
 await openCustomer(active.id);setMessage('来店履歴を追加しました。');
}
async function report(){
 const month=el('report-month').value;
 if(!month)return;
 const rows=await api('rpc/salon_admin_customer_analytics',{method:'POST',body:{p_month:month+'-01'}});
 const x=rows?.[0]||{};
 const visits=Number(x.visit_count||0),repeats=Number(x.repeat_visit_count||0);
 const rate=visits?((repeats/visits)*100).toFixed(1)+'%':'データなし';
 el('report-result').textContent=month+' の実来店件数：'+visits+'件'
  +'\n初回来店：'+Number(x.first_visit_count||0)+'件 / 再来：'+repeats+'件'
  +'\n再来割合：'+rate
  +'\n\n【入金済み売上（予約時の申告区分）】'
  +'\n初回：'+Number(x.first_revenue_yen||0).toLocaleString()+'円'
  +'\n再来：'+Number(x.repeat_revenue_yen||0).toLocaleString()+'円'
  +'\n区分不明：'+Number(x.unknown_revenue_yen||0).toLocaleString()+'円';
}
el('login-form').addEventListener('submit',e=>{e.preventDefault();run(el('login-btn'),async()=>{
 const d=await auth('token?grant_type=password',{email:el('login-email').value.trim(),password:el('login-password').value});
 el('login-password').value='';
 saveSession(await SalonSecurity.verify(KEY,d));
 if(await api('rpc/salon_is_admin',{method:'POST',body:{}})!==true) {
  session=null;SalonSecurity.clear();throw new Error('管理者権限がありません。');
 }
 el('login-password').value='';showApp();
});});
el('logout-btn').addEventListener('click',async()=>{try{if(session?.access_token)await auth('logout?scope=local',null,session.access_token);}catch{}session=null;SalonSecurity.clear();location.reload();});
el('customer-search').addEventListener('input',renderList);
el('reload-btn').addEventListener('click',()=>run(el('reload-btn'),refresh));
el('new-mode').addEventListener('change',updateRegistrationMode);updateRegistrationMode();
el('new-save').addEventListener('click',()=>run(el('new-save'),createCustomer));
el('edit-save').addEventListener('click',()=>run(el('edit-save'),updateCustomer));
el('historical-save').addEventListener('click',()=>run(el('historical-save'),saveHistoricalData));
el('main-memo-save').addEventListener('click',()=>run(el('main-memo-save'),async()=>{
 if(!active)throw new Error('お客様を選択してください。');
 const note=el('edit-note').value.trim();
 if(note.length>2000)throw new Error('メインメモは2000文字以内です。');
 await api('salon_customers?id=eq.'+active.id,{method:'PATCH',
   body:{treatment_notes:note,updated_at:new Date().toISOString()},prefer:'return=representation'});
 const selected=active.id;await refresh();await openCustomer(selected);
 setMessage('メインメモを保存しました。');
}));
el('visit-save').addEventListener('click',()=>run(el('visit-save'),createVisit));
el('report-reload').addEventListener('click',()=>run(el('report-reload'),report));
el('report-month').value=new Date(Date.now()+9*3600000).toISOString().slice(0,7);
(async()=>{
 try{
  const prev=sessionStorage.getItem(STORAGE);
  if(prev&&SalonSecurity.fresh()){
   session=JSON.parse(prev);
   if(SalonSecurity.aal(session.access_token)==='aal2'&&await api('rpc/salon_is_admin',{method:'POST',body:{}})===true){showApp();return;}
  }
 }catch(e){console.info('Admin authentication required.');}
 session=null;SalonSecurity.clear();showLogin();
})();
SalonSecurity.protect(()=>{session=null;SalonSecurity.clear();location.reload();});
