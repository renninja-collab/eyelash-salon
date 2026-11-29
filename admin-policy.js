'use strict';
// 4項目を独立編集。本文と同意履歴はサーバーでバージョン管理する。
const policyEditorSections=[
 {id:'booking',title:'ご予約に関する注意事項'},
 {id:'cancellation',title:'キャンセル・日程変更・遅刻について'},
 {id:'payment',title:'ご来店・お支払いについて'},
 {id:'treatment',title:'施術に関する注意事項'}
];
let bookingPolicyAdminInitialized=false;
async function loadBookingPolicyAdmin(){
 if(!bookingPolicyAdminInitialized){
  bookingPolicyAdminInitialized=true;
  const save=document.getElementById('policy-save');
  save.addEventListener('click',()=>runAction(save,async()=>{
   const sections=policyEditorSections.map(s=>({
    id:s.id,title:s.title,
    body:document.getElementById('policy-'+s.id).value.trim()
   }));
   if(sections.some(x=>!x.body||x.body.length>5000))
    throw new Error('4つの本文をすべて入力してください（各5000文字以内）。');
   const publish=document.getElementById('policy-publish').checked;
   if(publish&&sections[0].body.includes('〇〇@gmail.com')){
    if(!confirm('連絡用メールが「〇〇@gmail.com」の仮表記です。\n予約受付はOFFのままにして、公開前に必ず実際のメールに変更してください。\n\nプレビュー用として4項目を表示しますか？'))return;
   } else if(publish&&!confirm('4項目を予約フォームに表示しますか？\nお客様は4つすべてへの同意が必須になります。'))return;
   await api('rpc/salon_admin_save_booking_policy_sections',{
    method:'POST',body:{p_sections:sections,p_publish:publish}
   });
   await readBookingPolicy();
   showMessage(publish?'4つの注意事項を保存し、予約フォームに表示しました。':'4つの注意事項を下書きとして保存しました。','success');
  }));
  const reload=document.getElementById('policy-reload');
  reload.addEventListener('click',()=>runAction(reload,readBookingPolicy));
 }
 return readBookingPolicy();
}
async function readBookingPolicy(){
 const rows=await api('salon_booking_policy?select=version,sections,is_published&id=eq.true');
 const policy=rows?.[0];
 if(!policy)throw new Error('注意事項の内容を取得できません。');
 const saved=Array.isArray(policy.sections)?policy.sections:[];
 for(const section of policyEditorSections){
  const item=saved.find(x=>x.id===section.id);
  document.getElementById('policy-'+section.id).value=item?.body||'';
 }
 document.getElementById('policy-publish').checked=!!policy.is_published;
 const hasPlaceholder=saved.some(s=>String(s.body||'').includes('〇〇@gmail.com'));
 document.getElementById('policy-status').textContent=
  (policy.is_published?'予約フォームに表示中（4項目すべて同意必須）':'下書き（予約フォームには非表示）')
  +' ／ 改訂版：'+policy.version
  +(hasPlaceholder?' ／ 連絡先メールは仮表記のため要修正':'');
}