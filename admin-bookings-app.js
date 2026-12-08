
'use strict';
// このキーは公開用（publishable）。secret / service_role キーは絶対に書かないでください。
const SUPABASE_URL = 'https://jpiyjtwdnqgfjdvmvxgq.supabase.co';
const SUPABASE_KEY = 'sb_publishable_0WJdc3bQYjImcdamMrF4aw_T-bOzFAk';
const $ = id => document.getElementById(id);
let session = null;
const authStore = 'eyelash-salon-admin-session-v1';
function showMessage(text, type = '') {
  const el = $('message');
  el.className = 'status' + (type ? ' ' + type : '');
  el.textContent = text;
}
function clearMessage(){ $('message').classList.add('hidden'); }
function fmtToday(){
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
}
function parseError(res, data) {
  const msg = data?.msg || data?.message || data?.error_description || data?.error || `HTTP ${res.status}`;
  return new Error(typeof msg === 'string' ? msg : `HTTP ${res.status}`);
}
async function authCall(path, body, accessToken) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) throw parseError(res, data);
  return data;
}
function storeSession(data) {
  session = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at || Math.floor(Date.now()/1000) + (data.expires_in || 3600),
    email: data.user?.email || session?.email || ''
  };
  sessionStorage.setItem(authStore, JSON.stringify(session));
  SalonSecurity.touch();
}
function clearSession() { session = null; SalonSecurity.clear(); }
async function accessToken() {
  if (!session?.access_token || !SalonSecurity.fresh()) throw new Error('再ログインが必要です。');
  if (session.expires_at && Math.floor(Date.now()/1000) >= session.expires_at - 90) {
    const refreshed = await authCall('token?grant_type=refresh_token', { refresh_token: session.refresh_token });
    storeSession(refreshed);
  }
  return session.access_token;
}
async function api(path, options = {}) {
  const token = await accessToken();
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: options.method || 'GET',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.prefer ? { Prefer: options.prefer } : {})
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {})
  });
  if (!res.ok) {
    let data={}; try { data=await res.json(); } catch {}
    throw parseError(res, data);
  }
  if (res.status===204) return null;
  const text=await res.text();
  return text ? JSON.parse(text) : null;
}
async function isAdmin() {
  const result=await api('rpc/salon_is_admin', { method:'POST', body:{} });
  return result === true;
}
function showAdmin() {
  if(location.hash==='#password-settings'){$('password-change-details').open=true;requestAnimationFrame(()=>$('password-settings').scrollIntoView({block:'center'}));}
  $('login-panel').classList.add('hidden');
  $('admin-area').classList.remove('hidden');
  $('user-label').textContent = session?.email || '管理者';
  if (typeof loadExtraAdmin === 'function') loadExtraAdmin();
  if (typeof loadBookingPolicyAdmin === 'function') loadBookingPolicyAdmin().catch(e=>showMessage('注意事項の取得に失敗：'+e.message,'error'));
  if (typeof salonMailInit === 'function') salonMailInit().catch(e=>showMessage('自動メール設定の取得に失敗：'+e.message,'error'));
}
function showLogin() {
  weekLoadId++;weekBusy=false;weekRows=[];weekDraft={};weekAnchor=null;weekMonday=null;for(const key of ['prev','next','today','reload'])$('week-'+key).disabled=false;weekRender();
  $('login-panel').classList.remove('hidden');
  $('admin-area').classList.add('hidden');
  $('password').value = '';
}
async function runAction(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  clearMessage();
  try { await action(); } catch(e) { showMessage(`操作できませんでした：${e.message}`, 'error'); console.error(e); }
  finally { button.disabled = false; }
}
$('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  await runAction($('login-btn'), async () => {
    const data=await authCall('token?grant_type=password', {
      email: $('email').value.trim(), password: $('password').value
    });
    $('password').value='';
    storeSession(await SalonSecurity.verify(SUPABASE_KEY,data));
    if (!(await isAdmin())) {
      clearSession();
      throw new Error('このアカウントにはサロン管理者の権限がありません。');
    }
    $('password').value='';
    showAdmin();
    await loadDay();
    await loadBookings();
    await loadBookingControl();
    showMessage('管理者としてログインしました。', 'success');
  });
});

// Password changes are performed directly against Supabase Auth using a fresh authenticated session.
function clearPasswordFields(){
 for(const id of ['password-change-current','password-change-new','password-change-confirm'])$(id).value='';
}
$('password-change-details').addEventListener('toggle',()=>{if(!$('password-change-details').open)clearPasswordFields();});
$('password-change-form').addEventListener('submit',async event=>{
 event.preventDefault();
 const button=$('password-change-btn'), status=$('password-change-status');
 if(button.disabled)return;
 const show=(message,type='error')=>{status.textContent=message;status.className='status '+type;};
 const current=$('password-change-current').value,next=$('password-change-new').value,confirmation=$('password-change-confirm').value;
 if(!current||Array.from(next).length<16||new TextEncoder().encode(next).length>72){show('新しいパスワードは16文字以上・72バイト以内にしてください。');return;}
 if(next!==confirmation){show('新しいパスワードと確認欄が一致していません。');return;}
 if(next===current){show('現在とは異なるパスワードにしてください。');return;}
 if(!confirm('パスワードを変更しますか？変更後は再ログインが必要です。'))return;
 button.disabled=true;show('変更中…','');let fresh=null,updated=false,attempted=false;
 try {
   if(!session?.email||!(await isAdmin()))throw new Error('admin_required');
   fresh=await SalonSecurity.verify(SUPABASE_KEY,await authCall('token?grant_type=password',{email:session.email,password:current}));
   if(!fresh?.access_token)throw new Error('authentication_failed');
   const check=await fetch(SUPABASE_URL+'/rest/v1/rpc/salon_is_admin',{method:'POST',headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+fresh.access_token,'Content-Type':'application/json'},body:'{}'});
   if(!check.ok||await check.json()!==true)throw new Error('admin_required');
   attempted=true;
   const res=await fetch(SUPABASE_URL+'/auth/v1/user',{method:'PUT',headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+fresh.access_token,'Content-Type':'application/json'},body:JSON.stringify({password:next,current_password:current})});
   if(!res.ok){attempted=false;show('変更できませんでした。パスワードの条件や認証設定を確認してください。');return;}
   updated=true;
   let revoked=true;
   try{await authCall('logout?scope=global',null,fresh.access_token);}catch{revoked=false;}
   clearSession();clearPasswordFields();$('password-change-details').open=false;showLogin();
   showMessage(revoked?'パスワードを変更しました。新しいパスワードでログインしてください。':'パスワードを変更しました。新しいパスワードでログインしてください。他の端末のログアウトも確認してください。','success');
   $('message').scrollIntoView({block:'center'});
 }catch{
   show(attempted?'変更結果を確認できませんでした。新しいパスワードでログインできるか確認してください。':'認証できませんでした。現在のパスワードやログイン状態を確認してください。');
 }finally{
   if(fresh?.access_token&&!updated){try{await authCall('logout?scope=local',null,fresh.access_token);}catch{}}
   clearPasswordFields();button.disabled=false;
 }
});

$('logout-btn').addEventListener('click', async () => {
  try { if(session) await authCall('logout', null, session.access_token); } catch(e) { console.warn(e); }
  clearSession();location.reload();
});
async function loadDay() {
  const day=$('day').value;
  if(!day) return;
  $('block-day').value=day;
  $('day-current').textContent='読み込み中...';
  const rows=await api(`salon_open_days?select=day,start_time,end_time,is_open&day=eq.${day}`);
  const current=rows?.[0];
  if(current){
    $('is-open').checked = !!current.is_open;
    $('start').value = current.start_time.slice(0,5);
    $('end').value = current.end_time.slice(0,5);
    $('day-current').textContent = current.is_open ? 'この日は営業日として登録されています。' : 'この日は休業日として登録されています。';
  } else {
    $('is-open').checked = false;
    $('start').value = '09:00'; $('end').value = '17:00';
    $('day-current').textContent='この日は未公開です。営業日にするにはチェックを入れて保存してください。';
  }
  await loadBlocks();
}
$('day').addEventListener('change', () => runAction($('save-day'), loadDay));
$('block-day').addEventListener('change', () => {
  const selected=$('block-day').value;
  if(!selected) return;
  $('day').value=selected;
  runAction($('save-day'), loadDay);
});
$('save-day').addEventListener('click', () => runAction($('save-day'), async () => {
  const day=$('day').value, start=$('start').value, end=$('end').value;
  if(!day || !start || !end || start >= end) throw new Error('日付と営業時間を正しく指定してください。');
  await api('salon_open_days?on_conflict=day', {
    method:'POST', prefer:'resolution=merge-duplicates,return=representation',
    body:{day,start_time:start,end_time:end,is_open:$('is-open').checked}
  });
  await loadDay(); showMessage('営業日の設定を保存しました。公開ページを更新すると反映されます。','success');
}));
$('delete-day').addEventListener('click', () => runAction($('delete-day'), async () => {
  const day=$('day').value;
  if(!day || !confirm(`${day} の営業日登録を削除し、未公開に戻しますか？`)) return;
  await api(`salon_open_days?day=eq.${day}`,{ method:'DELETE' });
  await loadDay();showMessage('営業日を未公開に戻しました。','success');
}));
// 複数日一括設定。確定前に対象日を一覧確認し、再編集した場合は再確認が必要。
let bulkPlan = null;
function localDateString(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function parseLocalDate(day) {
  const [y,m,d] = day.split('-').map(Number);
  const parsed = new Date(y,m-1,d,12);
  if (!Number.isFinite(parsed.getTime()) || localDateString(parsed)!==day) throw new Error('正しい日付を選んでください。');
  return parsed;
}
function clearBulkPreview() {
  bulkPlan = null;
  $('bulk-save').disabled = true;
  $('bulk-result').classList.add('hidden');
  $('bulk-result').textContent = '';
}
for (const field of ['bulk-from','bulk-to','bulk-start','bulk-end','bulk-overwrite']) {
  $(field).addEventListener('change',clearBulkPreview);
}
$('bulk-weekdays').addEventListener('change',clearBulkPreview);
$('bulk-preview').addEventListener('click', () => runAction($('bulk-preview'), async () => {
  clearBulkPreview();
  const first=$('bulk-from').value, last=$('bulk-to').value;
  const startTime=$('bulk-start').value, endTime=$('bulk-end').value;
  if (!first || !last || !startTime || !endTime || startTime>=endTime) throw new Error('期間・営業時間を正しく選択してください。');
  const start=parseLocalDate(first), end=parseLocalDate(last);
  const daysTotal=Math.round((end.getTime()-start.getTime())/86400000)+1;
  if (daysTotal<1 || daysTotal>90) throw new Error('開始日から終了日まで90日以内を選択してください。');
  const weekdays=new Set([...document.querySelectorAll('#bulk-weekdays input:checked')].map(x=>Number(x.value)));
  if (!weekdays.size) throw new Error('営業する曜日を1つ以上選んでください。');
  const targets=[];
  for(let day=new Date(start);day<=end;day.setDate(day.getDate()+1)) {
    if (weekdays.has(day.getDay())) targets.push(localDateString(day));
  }
  if(!targets.length) throw new Error('指定した期間に選択曜日がありません。');
  const existing=await api(`salon_open_days?select=day&day=gte.${first}&day=lte.${last}`);
  const existingSet=new Set(existing.map(row=>row.day));
  const overwrite=$('bulk-overwrite').checked;
  const toSave=targets.filter(day=>overwrite||!existingSet.has(day));
  bulkPlan={first,last,startTime,endTime,overwrite,targets,toSave};
  const skipped=targets.length-toSave.length;
  const preview=$('bulk-result');
  preview.className='status';
  preview.textContent=`対象：${targets.length}日\n登録する日：${toSave.length}日\n既存設定のまま残す日：${skipped}日\n時間：${startTime}〜${endTime}\n\n登録する日付：\n${toSave.length?toSave.join('、'):'（追加なし）'}`;
  $('bulk-save').disabled=toSave.length===0;
}));
$('bulk-save').addEventListener('click', () => runAction($('bulk-save'), async () => {
  if(!bulkPlan?.toSave?.length) throw new Error('先に対象日を確認してください。');
  const plan=bulkPlan;
  if(!confirm(`${plan.toSave.length}日を ${plan.startTime}〜${plan.endTime} の営業日として登録しますか？${plan.overwrite?'\n登録済みの曜日も上書きします。':''}`))return;
  // 送信時点でも既存日を保護する（確認後に別タブで登録される可能性に対応）。
  const rows=await api(`salon_open_days?select=day&day=gte.${plan.first}&day=lte.${plan.last}`);
  const exists=new Set(rows.map(x=>x.day));
  const toSave=plan.overwrite?plan.toSave:plan.toSave.filter(day=>!exists.has(day));
  if(!toSave.length){ clearBulkPreview(); showMessage('登録済みのため、新しく追加する日はありません。','success');return; }
  await api('salon_open_days?on_conflict=day',{
    method:'POST',prefer:'resolution=merge-duplicates,return=representation',
    body:toSave.map(day=>({day,start_time:plan.startTime,end_time:plan.endTime,is_open:true}))
  });
  clearBulkPreview();
  await loadDay();
  showMessage(`${toSave.length}日分の営業日を保存しました。お客様向けページを再読み込みして確認できます。`,'success');
}));

function jstTimestamp(day,time){return `${day}T${time}:00+09:00`;}
$('add-block').addEventListener('click', () => runAction($('add-block'), async () => {
  const day=$('block-day').value,start=$('block-start').value,end=$('block-end').value;
  if(!day || !start || !end || start >= end) throw new Error('予約不可時間の開始・終了を正しく指定してください。');
  await api('salon_time_blocks',{
    method:'POST',prefer:'return=representation',
    body:{start_at:jstTimestamp(day,start),end_at:jstTimestamp(day,end),reason:$('reason').value.trim() || null}
  });
  $('reason').value='';
  await loadBlocks();showMessage('予約不可時間を追加しました。','success');
}));
async function loadBlocks() {
  const day=$('block-day').value;
  if(!day){$('blocks-list').textContent='日付を選択してください。';return;}
  const next=new Date(`${day}T12:00:00+09:00`);
  next.setDate(next.getDate()+1);
  const nextDay=`${next.getFullYear()}-${String(next.getMonth()+1).padStart(2,'0')}-${String(next.getDate()).padStart(2,'0')}`;
  const q=`salon_time_blocks?select=id,start_at,end_at,reason&start_at=gte.${encodeURIComponent(jstTimestamp(day,'00:00'))}&start_at=lt.${encodeURIComponent(jstTimestamp(nextDay,'00:00'))}&order=start_at.asc`;
  const rows=await api(q);
  const list=$('blocks-list');list.replaceChildren();
  if(!rows.length){list.textContent='この日に予約不可時間は登録されていません。';return;}
  const timeFmt=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  for(const item of rows){
    const box=document.createElement('div');box.className='item';
    const info=document.createElement('div');info.className='info';
    const headline=document.createElement('strong');headline.textContent=`${timeFmt.format(new Date(item.start_at))}〜${timeFmt.format(new Date(item.end_at))}`;
    info.appendChild(headline);
    if(item.reason){const small=document.createElement('small');small.textContent=item.reason;info.appendChild(small);}
    const del=document.createElement('button');del.className='danger';del.textContent='削除';
    del.addEventListener('click',()=>runAction(del,async()=>{
      if(!confirm(`${headline.textContent} の予約不可設定を削除しますか？`))return;
      await api(`salon_time_blocks?id=eq.${item.id}`,{method:'DELETE'});
      await loadBlocks();showMessage('予約不可時間を削除しました。','success');
    }));
    box.append(info,del);list.appendChild(box);
  }
}
let weekMonday=null,weekRows=[],weekDraft={},weekMode='tap',weekAnchor=null,weekFull=false,weekBusy=false,weekLoadId=0;
const weekShift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const weekToday=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const weekMondayOf=d=>weekShift(d,-((new Date(d+'T00:00:00Z').getUTCDay()+6)%7));
const weekTime=i=>String(Math.floor(i/2)).padStart(2,'0')+':'+(i%2?'30':'00');
const weekShort=d=>Number(d.slice(5,7))+'/'+Number(d.slice(8));
const weekChanged=()=>weekRows.filter(r=>weekDraft[r.day]!==r.available);
function weekStatus(message,error=false){$('week-status').textContent=message;$('week-status').style.color=error?'#a94d48':'var(--muted)';}
function weekCanLeave(){return !weekChanged().length||confirm('保存していない変更があります。取り消して移動しますか？');}
function weekSetMode(mode){weekMode=mode;weekAnchor=null;for(const v of ['tap','on','off'])$('week-mode-'+v).setAttribute('aria-pressed',String(mode===v));$('week-instruction').textContent=mode==='tap'?'マスをタップして切り替えます。':'同じ日の最初と最後のマスを順にタップしてください。';weekRender();}
function weekIsPast(day,i){return day===weekToday()&&Date.parse(day+'T00:00:00+09:00')+(i+1)*1800000<=Date.now();}
function weekRender(){
 const root=$('week-grid');root.replaceChildren();
 if(!weekRows.length){$('week-save').disabled=true;$('week-undo').disabled=true;return;}
 const make=(tag,cls,label)=>{const x=document.createElement(tag);x.className=cls;x.textContent=label;return x};
 root.append(make('div','wh','時間'));
 const weekdays=['月','火','水','木','金','土','日'];
 for(let j=0;j<weekRows.length;j++){const r=weekRows[j];const h=make('div','wh'+(j===5?' sat':j===6?' sun':''),weekShort(r.day));h.append(document.createElement('br'),make('span','week-day-count',weekdays[j]));root.append(h);}
 let first=weekFull?0:16,last=weekFull?48:38;
 if(!weekFull)for(const r of weekRows)for(let i=0;i<48;i++)if(weekDraft[r.day][i]==='1'||r.booked[i]!=='0'){first=Math.min(first,i);last=Math.max(last,i+1);}
 for(let i=first;i<last;i++){
  root.append(make('div','wt',weekTime(i)));
  for(const r of weekRows){
   const booked=r.booked[i],available=weekDraft[r.day][i]==='1',past=!r.editable||weekIsPast(r.day,i);
   const status=booked==='2'?'予約済み':booked==='1'?'仮受付':available?'出勤可能':'受付不可';
   const c=make('button','wc'+(booked==='2'?' confirmed':booked==='1'?' pending':available?' free':past?' past':'')+(weekAnchor?.day===r.day&&weekAnchor.i===i?' anchor':''),booked==='2'?'済':booked==='1'?'仮':'');
   c.type='button';c.disabled=weekBusy||past||booked!=='0';c.setAttribute('aria-label',r.day+' '+weekTime(i)+' '+status);c.setAttribute('aria-pressed',String(available));c.title=r.day+' '+weekTime(i)+' '+status;
   c.addEventListener('click',()=>weekCell(r.day,i));root.append(c);
  }
 }
 const count=weekRows.reduce((n,r)=>n+[...weekDraft[r.day]].filter((v,i)=>v==='1'&&r.booked[i]==='0'&&r.day>=weekToday()&&!weekIsPast(r.day,i)).length,0);
 const changed=weekChanged().length;
 $('week-summary').textContent='未予約の出勤可能時間：'+(count/2)+'時間'+(changed?' ／ 未保存 '+changed+'日':' ／ 保存済み')+(weekRows.some(r=>!r.editable&&r.day>=weekToday())?'（編集できない日は個別設定で確認）':'');
 $('week-save').disabled=weekBusy||!changed;$('week-undo').disabled=weekBusy||!changed;
}
function weekCell(day,i){
 const r=weekRows.find(x=>x.day===day);if(!r||weekBusy||!r.editable||r.booked[i]!=='0'||weekIsPast(day,i))return;
 const a=weekDraft[day].split('');
 if(weekMode==='tap'){a[i]=a[i]==='1'?'0':'1';}
 else if(!weekAnchor||weekAnchor.day!==day){weekAnchor={day,i};$('week-instruction').textContent=weekShort(day)+' '+weekTime(i)+' を選択中。最後のマスをタップ。';weekRender();return;}
 else {for(let n=Math.min(weekAnchor.i,i);n<=Math.max(weekAnchor.i,i);n++)if(r.booked[n]==='0'&&!weekIsPast(day,n))a[n]=weekMode==='on'?'1':'0';weekAnchor=null;$('week-instruction').textContent='同じ日の最初と最後のマスを順にタップしてください。';}
 weekDraft[day]=a.join('');weekRender();weekStatus('保存ボタンを押すと反映されます。');
}
function weekAccept(rows){if(!Array.isArray(rows)||rows.length!==7||rows.some(r=>!/^[01]{48}$/.test(r.available)||!/^[012]{48}$/.test(r.booked)))throw Error('週間データの形式が正しくありません。');weekRows=rows;weekDraft=Object.fromEntries(rows.map(r=>[r.day,r.available]));weekAnchor=null;weekRender();}
async function weekLoad(monday=weekMonday||weekMondayOf(weekToday()),force=false){
 if(!session||weekBusy)return;if(weekChanged().length&&!force)return;
 const id=++weekLoadId;weekBusy=true;weekRender();weekStatus('読み込み中…');
 for(const key of ['prev','next','today','reload'])$('week-'+key).disabled=true;
 try{const rows=await api('rpc/salon_admin_week_availability',{method:'POST',body:{p_monday:monday}});if(id!==weekLoadId||!session)return;weekMonday=monday;$('week-title').textContent=weekShort(monday)+'〜'+weekShort(weekShift(monday,6));weekAccept(rows);weekStatus('');}
 catch(e){weekStatus('読み込みに失敗：'+e.message,true);}
 finally{if(id===weekLoadId){weekBusy=false;for(const key of ['prev','next','today','reload'])$('week-'+key).disabled=false;weekRender();}}
}
function weekNavigate(target){if(!weekCanLeave())return;weekLoad(target,true);}
$('week-prev').addEventListener('click',()=>weekNavigate(weekShift(weekMonday||weekMondayOf(weekToday()),-7)));
$('week-next').addEventListener('click',()=>weekNavigate(weekShift(weekMonday||weekMondayOf(weekToday()),7)));
$('week-today').addEventListener('click',()=>weekNavigate(weekMondayOf(weekToday())));
$('week-reload').addEventListener('click',()=>{if(weekCanLeave())weekLoad(weekMonday||weekMondayOf(weekToday()),true);});
$('week-full').addEventListener('click',()=>{weekFull=!weekFull;$('week-full').textContent=weekFull?'通常時間に戻す':'全時間を表示';$('week-full').setAttribute('aria-pressed',String(weekFull));weekRender();});
for(const mode of ['tap','on','off'])$('week-mode-'+mode).addEventListener('click',()=>weekSetMode(mode));
$('week-undo').addEventListener('click',()=>{if(!weekCanLeave())return;weekAccept(weekRows);weekStatus('変更を取り消しました。');});
$('week-save').addEventListener('click',async()=>{
 const changed=weekChanged();if(!changed.length||weekBusy)return;
 if(!confirm(changed.length+'日分の営業可能時間を保存しますか？ 既存の予約は削除されません。'))return;
 weekBusy=true;weekRender();weekStatus('保存中…');for(const key of ['prev','next','today','reload'])$('week-'+key).disabled=true;
 try{const rows=await api('rpc/salon_admin_save_week_availability',{method:'POST',body:{p_monday:weekMonday,p_changes:changed.map(r=>({day:r.day,version:r.version,available:weekDraft[r.day]}))}});weekAccept(rows);weekStatus('保存しました。');await loadDay().catch(()=>{});}
 catch(e){weekStatus('保存できませんでした：'+e.message,true);}
 finally{weekBusy=false;for(const key of ['prev','next','today','reload'])$('week-'+key).disabled=false;weekRender();}
});
$('hours-fold').addEventListener('toggle',()=>{if($('hours-fold').open&&session&&!weekChanged().length)weekLoad();});
$('legacy-hours-fold').addEventListener('toggle',()=>{if(!$('legacy-hours-fold').open&&session&&!weekChanged().length)weekLoad();});
window.addEventListener('focus',()=>{if(session&&$('hours-fold').open&&!weekChanged().length)weekLoad();});
window.addEventListener('beforeunload',event=>{if(weekChanged().length){event.preventDefault();event.returnValue='';}});


(async function init(){
  $('day').value=fmtToday();
  $('block-day').value=fmtToday();
  $('bulk-from').value=fmtToday();
  const until=parseLocalDate(fmtToday()); until.setDate(until.getDate()+27);
  $('bulk-to').value=localDateString(until);
  try {
    const stored=sessionStorage.getItem(authStore);
    if(stored&&SalonSecurity.fresh()){ session=JSON.parse(stored); if(SalonSecurity.aal(session.access_token)==='aal2'&&await isAdmin()){showAdmin();await loadDay();await loadBookings();await loadBookingControl();}else{clearSession();showLogin();} }
  } catch(e) {clearSession();showLogin();}
  if(!session)SalonSecurity.clear();
})();
SalonSecurity.protect(()=>{clearSession();location.reload();});

// 管理者にのみ公開される予約一覧。氏名・連絡先は公開ページでは取得しない。
const statusText = { pending:'仮受付',confirmed:'承認済み',declined:'お断り',cancelled:'取消' };
function bookingDate(t) {
  return new Intl.DateTimeFormat('ja-JP',{
    timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).format(new Date(t));
}
function bookingField(container, label, value) {
  const line=document.createElement('div');line.className='muted';
  const title=document.createElement('strong');title.textContent=label+'：';
  const text=document.createElement('span');text.textContent=String(value ?? '');
  line.append(title,text);container.append(line);
}
// Reflect the selected management section in the persistent bottom navigation.
function syncSalonNavigation(){
 const target=document.getElementById(location.hash.slice(1));
 const key=target?.closest('#settings-view')?'settings':target?.closest('#extra-sales-panel')?'sales':'booking';
 const nav=document.querySelector('.salon-bottom-nav');
 if(!nav)return;
 for(const link of nav.querySelectorAll('a')){
  if(link.classList.contains('nav-'+key))link.setAttribute('aria-current','page');
  else link.removeAttribute('aria-current');
 }
}
window.addEventListener('hashchange',syncSalonNavigation);
syncSalonNavigation();

let bookingPage=0,bookingLoadId=0;
const linkedBooking=new URLSearchParams(location.search).get('booking');
if(linkedBooking&&/^\d+$/.test(linkedBooking)){
 $('booking-filter').append(new Option('指定の予約','linked'));$('booking-filter').value='linked';
}
function bookingListQuery(filter,page,now=new Date()){
 const today=new Date(now.getTime()+9*3600000).toISOString().slice(0,10);
 const tomorrow=new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10);
 const lo=encodeURIComponent(today+'T00:00:00+09:00'),hi=encodeURIComponent(tomorrow+'T00:00:00+09:00');
 let q='';let order='start_at.asc,id.asc';
 if(filter==='active')q='&status=in.(pending,confirmed)&or=(status.eq.pending,attendance_status.eq.unmarked,and(attendance_status.eq.completed,salon_payments.is.null))';
 else if(filter==='pending')q='&status=eq.pending';
 else if(filter==='today')q='&start_at=gte.'+lo+'&start_at=lt.'+hi;
 else if(filter==='future')q='&start_at=gte.'+hi+'&status=in.(pending,confirmed)';
 else if(filter==='past'){q='&start_at=lt.'+lo;order='start_at.desc,id.desc';}
 else if(filter==='unmarked')q='&status=eq.confirmed&attendance_status=eq.unmarked&start_at=lte.'+encodeURIComponent(now.toISOString());
 else if(filter==='linked')q='&id=eq.'+encodeURIComponent(linkedBooking);
 return q+'&order='+order+'&limit=101&offset='+page*100;
}
async function loadBookings() {
  const request=++bookingLoadId,filter=$('booking-filter').value;
  $('booking-prev').disabled=true;$('booking-next').disabled=true;
  const list=$('booking-list');
  list.replaceChildren();list.textContent='読み込み中...';
  try {
    const rows=await api(
      'salon_bookings?select=id,booking_number,booking_source,customer_id,customer_name,customer_name_kana,attendance_status,visit_type,acquisition_source,acquisition_other,phone,contact_method,email,instagram_id,menu_name,price_yen,off_choice,start_at,end_at,status,customer_notes,admin_notes,created_at'+(filter==='active'?',salon_payments()':'')+bookingListQuery(filter,bookingPage)
    );
    const showing=rows.slice(0,100);let payments=new Map(),paymentKnown=true;
    try{payments=await bookingPaymentMap(showing.map(b=>b.id));}catch(e){paymentKnown=false;}
    if(request!==bookingLoadId)return;
    $('booking-list-note').textContent=(filter==='past'?'施術日時の新しい順':'施術日時の早い順')+' ／ '+(showing.length?(bookingPage*100+1)+'〜'+(bookingPage*100+showing.length)+'件目':'0件');
    $('booking-pages').hidden=bookingPage===0&&rows.length<=100;
    $('booking-prev').disabled=bookingPage===0;$('booking-next').disabled=rows.length<=100;
    list.replaceChildren();
    if (!showing.length) {list.textContent='現在、該当する予約はありません。';return;}
    for (const b of showing) {
      const card=document.createElement('div');
      card.className='item';card.style.display='block';
      const title=document.createElement('strong');
      title.textContent=`${b.booking_number || '受付番号発行中'}  /  ${statusText[b.status] || b.status}`;
      card.append(title);
      bookingStateLine(card,b,payments.get(String(b.id)),paymentKnown);
      bookingField(card,'日時',`${bookingDate(b.start_at)} 〜 ${bookingDate(b.end_at)}`);
      bookingField(card,'メニュー',`${b.menu_name}（${Number(b.price_yen).toLocaleString()}円）`);
      bookingField(card,'予約経路',({web:'この予約サイト',verbal:'口頭・DM・電話',other_site:'他社サイト'})[b.booking_source] || '未登録');
      bookingField(card,'お名前',b.customer_name);
      if (b.customer_name_kana) bookingField(card,'フリガナ',b.customer_name_kana);
      bookingField(card,'初回・再来',({first:'初回',repeat:'再来'})[b.visit_type] || '未登録（変更前の予約）');
      if(b.visit_type==='first') bookingField(card,'当サロンを知ったきっかけ',b.acquisition_source==='その他'?'その他：'+(b.acquisition_other||''):b.acquisition_source||'未登録');
      bookingField(card,'電話',b.phone);
      bookingField(card,'連絡方法',b.contact_method==='instagram' ? 'Instagram DM' : 'メール');
      if (b.instagram_id) bookingField(card,'Instagram ID','@' + b.instagram_id);
      if (b.email) bookingField(card,'メールアドレス',b.email);
      bookingField(card,'オフ',({yes:'あり',no:'なし',unknown:'相談'})[b.off_choice] || b.off_choice);
      if (b.customer_notes) bookingField(card,'ご要望',b.customer_notes);
      if (b.admin_notes) bookingField(card,'管理メモ',b.admin_notes);
      if (b.status==='pending') {
        const actions=document.createElement('div');actions.className='row';actions.style.marginTop='10px';
        for (const [status,text,clazz] of [['confirmed','承認する',''],['declined','お断り','danger']]) {
          const btn=document.createElement('button');btn.className=clazz;btn.textContent=text;
          btn.addEventListener('click',()=>runAction(btn,async()=>{
            if(!confirm(`${b.booking_number} を「${text}」に変更しますか？\n${status==='confirmed'&&b.booking_source==='web'&&typeof salonMailEnabled==='boolean'&&salonMailEnabled?'確定メールが自動送信されます。':'お客様への連絡は別途必要です。'}`))return;
            const changed=await api(`salon_bookings?id=eq.${b.id}&status=eq.pending`, {
              method:'PATCH',prefer:'return=representation',body:{status}
            });
            if (!changed?.length)throw new Error('ほかの操作で状態が変わりました。再読み込みしてください。');
            await loadBookings();
            const autoEmail=(status==='confirmed'&&b.booking_source==='web'&&typeof salonMailEnabled==='boolean'&&salonMailEnabled);
            showMessage('予約を'+text+'に変更しました。'
              +(autoEmail?'確定メールの送信予約を登録しました。配信状況を確認してください。':'お客様へ手動で連絡してください。'),'success');
          }));
          actions.append(btn);
        }
        card.append(actions);
      }
     if (b.status === 'pending' || b.status === 'confirmed') {
        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'danger';
        cancelBtn.textContent = '予約をキャンセル';
        cancelBtn.style.marginTop = '10px';

        cancelBtn.addEventListener('click', () => runAction(cancelBtn, async () => {
          if (!confirm(`${b.booking_number} をキャンセルしますか？\nお客様への連絡は別途必要です。`)) return;

          await api('rpc/salon_admin_cancel_booking', {
            method: 'POST',
            body: { p_booking_id: b.id }
          });

          await loadBookings();
          showMessage('予約をキャンセルしました。お客様へ連絡してください。', 'success');
        }));

        card.append(cancelBtn);
     }
      
if (b.status === 'pending' || b.status === 'confirmed') {
  const moveBtn = document.createElement('button');
  moveBtn.className = 'secondary';
  moveBtn.textContent = '予約日時を変更';
  moveBtn.style.margin = '10px 0 0 8px';

  const editor = document.createElement('div');
  editor.className = 'status hidden';

  const dayInput = document.createElement('input');
  dayInput.type = 'date';
  dayInput.value = new Date(
    new Date(b.start_at).getTime() + 32400000
  ).toISOString().slice(0, 10);

  const timeInput = document.createElement('input');
  timeInput.type = 'time';
  timeInput.step = '1800';
  timeInput.value = new Date(
    new Date(b.start_at).getTime() + 32400000
  ).toISOString().slice(11, 16);

  const dayLabel = document.createElement('label');
  dayLabel.textContent = '変更先の日付';

  const timeLabel = document.createElement('label');
  timeLabel.textContent = '変更先の開始時間';

  const saveBtn = document.createElement('button');
  saveBtn.textContent = 'この日時に変更する';
  saveBtn.style.marginTop = '12px';

  const note = document.createElement('p');
  note.className = 'muted';
  note.textContent = '変更後はお客様へ連絡してください。';

  editor.append(
    dayLabel, dayInput,
    timeLabel, timeInput,
    saveBtn, note
  );

  moveBtn.addEventListener('click', () => {
    editor.classList.toggle('hidden');
  });

  saveBtn.addEventListener('click', () =>
    runAction(saveBtn, async () => {
      if (!dayInput.value || !timeInput.value) {
        throw new Error('日時を入力してください。');
      }

      if (!confirm(
        `${b.booking_number} を ${dayInput.value} ${timeInput.value} に変更しますか？`
      )) return;

      await api('rpc/salon_admin_reschedule_booking', {
        method: 'POST',
        body: {
          p_booking_id: b.id,
          p_day: dayInput.value,
          p_time: timeInput.value
        }
      });

      await loadBookings();
      showMessage(
        '日時を変更しました。お客様へ連絡してください。',
        'success'
      );
    })
  );

  card.append(moveBtn, editor);
}
      // STEP 40: 管理者に限り、予約変更と提案の履歴を表示する。
      const historyPanel = document.createElement('details');
      historyPanel.style.marginTop = '12px';
      const historyHeading = document.createElement('summary');
      historyHeading.textContent = '変更履歴を見る';
      historyHeading.style.fontWeight = '600';
      historyHeading.style.cursor = 'pointer';
      const historyContent = document.createElement('div');
      historyContent.className = 'muted';
      historyContent.style.marginTop = '10px';
      historyContent.setAttribute('aria-live', 'polite');
      historyContent.textContent = '開くと履歴を読み込みます。';
      historyPanel.append(historyHeading, historyContent);

      const historyTypes = {
        rescheduled: '予約日時の変更',
        status_changed: '予約状態の変更',
        proposal_saved: '別日時の提案を保存',
        proposal_accepted: '日時の提案を確定',
        proposal_withdrawn: '日時の提案を取り下げ'
      };
      function historyJstDate(value) {
        if (!value) return '記録なし';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '日時不明';
        return new Intl.DateTimeFormat('ja-JP', {
          timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit',
          day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).format(date);
      }
      historyPanel.addEventListener('toggle', async () => {
        if (!historyPanel.open) return;
        historyContent.textContent = '変更履歴を読み込み中...';
        try {
          const events = await api('rpc/salon_admin_booking_history', {
            method: 'POST', body: { p_booking_id: b.id }
          });
          if (!historyPanel.open) return;
          historyContent.replaceChildren();
          if (!events?.length) {
            historyContent.textContent = '記録された変更履歴はありません。';
            return;
          }
          for (const entry of events) {
            const eventBox = document.createElement('div');
            eventBox.className = 'status';
            eventBox.style.margin = '8px 0';
            eventBox.style.background = '#f6f1eb';

            const heading = document.createElement('strong');
            heading.textContent = historyTypes[entry.event_type] || entry.event_type || '変更';
            eventBox.append(heading);

            const operationTime = document.createElement('div');
            operationTime.textContent = '操作日時：' + historyJstDate(entry.event_time);
            eventBox.append(operationTime);

            if (entry.old_start_at || entry.new_start_at) {
              const targetTime = document.createElement('div');
              targetTime.textContent = '対象日時：' + historyJstDate(entry.old_start_at)
                + ' → ' + historyJstDate(entry.new_start_at);
              eventBox.append(targetTime);
            }
            if (entry.old_status && entry.new_status
                && entry.old_status !== entry.new_status) {
              const statusChange = document.createElement('div');
              statusChange.textContent = '予約状態：'
                + (statusText[entry.old_status] || entry.old_status)
                + ' → ' + (statusText[entry.new_status] || entry.new_status);
              eventBox.append(statusChange);
            }
            historyContent.append(eventBox);
          }
        } catch (error) {
          if (historyPanel.open) {
            historyContent.textContent = '変更履歴を取得できません：' + error.message;
          }
        }
      });
      card.append(historyPanel);

      const customerLinkRow=document.createElement('div');
      customerLinkRow.className='booking-customer-link-row';
      if(b.customer_id&&(b.visit_type==='repeat'||b.attendance_status==='completed')){
        const link=document.createElement('a');
        link.className='booking-customer-link';
        link.href='./customers.html?customer='+encodeURIComponent(b.customer_id);
        link.textContent='お客様のカルテを開く';
        customerLinkRow.append(link);
      }else{
        const unavailable=document.createElement('button');
        unavailable.type='button';unavailable.className='secondary booking-customer-link';unavailable.disabled=true;
        unavailable.textContent=b.visit_type==='first'?'カルテ未作成（新規）':'カルテ未紐付け';
        customerLinkRow.append(unavailable);
      }
      card.append(customerLinkRow);
      list.append(card);
    }
  } catch(e) {
    if(request!==bookingLoadId)return;
    list.textContent='予約一覧を取得できません：'+e.message;
    console.error(e);
  }
}
// お客様向け予約受付を管理するスイッチ。
let bookingAccepting=false;
async function loadBookingControl() {
  const rows=await api('salon_booking_control?select=accepting&id=eq.true');
  bookingAccepting=!!rows?.[0]?.accepting;
  $('booking-switch-state').textContent=bookingAccepting?'ON（申請できる）':'OFF（申請停止中）';
  $('booking-toggle').textContent=bookingAccepting?'予約受付をOFFにする':'予約受付をONにする';
}
$('booking-toggle').addEventListener('click',()=>runAction($('booking-toggle'),async()=>{
  const next=!bookingAccepting;
  if(!confirm(next?'予約受付をONにしますか？\nURLを知っている方は誰でも予約申請できます。公開前に確認する場合は、ご自身のメールアドレスで申請してください。':'予約受付をOFFにしますか？'))return;
  await api('salon_booking_control?id=eq.true',{
    method:'PATCH',prefer:'return=representation',
    body:{accepting:next,updated_at:new Date().toISOString()}
  });
  await loadBookingControl();
  showMessage(next?'予約受付をONにしました。':'予約受付をOFFにしました。','success');
}));

$('booking-filter').addEventListener('change',()=>{bookingPage=0;loadBookings();});
$('booking-prev').addEventListener('click',()=>{if(bookingPage>0){bookingPage--;loadBookings();}});
$('booking-next').addEventListener('click',()=>{bookingPage++;loadBookings();});
$('reload-bookings').addEventListener('click',()=>runAction($('reload-bookings'),loadBookings));


