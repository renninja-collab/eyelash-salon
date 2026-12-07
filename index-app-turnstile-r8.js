
'use strict';
const SUPABASE_URL='https://jpiyjtwdnqgfjdvmvxgq.supabase.co';
const SUPABASE_KEY='sb_publishable_0WJdc3bQYjImcdamMrF4aw_T-bOzFAk';
const $=id=>document.getElementById(id);
const pad=n=>String(n).padStart(2,'0');
const jstToday=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const [jy,jm,jd]=jstToday.split('-').map(Number);const today=new Date(jy,jm-1,jd);
const maxDay=new Date(jy,jm-1,jd+90);
let view=new Date(today.getFullYear(),today.getMonth(),1);
let openDays=new Set(), menus=[], selectedDay='', selectedTime='', loading=false, slotRequest=0;
let calendarRequest=0, availableDays=new Set(), calendarPending=false, calendarError=false;
let bookingAccepting=false, bookingPolicyVersion=null, bookingPolicyReady=false;
const TURNSTILE_SITE_KEY='0x4AAAAAAGdzRlE6Ocv6FJwF';
let turnstileWidget=null,turnstileToken='',turnstileLoading=false;
function syncSubmit(){
 $('submit-btn').disabled=loading||!bookingAccepting||!bookingPolicyReady||!turnstileToken;
 $('turnstile-retry').disabled=loading||turnstileLoading;
}
function securityStatus(message,token=''){
 turnstileToken=token;
 $('turnstile-status').textContent=message;
 syncSubmit();
}
function securityFailure(code){
 turnstileLoading=false;
 const safeCode=/^[0-9]{6}$|^SCRIPT_LOAD$|^SCRIPT_INIT$|^WIDGET_INIT$|^RESET_FAILED$/.test(String(code))?String(code):'UNKNOWN';
 securityStatus('セキュリティ認証に接続できません（コード：'+safeCode+'）。認証をやり直すか、ページを再読み込みしてください。');
}
function mountTurnstile(){
 if(turnstileWidget!==null){turnstileLoading=false;syncSubmit();return;}
 try{
  turnstileWidget=window.turnstile.render($('turnstile-widget'),{
   sitekey:TURNSTILE_SITE_KEY,action:'salon_booking',
   callback:token=>securityStatus('セキュリティ認証が完了しました。',token),
   'error-callback':code=>{securityFailure(code);return true;},
   'expired-callback':()=>securityStatus('認証の有効期限が切れました。再認証しています。')
  });
  turnstileLoading=false;syncSubmit();
 }catch(err){
  console.error('Turnstile render failed',err);
  securityFailure('WIDGET_INIT');
  const detail=String(err?.message||err).replace(/[\r\n]+/g,' ').slice(0,240);
  $('turnstile-status').textContent+=' 詳細：'+detail+'（予約画面 R7）';
 }
}
function ensureTurnstile(){
 if(turnstileWidget!==null||turnstileLoading)return;
 turnstileLoading=true;
 securityStatus('セキュリティ認証を準備しています...');
 const start=()=>{
  if(typeof window.turnstile?.render==='function')mountTurnstile();
  else securityFailure('SCRIPT_INIT');
 };
 if(document.readyState==='complete')start();
 else window.addEventListener('load',start,{once:true});
}
function retryTurnstile(){
 if(loading||turnstileLoading)return;
 if(turnstileWidget===null){ensureTurnstile();return;}
 securityStatus('セキュリティ認証をやり直しています...');
 try{window.turnstile.reset(turnstileWidget);}catch{securityFailure('RESET_FAILED');}
}
$('turnstile-retry').addEventListener('click',retryTurnstile);
async function submitVerifiedBooking(booking,token){
 const res=await fetch(SUPABASE_URL+'/functions/v1/salon-booking-submit',{
  method:'POST',headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json'},
  body:JSON.stringify({booking,token})
 });
 const raw=await res.text();let data=null;try{data=raw?JSON.parse(raw):null;}catch{data=raw;}
 if(!res.ok)throw new Error(typeof data?.message==='string'?data.message:'通信に失敗しました。');
 return data;
}
const policySectionIds=['booking','cancellation','payment','treatment'];
function jstDay(d){return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;}
async function api(path,opts={}){
 const res=await fetch(`${SUPABASE_URL}/rest/v1/${path}`,{
   method:opts.method||'GET',headers:{apikey:SUPABASE_KEY,...(opts.body?{'Content-Type':'application/json'}:{})},
   ...(opts.body?{body:JSON.stringify(opts.body)}:{})
 });
 const raw=await res.text();let data=null;
 try{data=raw?JSON.parse(raw):null;}catch{data=raw;}
 if(!res.ok)throw new Error(typeof data?.message==='string'?data.message:'通信に失敗しました。');
 return data;
}
async function getAccepting() {
 try {
  const rows = await api('salon_booking_control?select=accepting');
  bookingAccepting = !!rows?.[0]?.accepting;
  syncSubmit();
  $('reception-state').textContent = bookingAccepting
   ? 'ご予約申請を受け付けています。'
   : '現在、予約申請の受付は停止しています。空き枠はご確認いただけます。';
 } catch (error) {
  bookingAccepting=false;
  $('submit-btn').disabled=true;
  $('reception-state').textContent='受付状況の読み込みに失敗したため、申請を停止しています。';
  console.error(error);
 }
}
async function getPolicy() {
 try {
  const rows=await api('salon_booking_policy?select=version,sections,is_published');
  const published=rows?.[0];
  const area=$('booking-policy-area'),holder=$('booking-policy-sections');
  holder.replaceChildren();
  bookingPolicyReady=false;
  bookingPolicyVersion=null;
  if(!published?.is_published || !Array.isArray(published.sections)
     || published.sections.length!==4
     || published.sections.some((part,i)=>part.id!==policySectionIds[i]||!part.title||!part.body)){
    area.classList.add('hidden');
    $('submit-btn').disabled=true;
    $('reception-state').textContent='注意事項を準備中のため、予約申請を停止しています。';
    return;
  }
  for(const section of published.sections){
    const card=document.createElement('div');
    card.style.cssText='padding:15px 0;border-top:1px solid var(--line)';
    const heading=document.createElement('h3');
    heading.textContent='【'+section.title+'】';
    heading.style.cssText='font-size:16px;margin:0 0 12px;font-weight:700';
    const body=document.createElement('div');
    body.textContent=section.body;
    body.style.cssText='font-size:14px;line-height:1.85;white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:14px';
    const consent=document.createElement('div');consent.className='consent';
    consent.style.cssText='background:#f7f1eb;border-radius:10px;padding:12px';
    const checkbox=document.createElement('input');
    checkbox.type='checkbox';checkbox.id='policy-check-'+section.id;checkbox.required=true;
    checkbox.name='policy-agreement-'+section.id;
    const label=document.createElement('label');label.htmlFor=checkbox.id;
    label.textContent='「'+section.title+'」の内容を確認し、同意します（必須）';
    consent.append(checkbox,label);
    card.append(heading,body,consent);holder.append(card);
  }
  bookingPolicyVersion=published.version;
  bookingPolicyReady=true;
  area.classList.remove('hidden');
  syncSubmit();
 } catch(error) {
  bookingPolicyReady=false;
  bookingPolicyVersion=null;
  bookingAccepting=false;
  $('submit-btn').disabled=true;
  $('reception-state').textContent='注意事項を読み込めないため、申請を停止しています。';
  console.error(error);
 }
}
const weekend=day=>!!day&&[0,6].includes(new Date(day+'T12:00:00+09:00').getUTCDay());
const bookingPrice=(m,day,visit=$('visit-type').value)=>Number((visit==='repeat'?(m?.repeat_price_yen??m?.price_yen):m?.price_yen)||0)+(weekend(day)?500:0);
const priceLabel=(m,day)=>{const first=bookingPrice(m,day,'first'),repeat=bookingPrice(m,day,'repeat');return !$('visit-type').value&&first!==repeat?'新規 '+first.toLocaleString()+'円／再来 '+repeat.toLocaleString()+'円':bookingPrice(m,day).toLocaleString()+'円';};
function updateBookingSummary(){
 if(!selectedDay||!selectedTime)return;
 const item=menus.find(x=>x.name===$('menu').value);
 $('summary').textContent=selectedDay.replaceAll('-','/')+' '+selectedTime+'開始 ｜ '+(item?.name||'')+' ｜ '+(item?priceLabel(item,selectedDay):'')+(weekend(selectedDay)?'（土日＋500円含む）':'');
}
function updateMenuPrices(){
 const sel=$('menu');
 for(const option of sel.options){const m=menus.find(x=>x.name===option.value);if(m)option.textContent=m.name+'｜'+priceLabel(m,selectedDay);}
 const m=menus.find(x=>x.name===sel.value);
 $('menu-note').textContent=!selectedDay?'平日料金を表示しています。土日は全メニュー＋500円です。':(weekend(selectedDay)?'土日料金（＋500円）':'平日料金')+(m?'：'+priceLabel(m,selectedDay)+'（所要時間 '+m.duration_minutes+'分）':'');
}
async function getMenus(){
 try {menus=await api('salon_menus?select=name,price_yen,repeat_price_yen,duration_minutes&is_active=eq.true&order=display_order.asc');
 const menu=$('menu');menu.replaceChildren();
 const placeholder=new Option('メニューを選択してください','');menu.append(placeholder);
 for(const m of menus){menu.append(new Option(`${m.name}｜${Number(m.price_yen).toLocaleString()}円`,m.name));}updateMenuPrices();
 }catch(e){$('menu').innerHTML='<option value="">メニューを読み込めませんでした</option>';console.error(e);}
}
async function refreshCalendar(){
 const request=++calendarRequest, menu=$('menu').value;
 const year=view.getFullYear(),month=view.getMonth();
 availableDays=new Set();calendarError=false;calendarPending=!!menu;
 render();
 if(!menu){$('calendar-status').textContent='先にメニューを選択してください。';return;}
 $('calendar-status').textContent='選択したメニューの空き日を確認しています…';
 const current=()=>request===calendarRequest&&menu===$('menu').value&&year===view.getFullYear()&&month===view.getMonth();
 try{
  const rows=await api('salon_open_days?select=day&is_open=eq.true&day=gte.'+jstDay(new Date(year,month,1))+'&day=lte.'+jstDay(new Date(year,month+1,0)));
  if(!current())return;
  if(!Array.isArray(rows))throw Error('営業日の取得に失敗');
  openDays=new Set(rows.map(x=>x.day));
  const candidates=[...openDays].filter(day=>day>jstToday&&day<=jstDay(maxDay)).sort();
  const available=new Set();let failed=false,cursor=0;
  async function worker(){
   while(current()&&cursor<candidates.length){
    const day=candidates[cursor++];
    try{
     const slots=await api('rpc/salon_available_slots',{method:'POST',body:{p_day:day,p_menu_name:menu}});
     if(!current())return;
     if(!Array.isArray(slots))throw Error('空き時間の取得に失敗');
     if(slots.some(x=>typeof x.slot_time==='string'&&x.slot_time.length>0))available.add(day);
    }catch(e){if(current())failed=true;}
   }
  }
  await Promise.all(Array.from({length:Math.min(4,candidates.length)},worker));
  if(!current())return;
  availableDays=available;calendarError=failed;
 }catch(e){if(!current())return;calendarError=true;}
 if(!current())return;
 calendarPending=false;
 $('calendar-status').textContent=calendarError?'一部の空き日を確認できませんでした。再確認してください。':availableDays.size?'○：選択したメニューで予約できる日です。':'この月は選択したメニューの空き枠がありません。';
 render();
}
function render(){
 $('month').textContent=`${view.getFullYear()}年 ${view.getMonth()+1}月`;
 const root=$('days');root.replaceChildren();
 const offset=(new Date(view.getFullYear(),view.getMonth(),1).getDay()+6)%7;
 for(let i=0;i<offset;i++)root.append(document.createElement('span'));
 const count=new Date(view.getFullYear(),view.getMonth()+1,0).getDate();
 for(let n=1;n<=count;n++){
  const d=new Date(view.getFullYear(),view.getMonth(),n),day=jstDay(d);
  const b=document.createElement('button');b.type='button';b.className='day'+(selectedDay===day?' selected':'');
  const available=!!$('menu').value&&!calendarPending&&d>today&&d<=maxDay&&availableDays.has(day);
  b.disabled=loading||!available;b.innerHTML=`<span>${n}</span><small>${available?(weekend(day)?'○ +500':'○'):'・'}</small>`;
  b.addEventListener('click',()=>pickDay(day));root.append(b);
 }
 $('calendar-retry').hidden=!calendarError||calendarPending;
 $('calendar-retry').disabled=loading||calendarPending;
 $('prev').disabled=loading||(view.getFullYear()===today.getFullYear()&&view.getMonth()===today.getMonth());
 $('next').disabled=loading||(view.getFullYear()===maxDay.getFullYear()&&view.getMonth()===maxDay.getMonth());
}
function resetSelection(){slotRequest++;selectedDay='';selectedTime='';updateMenuPrices();$('request-panel').classList.add('hidden');$('slots').className='muted';$('slots').textContent=$('menu').value?'日付を選んでください。':'先にメニューを選択してください。';}
async function pickDay(day){if(loading||calendarPending||!availableDays.has(day))return;selectedDay=day;selectedTime='';updateMenuPrices();$('request-panel').classList.add('hidden');render();await loadSlots();}
async function loadSlots(){
 if(!selectedDay)return;
 const day=selectedDay,request=++slotRequest,menu=$('menu').value,root=$('slots');root.className='muted';root.textContent='空き時間を読み込んでいます...';
 if(!menu){root.textContent='先にメニューを選択してください。';return;}
 try{
 const rows=await api('rpc/salon_available_slots',{method:'POST',body:{p_day:day,p_menu_name:menu}});
 if(request!==slotRequest||day!==selectedDay||menu!==$('menu').value)return;
 if(!Array.isArray(rows))throw Error('空き時間を取得できませんでした。');
 const times=rows.map(x=>x.slot_time).filter(t=>typeof t==='string'&&t.length>0);root.replaceChildren();
 if(!times.length){availableDays.delete(day);render();root.textContent='この日の空き枠がなくなりました。別の日付を選んでください。';return;}
 root.className='slot-grid';
 for(const t of times){const b=document.createElement('button');b.type='button';b.className='slot';b.textContent=t;b.addEventListener('click',()=>pickTime(t));root.append(b);}
 }catch(e){if(request!==slotRequest)return;root.className='status error';root.textContent=e.message;}
}
function pickTime(t){if(loading)return;selectedTime=t;
 for(const b of $('slots').querySelectorAll('button'))b.classList.toggle('selected',b.textContent===t);
 updateBookingSummary();
 $('booking-form').classList.remove('hidden');$('request-panel').classList.remove('hidden');$('result').classList.add('hidden');$('request-panel').scrollIntoView({behavior:'smooth',block:'start'});ensureTurnstile();
}
$('prev').addEventListener('click',()=>{if(loading)return;view=new Date(view.getFullYear(),view.getMonth()-1,1);resetSelection();refreshCalendar();});
$('next').addEventListener('click',()=>{if(loading)return;view=new Date(view.getFullYear(),view.getMonth()+1,1);resetSelection();refreshCalendar();});
$('menu').addEventListener('change',()=>{resetSelection();refreshCalendar();});
$('calendar-retry').addEventListener('click',()=>{if(loading)return;resetSelection();refreshCalendar();});
function updateAcquisitionFields(){
 const first=$('visit-type').value==='first', source=$('acquisition-source'), other=$('acquisition-other');
 $('acquisition-field').classList.toggle('hidden',!first);
 source.disabled=!first;source.required=first;
 if(!first)source.value='';
 const showOther=first&&source.value==='その他';
 $('acquisition-other-field').classList.toggle('hidden',!showOther);
 other.disabled=!showOther;other.required=showOther;
 if(!showOther)other.value='';
}
$('visit-type').addEventListener('change',()=>{updateAcquisitionFields();updateMenuPrices();updateBookingSummary();});
$('acquisition-source').addEventListener('change',updateAcquisitionFields);
updateAcquisitionFields();
function updateContactFields() {
 const choice=$('instagram-availability').value;
 const withInstagram=choice==='yes', withoutInstagram=choice==='no';
 $('insta-field').classList.toggle('hidden',!withInstagram);
 $('instagram-id').required=withInstagram;
 $('contact-email').required=true;
 $('email-label').textContent='メールアドレス（必須）';
 $('contact-hint').textContent=withInstagram
   ? 'Instagram IDを入力してください。ご連絡はメールで行います。'
   : 'Instagramの有無にかかわらず、ご連絡はメールで行います。';
}
$('instagram-availability').addEventListener('change',updateContactFields);
updateContactFields();
$('booking-form').addEventListener('submit',async e=>{
 e.preventDefault();if(loading||!selectedDay||!selectedTime)return;
 if (!bookingAccepting || !bookingPolicyReady) {
   const notice = $('result');
   notice.className = 'status error';
   notice.textContent = '現在、予約申請の受付は停止しています。';
   return;
 }
 const chosen=menus.find(x=>x.name===$('menu').value);
 const visitType=$('visit-type').value;
 if (visitType!=='first' && visitType!=='repeat') {
   $('visit-type').focus();
   alert('初回か再来を選択してください。');
   return;
 }
 const acquisitionSource=visitType==='first'?$('acquisition-source').value:'';
 const acquisitionOther=acquisitionSource==='その他'?$('acquisition-other').value.trim():'';
 if(visitType==='first'&&!['Instagram','Threads','紹介','インターネット','その他'].includes(acquisitionSource)){
   alert('当サロンを知ったきっかけを選択してください。');$('acquisition-source').focus();return;
 }
 if(acquisitionSource==='その他'&&!acquisitionOther){alert('その他の内容をご入力ください。');$('acquisition-other').focus();return;}
 const instagramChoice=$('instagram-availability').value;
 if (instagramChoice!=='yes' && instagramChoice!=='no') {
   $('instagram-availability').focus();return;
 }
 const hasInstagram=instagramChoice==='yes';
 const kana=$('customer-kana').value.trim();
 if (!/^[ァ-ヶー・　 ]{2,100}$/.test(kana)) {
   alert('フリガナは全角カタカナで入力してください。');$('customer-kana').focus();return;
 }
 if(!bookingPolicyReady||bookingPolicyVersion===null){
   alert('注意事項を読み込めません。ページを再読み込みしてください。');return;
 }
 const agreed=id=>$('policy-check-'+id)?.checked===true;
 if(!policySectionIds.every(agreed)){
   alert('4つの注意事項をすべて確認してチェックを入れてください。');return;
 }
 const data={p_day:selectedDay,p_time:selectedTime,p_menu_name:chosen?.name,
  p_customer_name:$('customer-name').value.trim(),p_customer_name_kana:kana,
  p_policy_version:bookingPolicyVersion,
  p_agree_booking:agreed('booking'),p_agree_cancellation:agreed('cancellation'),
  p_agree_payment:agreed('payment'),p_agree_treatment:agreed('treatment'),
  p_phone:$('phone').value.trim(),
  p_visit_type:visitType,
  p_acquisition_source:acquisitionSource||null,p_acquisition_other:acquisitionOther||null,
  p_instagram_available:hasInstagram,
  p_instagram_id:hasInstagram?$('instagram-id').value.trim():'',
  p_email:$('contact-email').value.trim(),
  p_off_choice:$('off').value,p_notes:$('notes').value.trim()};
 if(!chosen)return;
 if(!turnstileToken){securityStatus('セキュリティ認証を完了してください。');ensureTurnstile();return;}
 if(!confirm(`【予約申請の確認】\n${selectedDay} ${selectedTime}\n${chosen.name}\n料金：${bookingPrice(chosen,selectedDay).toLocaleString()}円${weekend(selectedDay)?'（土日＋500円含む）':''}\n${data.p_customer_name}様\nご来店区分：${visitType==='first'?'初回':'再来'}\n※予約確定ではありません。\n\nこの内容で申請しますか？`))return;
 const result=$('result');result.className='status';result.textContent='申請中...';
 const token=turnstileToken;if(!token){retryTurnstile();return;}
 loading=true;securityStatus('セキュリティ認証を確認しています...');$('menu').disabled=true;$('prev').disabled=true;$('next').disabled=true;
 try{const number=await submitVerifiedBooking(data,token);
  result.className='status success';result.textContent=`予約申請を受け付けました。\n受付番号：${number}\n\n現在は仮受付です。サロンからの連絡をお待ちください。\n確定メールが届くまでは、ご予約は確定しておりません。`;
  $('booking-form').classList.add('hidden');selectedTime='';loadSlots().catch(console.error);refreshCalendar().catch(console.error);
 }catch(err){result.className='status error';result.textContent=`申請できませんでした：${err.message}\n空き枠を再確認してください。`;}
 finally{loading=false;$('menu').disabled=false;syncSubmit();render();if(selectedTime)retryTurnstile();else if(turnstileWidget!==null){try{window.turnstile.remove(turnstileWidget);}catch{}turnstileWidget=null;turnstileToken='';syncSubmit();}}
});
(async()=>{await Promise.all([getMenus(),getAccepting(),getPolicy()]);await refreshCalendar();})();
