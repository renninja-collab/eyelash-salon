'use strict';
let salonMailPanelInitialized=false;
let salonMailEnabled=false;
let salonParkingSaved='',salonParkingDraft=null;
async function salonMailLoad(){
 const settings=await api('salon_customer_mail_settings?select=enabled,reminder_hour_jst,confirmation_subject,confirmation_body,reminder_subject,reminder_body,salon_address,parking_image_base64&id=eq.true');
 const m=settings?.[0];
 if(!m)throw new Error('メール設定を取得できませんでした。');
 salonMailEnabled=!!m.enabled;
 const address=document.getElementById('mail-salon-address');
 if(address){address.value=m.salon_address||'';salonParkingSaved=m.parking_image_base64||'';salonParkingDraft=null;salonMailShowParking(salonParkingSaved);document.getElementById('mail-parking-file').value='';}
 const fields={
  'mail-enabled':m.enabled,
  'mail-hour':m.reminder_hour_jst,
  'mail-confirm-subject':m.confirmation_subject,
  'mail-confirm-body':m.confirmation_body,
  'mail-remind-subject':m.reminder_subject,
  'mail-remind-body':m.reminder_body
 };
 for(const [id,val] of Object.entries(fields)){
  const node=document.getElementById(id);
  if(node.type==='checkbox')node.checked=!!val;else node.value=val??'';
 }
 salonMailPreview();
 const rows=await api('rpc/salon_admin_email_queue_status',{method:'POST',body:{}});
 const count=rows?.[0]||{};
 document.getElementById('mail-status').textContent=
  '自動メール：'+(m.enabled?'有効':'停止中')
  +'\n送信待ち：'+(count.pending_count||0)+'件 / 送信済み：'
  +(count.sent_count||0)+'件 / 失敗：'+(count.failed_count||0)+'件'
  +'\n配信サービスの認証・実際のメール到達は別途テストが必要です。';
}
function salonMailInit(){
 if(!salonMailPanelInitialized){
  salonMailPanelInitialized=true;
  const button=document.getElementById('mail-save');
  button.addEventListener('click',()=>runAction(button,async()=>{
   const enabled=document.getElementById('mail-enabled').checked;
   for(const id of ['mail-confirm-body','mail-remind-body']){const value=document.getElementById(id).value;for(const key of ['お名前','予約内容',...(id==='mail-confirm-body'?['住所','駐車場写真']:[])])if(!value.includes('{{'+key+'}}'))throw new Error('自動入力用の {{'+key+'}} を本文に残してください。');}
   if(enabled&&!confirm('メール送信元の認証、配信サービスのAPIキー、テスト受信を確認しましたか？\n\n有効化するとWeb予約の承認時と口頭・DM・電話の新規・リピーター予約の登録時に確定メールを送信し、予約前日にリマインドを送信します。他社サイト予約は送信対象外です。未確認ならキャンセルしてください。'))return;
   await api('rpc/salon_admin_save_mail_settings',{method:'POST',body:{
    p_confirmation_subject:document.getElementById('mail-confirm-subject').value.trim(),
    p_confirmation_body:document.getElementById('mail-confirm-body').value.trim(),
    p_reminder_subject:document.getElementById('mail-remind-subject').value.trim(),
    p_reminder_body:document.getElementById('mail-remind-body').value.trim(),
    p_reminder_hour_jst:Number(document.getElementById('mail-hour').value),
    p_enabled:enabled
   }});
   await salonMailLoad();
   document.getElementById('mail-edit-status').textContent='メール全文を保存しました。';
   showMessage(enabled?'自動メール設定を保存しました。配信状況を定期的に確認してください。':'自動メールを停止し、文面を保存しました。','success');
  }));
  const locationSave=document.getElementById('mail-location-save'),file=document.getElementById('mail-parking-file');
  if(locationSave&&file){
   file.addEventListener('change',async()=>{
    const status=document.getElementById('mail-location-status');locationSave.disabled=true;
    try{const image=file.files?.[0];if(!image)return;salonParkingDraft=await salonMailReadParking(image);salonMailShowParking(salonParkingDraft);salonMailPreview();status.textContent='写真を選択しました。住所・駐車場を保存してください。';}
    catch(e){salonParkingDraft=null;salonMailShowParking(salonParkingSaved);file.value='';status.textContent='画像を読み込めませんでした。JPEGまたはPNGの画像を選んでください。';}
    finally{locationSave.disabled=false;}
   });
   locationSave.addEventListener('click',()=>runAction(locationSave,async()=>{
    const status=document.getElementById('mail-location-status');
    const address=document.getElementById('mail-salon-address').value.trim();
    if(!address)throw new Error('住所を入力してください。');
    const photo=salonParkingDraft??salonParkingSaved;
    if(!photo)throw new Error('駐車場の写真を選択してください。');
    const rows=await api('salon_customer_mail_settings?id=eq.true',{method:'PATCH',prefer:'return=representation',body:{salon_address:address,parking_image_base64:photo}});
    if(!rows?.length)throw new Error('住所・駐車場を保存できませんでした。');
    salonParkingSaved=photo;salonParkingDraft=null;salonMailShowParking(photo);
    file.value='';status.textContent='住所と写真を保存しました。今後の確定メールに反映されます。';salonMailPreview();
   }));
  }
  for(const id of ['mail-confirm-body','mail-remind-body','mail-salon-address','mail-confirm-subject','mail-remind-subject'])document.getElementById(id)?.addEventListener('input',salonMailPreview);
  const reload=document.getElementById('mail-reload');
  reload.addEventListener('click',()=>runAction(reload,salonMailLoad));
 }
 return salonMailLoad();
}
function salonMailShowParking(base64){
 const image=document.getElementById('mail-parking-preview');
 if(!image)return;
 if(base64){image.src='data:image/jpeg;base64,'+base64;image.hidden=false;}
 else{image.removeAttribute('src');image.hidden=true;}
 document.getElementById('mail-location-status').textContent=base64?'写真あり':'駐車場写真はまだ登録されていません。';
}
async function salonMailReadParking(file){
 if(file.size>20*1024*1024)throw new Error('画像サイズが大きすぎます。');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  const scale=Math.min(1,1200/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('画像を処理できません。');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const encoded=canvas.toDataURL('image/jpeg',0.84).split(',')[1];
  if(!encoded||!encoded.startsWith('/9j/')||encoded.length>1400000)throw new Error('画像を小さくしてください。');
  return encoded;
 }finally{URL.revokeObjectURL(url);}
}

function salonMailPreview(){
 const get=id=>document.getElementById(id);
 for(const kind of ['confirm','remind']){
  const root=get('mail-'+kind+'-preview');if(!root)continue;root.replaceChildren();
  const heading=document.createElement('strong');heading.textContent=get('mail-'+kind+'-subject').value;root.append(heading);
  const body=document.createElement('div');body.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;margin-top:10px;font-size:14px;line-height:1.65';
  const values={'お名前':'山田 花子 様','予約内容':'ご予約内容\n日時：2026年12月10日 10:00\nメニュー：【モデル】フラットラッシュ 120本\n受付番号：TEST','住所':get('mail-salon-address')?.value.trim()||'（住所未登録）'};
  for(const part of get('mail-'+kind+'-body').value.split(/(\{\{(?:お名前|予約内容|住所|駐車場写真)\}\})/g)){
   if(part==='{{駐車場写真}}'&&kind==='confirm'){
    const photo=salonParkingDraft??salonParkingSaved;
    if(photo){const img=document.createElement('img');img.src='data:image/jpeg;base64,'+photo;img.alt='駐車場案内';img.style.cssText='display:block;max-width:100%;height:auto';body.append(img);}
    else body.append(document.createTextNode('（駐車場写真未登録）'));
   }else{const key=part.startsWith('{{')&&part.endsWith('}}')?part.slice(2,-2):'';body.append(document.createTextNode(Object.prototype.hasOwnProperty.call(values,key)?values[key]:part));}
  }
  root.append(body);
 }
}
