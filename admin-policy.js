'use strict';
let bookingPolicyAdminInitialized=false;
async function loadBookingPolicyAdmin(){
 if(!bookingPolicyAdminInitialized){
  bookingPolicyAdminInitialized=true;
  const save=document.getElementById('policy-save');
  save.addEventListener('click',()=>runAction(save,async()=>{
   const contents=document.getElementById('policy-content').value.trim();
   const publish=document.getElementById('policy-publish').checked;
   if(publish&&!confirm('この注意事項・キャンセル規定を予約フォームに公開しますか？\n公開すると予約前に同意が必須になります。'))return;
   const rows=await api('rpc/salon_admin_save_booking_policy',{
    method:'POST',body:{p_content:contents,p_publish:publish}
   });
   await readBookingPolicy();
   showMessage(rows?.[0]?.is_published
     ? '注意事項を公開しました。新規予約時に同意が必須になります。'
     : '注意事項を下書きとして保存しました。現在は非公開です。','success');
  }));
  document.getElementById('policy-reload').addEventListener('click',()=>
   runAction(document.getElementById('policy-reload'),readBookingPolicy));
 }
 return readBookingPolicy();
}
async function readBookingPolicy(){
 const rows=await api('salon_booking_policy?select=version,content,is_published&id=eq.true');
 const policy=rows?.[0];
 if(!policy)throw new Error('注意事項の設定を取得できませんでした。');
 document.getElementById('policy-content').value=policy.content||'';
 document.getElementById('policy-publish').checked=!!policy.is_published;
 document.getElementById('policy-status').textContent=(policy.is_published
  ? '現在公開中（予約時の同意が必須）' : '現在非公開（規定内容は準備中）')
  +' ／ バージョン：'+policy.version;
}
