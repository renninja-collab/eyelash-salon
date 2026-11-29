'use strict';
let salonMailPanelInitialized=false;
let salonMailEnabled=false;
async function salonMailLoad(){
 const settings=await api('salon_customer_mail_settings?select=enabled,reminder_hour_jst,confirmation_subject,confirmation_body,reminder_subject,reminder_body&id=eq.true');
 const m=settings?.[0];
 if(!m)throw new Error('メール設定を取得できませんでした。');
 salonMailEnabled=!!m.enabled;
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
   if(enabled&&!confirm('メール送信元の認証、配信サービスのAPIキー、テスト受信を確認しましたか？\n\n有効化するとWeb予約が承認された際の確定メールと、前日リマインドが自動送信されます。未確認ならキャンセルしてください。'))return;
   await api('rpc/salon_admin_save_mail_settings',{method:'POST',body:{
    p_confirmation_subject:document.getElementById('mail-confirm-subject').value.trim(),
    p_confirmation_body:document.getElementById('mail-confirm-body').value.trim(),
    p_reminder_subject:document.getElementById('mail-remind-subject').value.trim(),
    p_reminder_body:document.getElementById('mail-remind-body').value.trim(),
    p_reminder_hour_jst:Number(document.getElementById('mail-hour').value),
    p_enabled:enabled
   }});
   await salonMailLoad();
   showMessage(enabled?'自動メール設定を保存しました。配信状況を定期的に確認してください。':'自動メールを停止し、文面を保存しました。','success');
  }));
  const reload=document.getElementById('mail-reload');
  reload.addEventListener('click',()=>runAction(reload,salonMailLoad));
 }
 return salonMailLoad();
}