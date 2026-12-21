
'use strict';
const URLBASE='https://jpiyjtwdnqgfjdvmvxgq.supabase.co',PUBLIC_KEY='sb_publishable_0WJdc3bQYjImcdamMrF4aw_T-bOzFAk',SESSION_KEY='eyelash-salon-admin-session-v1';
const el=id=>document.getElementById(id);
let session=null, customers=[],menus=[],selectedCustomerId=null,priceOverridden=false;
const todayJst=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const showMessage=(s,err=false)=>{el('message').className='status '+(err===true||err==='error'?'error':'success');el('message').textContent=s;};
const cleanMessage=()=>el('message').className='hidden';
function dateText(value){
 return value?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value)):'不明';
}
function stampText(value){
 return value?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value)):'不明';
}
async function auth(path,body){
 const r=await fetch(URLBASE+'/auth/v1/'+path,{method:'POST',headers:{apikey:PUBLIC_KEY,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const d=await r.json();if(!r.ok)throw new Error(d.error_description||d.msg||d.message||'ログインできません');return d;
}
function saveSession(d){session={access_token:d.access_token,refresh_token:d.refresh_token,
 expires_at:d.expires_at||Math.floor(Date.now()/1000)+(d.expires_in||3600),email:d.user?.email||session?.email||''};
 sessionStorage.setItem(SESSION_KEY,JSON.stringify(session));SalonSecurity.touch();}
async function token(){
 if(!session?.access_token||!SalonSecurity.fresh())throw new Error('再ログインが必要です。');
 if(session.expires_at&&Math.floor(Date.now()/1000)>=session.expires_at-90){
  const d=await auth('token?grant_type=refresh_token',{refresh_token:session.refresh_token});saveSession(d);
 }
 return session.access_token;
}
async function api(path,opt={}){
 const jwt=await token();
 const r=await fetch(URLBASE+'/rest/v1/'+path,{
  method:opt.method||'GET',
  headers:{apikey:PUBLIC_KEY,Authorization:'Bearer '+jwt,
   ...(opt.body?{'Content-Type':'application/json'}:{}),...(opt.prefer?{Prefer:opt.prefer}:{})},
  ...(opt.body?{body:JSON.stringify(opt.body)}:{})
 });
 const txt=await r.text();let d;try{d=txt?JSON.parse(txt):null;}catch{d={message:txt};}
 if(!r.ok)throw new Error(d?.message||d?.hint||'通信エラー：'+r.status);return d;
}
function run(btn,task){if(btn.disabled)return;btn.disabled=true;cleanMessage();Promise.resolve().then(task).catch(e=>{
 showMessage(e.message,true);console.error(e);
}).finally(()=>{btn.disabled=false;});}
function runAction(btn,task){return run(btn,task);}
const text=(tag,s)=>{const e=document.createElement(tag);e.textContent=String(s??'');return e;};
function fillField(id,value){el(id).value=value||'';}
function dateMove(delta){
 const d=new Date(el('day').value+'T12:00:00+09:00');
 d.setUTCDate(d.getUTCDate()+delta);
 el('day').value=new Date(d.getTime()+9*3600000).toISOString().slice(0,10);
 loadDay().catch(e=>showMessage(e.message,true));
}
let dailyLoadId=0,expandedDay='',expandedBookings=new Set();
const clockTime=value=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));
const scheduleRows=rows=>(rows||[]).filter(x=>x.status==='pending'||x.status==='confirmed').sort((a,b)=>new Date(a.start_at)-new Date(b.start_at)||Number(a.booking_id)-Number(b.booking_id));
function scheduleStatus(x){
 if(x.status==='pending')return ['仮受付','pending'];
 if(x.attendance_status==='completed')return ['来店済','completed'];
 if(x.attendance_status==='no_show')return ['未来店','no-show'];
 return ['予約確定','confirmed'];
}
function durationText(start,end){
 const minutes=Math.round((new Date(end)-new Date(start))/60000);
 return Number.isFinite(minutes)&&minutes>0?minutes+'分':'';
}
async function loadDay(){
 const request=++dailyLoadId;
 const day=el('day').value;
 if(!day)return;
 if(expandedDay!==day){expandedDay=day;expandedBookings.clear();}
 const rows=scheduleRows(await api('rpc/salon_admin_day_schedule',{method:'POST',body:{p_day:day}}));
 let payments=new Map(),paymentKnown=true;
 try{payments=await bookingPaymentMap(rows.map(x=>x.booking_id));}catch(e){paymentKnown=false;}
 if(request!==dailyLoadId||el('day').value!==day)return;
 const pending=rows.filter(x=>x.status==='pending').length,confirmed=rows.filter(x=>x.status==='confirmed').length;
 el('day-summary').textContent=(day===todayJst()?'今日の予約':'この日の予約')+' '+rows.length+'件';
 el('day-count-detail').textContent='確定 '+confirmed+'件 ／ 仮受付 '+pending+'件';
 const list=el('day-list');list.replaceChildren();
 if(!rows.length){list.append(text('p','この日の有効な予約はありません。'));return;}
 for(const x of rows){
  const box=text('article','');box.className='entry day-booking';
  const heading=text('button','');heading.type='button';heading.className='day-booking-head';
  const time=text('span','');time.className='day-booking-time';
  time.append(text('strong',clockTime(x.start_at)),text('span','〜 '+clockTime(x.end_at)),text('small',durationText(x.start_at,x.end_at)));
  const info=text('span','');info.className='day-booking-info';
  const customerName=text('strong',x.customer_name||'お名前未登録');customerName.className='day-booking-name';
  const menu=text('span',x.menu_name);menu.className='day-booking-menu';
  info.append(customerName,menu);
  const right=text('span','');right.className='day-booking-right';
  const [statusLabel,statusKey]=scheduleStatus(x);
  const chip=text('span',statusLabel);chip.className='day-booking-status';chip.dataset.state=statusKey;
  const arrow=text('span','›');arrow.className='day-booking-arrow';arrow.setAttribute('aria-hidden','true');
  right.append(chip,arrow);heading.append(time,info,right);box.append(heading);
  const b={...x,id:x.booking_id};
  const updatePayment=bookingStateLine(box,b,payments.get(String(b.id)),paymentKnown);
  if(x.main_note?.trim()){
   const memo=text('div','【メインメモ】\n'+x.main_note);memo.className='memo';box.append(memo);
  }
  if(x.next_note?.trim()){
   const memo=text('div','【前回の施術メモ・今回確認すること】\n'+x.next_note
    +'\n記入：'+stampText(x.next_note_written_at)+' ／ 施術：'+(x.next_note_visit_at?stampText(x.next_note_visit_at):'移行前の記録'));
   memo.className='memo followup';box.append(memo);
  }
  const detail=text('div','');detail.className='day-booking-detail';detail.id='day-booking-detail-'+x.booking_id;
  const type=x.booking_source==='web'?'このサイト'
    :x.booking_source==='other_site'?'他社サイト'
    :x.visit_type==='repeat'?'リピーター（手入力）':'新規（手入力）';
  detail.append(text('p',(x.booking_number||'')+'　'+type+' ／ '+Number(x.price_yen).toLocaleString()+'円'));
  const num=x.customer_id?(x.customer_number?'No.'+x.customer_number:'顧客紐付け済・採番待ち'):'顧客台帳の紐付け待ち';
  detail.append(text('p',num+' ／ '+(x.visit_type==='first'?'初回':x.visit_type==='repeat'?'再来':'区分未登録')));
  if(x.previous_visit_at)detail.append(text('p','前回施術：'+stampText(x.previous_visit_at)));
  if(!x.customer_id)detail.append(text('p',x.visit_type==='first'?'新規のお客様は会計・来店完了時にカルテが作成されます。':'既存のお客様は下の顧客台帳・メモでカルテを選択してください。'));
  const links=text('div','');links.className='day-booking-links';
  const a=document.createElement('a');a.href='./admin-bookings.html?booking='+encodeURIComponent(x.booking_id)+'#booking-panel';a.textContent='予約を編集';links.append(a);
  if(x.customer_id){
   const customerLink=document.createElement('a');
   customerLink.href='./customers.html?customer='+encodeURIComponent(x.customer_id);
   customerLink.textContent='顧客メモを編集';links.append(customerLink);
  }
  detail.append(links);
  if(x.status==='confirmed'){
   const refresh=async()=>{await loadCustomers();await loadDay();};
   const customerTools=bookingCustomerTools(detail,b,{refresh});
   addBookingPaymentTools(detail,b,{onPayment:updatePayment,defaultPaidDate:day,checkoutEdits:customerTools.checkoutEdits,onSaved:refresh,onNextSaved:loadDay});
  }
  const key=String(x.booking_id);
  function setExpanded(open){
   detail.hidden=!open;heading.setAttribute('aria-expanded',String(open));
   if(open)expandedBookings.add(key);else expandedBookings.delete(key);
  }
  heading.setAttribute('aria-controls',detail.id);
  heading.addEventListener('click',()=>setExpanded(detail.hidden));
  setExpanded(expandedBookings.has(key));
  box.append(detail);list.append(box);
 }
}
async function loadCustomers(){
 customers=await api('salon_customers?select=id,customer_number,name,name_kana,phone,email,instagram_username&order=customer_number.asc&limit=1000');
}
const normalizedName=value=>String(value??'').normalize('NFKC').replace(/[\s　]/g,'').toLowerCase().replace(/[ぁ-ゖ]/g,ch=>String.fromCharCode(ch.charCodeAt(0)+96));
function matchingCustomers(value){
 const q=normalizedName(value);return q?customers.filter(c=>normalizedName(c.name).includes(q)||normalizedName(c.name_kana).includes(q)):[];
}
function clearCustomerSelection(clearName=true){
 selectedCustomerId=null;el('customer-number').value='';
 for(const id of ['customer-kana','customer-phone','customer-email','customer-instagram'])fillField(id,'');
 if(clearName)fillField('customer-name','');
 el('customer-candidates').replaceChildren();el('customer-candidates').classList.add('hidden');
 el('clear-customer').classList.add('hidden');el('lookup-result').textContent='顧客番号かお名前を入力すると検索できます。';
}
function selectCustomer(item){
 selectedCustomerId=item.id;
 el('customer-number').value=item.customer_number??'';
 el('lookup-result').textContent=(item.customer_number?'No.'+item.customer_number:'採番待ち')+' '+item.name+'　'+(item.name_kana||'')+' を選択しました。';
 fillField('customer-name',item.name);fillField('customer-kana',item.name_kana);
 fillField('customer-phone',item.phone);fillField('customer-email',item.email);fillField('customer-instagram',item.instagram_username);
 el('customer-candidates').replaceChildren();el('customer-candidates').classList.add('hidden');
 el('clear-customer').classList.remove('hidden');
 if(el('source').value==='new')el('source').value='repeat';
 updateManualCategory();
}
function searchNumber(){
 const value=el('customer-number').value.trim();
 if(selectedCustomerId!==null){clearCustomerSelection();el('customer-number').value=value;}
 const item=customers.find(x=>x.customer_number!==null&&String(x.customer_number)===value&&value!=='');
 if(!value){el('lookup-result').textContent='番号またはお名前で検索できます。';return;}
 if(!item){el('lookup-result').textContent='その番号のお客様が見つかりません。';return;}
 selectCustomer(item);
}
function searchName(){
 const value=el('customer-name').value;
 if(selectedCustomerId!==null){clearCustomerSelection(false);el('customer-name').value=value;}
 const root=el('customer-candidates');root.replaceChildren();root.classList.add('hidden');
 const matches=matchingCustomers(value);
 if(!matches.length)return;
 root.classList.remove('hidden');root.append(text('p','該当するカルテを選択してください（'+matches.length+'件）'));
 for(const c of matches.slice(0,25)){
  const btn=text('button',(c.customer_number?'No.'+c.customer_number:'採番待ち')+'　'+c.name+(c.name_kana?'（'+c.name_kana+'）':'')+(c.phone?' ／ 電話末尾 '+c.phone.replace(/[^0-9]/g,'').slice(-4):''));
  btn.type='button';btn.className='secondary';btn.style.cssText='display:block;width:100%;text-align:left;margin:5px 0;';btn.addEventListener('click',()=>selectCustomer(c));root.append(btn);
 }
 if(matches.length>25)root.append(text('p','名前を追加して候補を絞り込んでください。'));
}
el('customer-name').addEventListener('input',searchName);
el('clear-customer').addEventListener('click',()=>clearCustomerSelection());
function updateManualCategory(){
 const category=el('source').value;
 const numberInput=el('customer-number');
 if(category==='new'&&(selectedCustomerId!==null||numberInput.value.trim()!=='')){clearCustomerSelection();}
 el('customer-email').required=false;
 el('customer-email-label').textContent='メールアドレス（任意）';
 el('mail-rule').textContent=category==='new'
  ? '新規：予約確定メール＋前日確認メール'
  :category==='repeat'?'リピーター：予約確定メール＋前日確認メール'
   :'他社サイト：メールの自動送信なし';
 if(category!=='other_site')el('mail-rule').textContent+='（メールアドレスが入力され、メール機能がONの場合のみ）';
 updateManualPrice();
}
function manualWeekend(day){return !!day&&[0,6].includes(new Date(day+'T12:00:00+09:00').getUTCDay());}
function manualPrice(m,day){return Number((el('source').value==='repeat'?(m?.repeat_price_yen??m?.price_yen):m?.price_yen)||0)+(manualWeekend(day)?500:0);}
function updateManualPrice(){
 const day=el('manual-day').value,sel=el('menu'),m=menus.find(x=>x.name===sel.value);
 for(const o of sel.options){const item=menus.find(x=>x.name===o.value);if(item)o.textContent=item.name+'（'+item.duration_minutes+'分・'+manualPrice(item,day).toLocaleString()+'円）';}
 el('manual-price').textContent=m?'通常料金：'+manualPrice(m,day).toLocaleString()+'円'+(manualWeekend(day)?'（土日＋500円含む）':'（平日料金）'):'土日は全メニュー＋500円です。';
 if(!priceOverridden)el('manual-final-price').value=m?String(manualPrice(m,day)):'';
 el('manual-price-mode').textContent=priceOverridden?'手入力料金：入力額が最終料金です。土日＋500円は追加しません。':'通常料金を自動入力中。料金を変更すると、入力額が最終料金になります。';
}
el('manual-day').addEventListener('change',updateManualPrice);el('menu').addEventListener('change',updateManualPrice);
el('manual-final-price').addEventListener('input',()=>{priceOverridden=true;updateManualPrice();});
el('reset-manual-price').addEventListener('click',()=>{priceOverridden=false;updateManualPrice();});
async function loadMenus(){
 menus=await api('salon_menus?select=name,price_yen,repeat_price_yen,duration_minutes&is_active=eq.true&order=display_order.asc');
 const sel=el('menu');sel.replaceChildren();
 for(const m of menus)sel.append(new Option(m.name+'（'+m.duration_minutes+'分）',m.name));updateManualPrice();
}
async function createBooking(){
 const number=el('customer-number').value.trim(),day=el('manual-day').value,time=el('manual-time').value;
 if(!day||!time||!el('menu').value)throw new Error('日時とメニューを入力してください。');
 const existing=selectedCustomerId!==null?customers.find(c=>String(c.id)===String(selectedCustomerId)):number?customers.find(c=>c.customer_number!==null&&String(c.customer_number)===number):null;
 if(selectedCustomerId!==null&&!existing)throw new Error('選択したカルテが見つかりません。');
 if(number&&!existing)throw new Error('入力した顧客番号が見つかりません。');
 const category=el('source').value;
 if(category==='new'&&existing)throw new Error('新規のお客様は顧客番号を空欄にしてください。');
 if(!existing&&!el('customer-name').value.trim())throw new Error('お客様の氏名を入力してください。');
 if(!existing&&category!=='new'&&matchingCustomers(el('customer-name').value).length)throw new Error('該当するカルテを候補から選択してください。');
 const rawPrice=el('manual-final-price').value,finalPrice=Number(rawPrice);
 if(rawPrice===''||!Number.isInteger(finalPrice)||finalPrice<0||finalPrice>1000000)throw new Error('施術料金は0〜100万円の整数で入力してください。');
 const mail=el('customer-email').value.trim();
 if(mail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)){
  el('customer-email').setAttribute('aria-invalid','true');
  throw new Error('メールアドレスの形式を確認してください。');
 }
 const customer=existing?.name||el('customer-name').value.trim();
 const delivery=category==='other_site'?'送信なし（他社サイト）':!mail?'送信なし（メールアドレス未入力）':'確定メール・前日メール（メール機能ON時）';
 if(!confirm(day+' '+time+'　'+customer+' 様\n区分：'+
 ({new:'新規',repeat:'リピーター',other_site:'他社サイト'}[category])+
 '\n料金：'+finalPrice.toLocaleString()+'円'+(priceOverridden?'（手入力・追加料金なし）':manualWeekend(day)?'（土日＋500円含む）':'')+'\n自動メール：'+delivery+ '\nこの内容で予約を確定登録しますか？'))return;
 const body={
  p_customer_number:existing?.customer_number??null,
  p_name:el('customer-name').value.trim(),p_name_kana:el('customer-kana').value.trim(),
  p_phone:el('customer-phone').value.trim(),p_email:el('customer-email').value.trim(),
  p_instagram:el('customer-instagram').value.trim(),p_day:day,p_time:time,
  p_menu_name:el('menu').value,p_category:category,p_notes:el('note').value.trim(),p_price_override:priceOverridden?finalPrice:null,p_customer_id:existing?.id??null
 };
 const result=await api('rpc/salon_admin_create_manual_booking_v3',{method:'POST',body});
 el('day').value=day;clearCustomerSelection();el('note').value='';priceOverridden=false;updateManualPrice();
 const feedback=el('manual-booking-feedback');feedback.className='status success';feedback.textContent=result.booking_number+' の予約を登録しました。'+(category!=='other_site'&&!mail?' メールアドレス未入力のため自動送信なし。':'');
 try{await loadDay();}catch(e){feedback.textContent+=' 一覧の更新に失敗しました。予約は保存済みです。再登録せず、一覧を更新してください。';return;}
 showMessage(result.booking_number+' の予約を登録しました。'+
 (category==='other_site'?'自動メールの対象外です。':!mail?'メールアドレス未入力のため自動メールは送信しません。':
 'メール設定がONの場合は確定・前日のメールを自動送信します。'));
}
function showAdmin(){
 el('login-section').classList.add('hidden');el('admin-section').classList.remove('hidden');
 Promise.all([loadCustomers(),loadMenus(),loadDay()]).then(()=>{}).catch(e=>showMessage(e.message,true));
}
el('login-form').addEventListener('submit',e=>{e.preventDefault();run(el('login-btn'),async()=>{
 const data=await auth('token?grant_type=password',{email:el('login-email').value.trim(),password:el('login-password').value});
 el('login-password').value='';
 saveSession(await SalonSecurity.verify(PUBLIC_KEY,data));
 if(await api('rpc/salon_is_admin',{method:'POST',body:{}})!==true)throw new Error('管理者権限がありません。');
 el('login-password').value='';showAdmin();
});});
el('customer-number').addEventListener('input',searchNumber);
el('source').addEventListener('change',updateManualCategory);
updateManualCategory();
el('day').addEventListener('change',()=>loadDay().catch(e=>showMessage(e.message,true)));
el('prev').addEventListener('click',()=>dateMove(-1));
el('next').addEventListener('click',()=>dateMove(1));
el('today').addEventListener('click',()=>{el('day').value=todayJst();loadDay().catch(e=>showMessage(e.message,true));});
el('refresh').addEventListener('click',()=>run(el('refresh'),loadDay));
el('save').addEventListener('click',()=>run(el('save'),async()=>{
 const feedback=el('manual-booking-feedback');feedback.className='status hidden';feedback.textContent='';
 el('customer-email').removeAttribute('aria-invalid');
 try{await createBooking();}catch(e){feedback.className='status error';feedback.textContent='登録できません：'+e.message;throw e;}
}));
el('customer-email').addEventListener('input',()=>el('customer-email').removeAttribute('aria-invalid'));
el('finalize').addEventListener('click',()=>run(el('finalize'),async()=>{
 const day=el('finalize-day').value;
 if(!day)throw new Error('採番対象日を選択してください。');
 if(!confirm(day+'までに来店が完了した未採番のお客様に、施術日時順で顧客番号を確定しますか？'))return;
 const result=await api('rpc/salon_admin_finalize_customer_numbers',{method:'POST',body:{p_through_day:day}});
 await loadCustomers();await loadDay();showMessage('顧客番号を'+result.assigned_count+'名に付与しました。');
}));
el('day').value=todayJst();el('manual-day').value=todayJst();el('finalize-day').value=todayJst();
(async()=>{try{
 const previous=sessionStorage.getItem(SESSION_KEY);
 if(previous&&SalonSecurity.fresh()){
  session=JSON.parse(previous);
  if(SalonSecurity.aal(session.access_token)==='aal2'&&await api('rpc/salon_is_admin',{method:'POST',body:{}})===true){showAdmin();return;}
 }
}catch(e){console.info('login required');}
session=null;SalonSecurity.clear();
})();
SalonSecurity.protect(()=>{session=null;SalonSecurity.clear();location.reload();});

