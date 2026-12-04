/* Local encrypted backup. No backup password or plaintext file is uploaded. */
(()=>{
'use strict';
const el=id=>document.getElementById(id);
const MAGIC=new TextEncoder().encode('FUKA-BACKUP-V1\n'), ITER=600000;
const TABLES=['fuka_gmail_booking_delivery','salon_booking_control','salon_booking_history','salon_booking_notification_outbox','salon_booking_policy','salon_booking_proposals','salon_booking_reschedule_history','salon_bookings','salon_contact_logs','salon_customer_mail_jobs','salon_customer_mail_settings','salon_customer_visits','salon_customers','salon_menus','salon_open_days','salon_payments','salon_settings','salon_time_blocks'];
const status=msg=>{el('backup-status').textContent=msg;};
const lastKey='fuka-backup-last-created-v1';
const cryptoReady=()=>{if(!window.isSecureContext||!globalThis.crypto?.subtle)throw Error('Safariなどの対応ブラウザでHTTPSの管理画面を開いてください。');};
async function derive(password,salt){
 const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITER},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function validate(bytes){
 const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 if(data.format!=='fuka-salon-data-v1'||!data.created_at||!data.tables||TABLES.some(t=>!Array.isArray(data.tables[t])))throw Error('バックアップの形式が正しくありません。');
 return data;
}
async function encrypt(bytes,password){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await derive(password,salt);
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:MAGIC,tagLength:128},key,bytes);
 return new Blob([MAGIC,salt,iv,encrypted],{type:'application/octet-stream'});
}
async function decrypt(buffer,password){
 const b=new Uint8Array(buffer), n=MAGIC.length;
 if(b.length<n+16+12+16||MAGIC.some((v,i)=>b[i]!==v))throw Error('対応するバックアップファイルではありません。');
 const salt=b.slice(n,n+16),iv=b.slice(n+16,n+28),key=await derive(password,salt);
 return crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:MAGIC,tagLength:128},key,b.slice(n+28));
}
async function authorize(){
 if(!SalonSecurity.fresh()||!await isAdmin())throw Error('管理者としてログインし直してください。');
}
function showLast(){
 try{const last=localStorage.getItem(lastKey);el('backup-last').textContent=last?'前回ファイル作成（このブラウザ）：'+new Date(last).toLocaleString('ja-JP'):'前回ファイル作成：記録なし';}catch{}
}
let busy=false,downloadUrl=null,shareFile=null,sharing=false;
function supportsFileShare(file){try{return typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&navigator.canShare({files:[file]});}catch{return false;}}
function clearDownload(){if(downloadUrl)URL.revokeObjectURL(downloadUrl);downloadUrl=null;shareFile=null;const a=el('backup-download');a.hidden=true;a.removeAttribute('href');el('backup-save-actions').hidden=true;el('backup-share').disabled=true;}
async function run(fn){if(busy||sharing)return;busy=true;el('backup-create').disabled=true;el('backup-check').disabled=true;try{cryptoReady();await authorize();await fn();}catch(e){status(e instanceof DOMException?'復号・暗号化に失敗しました。パスワードとファイルを確認してください。':e.message||'処理に失敗しました。');}finally{busy=false;el('backup-create').disabled=false;el('backup-check').disabled=false;el('backup-password').value='';el('backup-confirm').value='';}}
el('backup-create').addEventListener('click',()=>run(async()=>{
 clearDownload();
 const password=el('backup-password').value;
 if(Array.from(password).length<16)throw Error('バックアップ専用パスワードを16文字以上にしてください。');
 if(password!==el('backup-confirm').value)throw Error('確認用パスワードが一致しません。');
 status('業務データを取得しています…');
 const token=await accessToken();
 const res=await fetch(SUPABASE_URL+'/rest/v1/rpc/salon_admin_backup_snapshot_v1',{method:'POST',cache:'no-store',headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
 if(!res.ok)throw Error('バックアップの取得に失敗しました。ログイン状態を確認してください。');
 const raw=await res.arrayBuffer();const data=validate(raw);
 status('端末内で暗号化・復号確認しています…');
 const blob=await encrypt(raw,password);
 const reopened=await decrypt(await blob.arrayBuffer(),password);
 const a=new Uint8Array(raw),b=new Uint8Array(reopened);
 if(a.length!==b.length||a.some((v,i)=>v!==b[i]))throw Error('暗号化後の検証に失敗しました。');
 await authorize();
 downloadUrl=URL.createObjectURL(blob);
 const link=el('backup-download');link.href=downloadUrl;link.download='fuka-backup-'+data.created_at.replace(/[^0-9]/g,'').slice(0,14)+'-UTC.fukabackup';link.hidden=false;
 shareFile=new File([blob],link.download,{type:'application/octet-stream'});
 const supported=supportsFileShare(shareFile);el('backup-save-actions').hidden=false;el('backup-share').disabled=!supported;el('backup-share-note').textContent=supported?'共有メニューの「ファイルに保存」からフォルダを選べます。':'このブラウザではファイルの直接共有ができません。通常のダウンロード後、ファイルアプリで移動してください。';
 try{localStorage.setItem(lastKey,new Date().toISOString());}catch{}
 showLast();status(supported?'暗号化と復号テスト成功。「保存先を選んで保存する」を押してください。':'暗号化と復号テスト成功。「通常のダウンロード」を押してください。');
}));
el('backup-check').addEventListener('click',()=>run(async()=>{
 const file=el('backup-file').files?.[0],password=el('backup-password').value;
 if(!file||!password)throw Error('保存したファイルとバックアップ専用パスワードを指定してください。');
 if(file.size>150*1024*1024)throw Error('ファイルが大きすぎます。パソコンで確認してください。');
 status('端末内でファイルを検証しています…');
 const data=validate(await decrypt(await file.arrayBuffer(),password));
 await authorize();
 status('復号・形式の確認成功。保存日時：'+new Date(data.created_at).toLocaleString('ja-JP')+'／顧客 '+data.tables.salon_customers.length+'件／予約 '+data.tables.salon_bookings.length+'件。データベースへの復元は行っていません。');
}));
el('backup-share').addEventListener('click',async()=>{
 if(sharing||busy)return;
 if(!SalonSecurity.fresh()){clearDownload();status('ログインし直してバックアップを作成してください。');return;}
 const file=shareFile;
 if(!file||!supportsFileShare(file)){status('直接共有に対応していません。通常のダウンロードをご利用ください。');return;}
 sharing=true;el('backup-share').disabled=true;el('backup-create').disabled=true;
 try{
  await navigator.share({files:[file]});
  status('共有メニューの操作が終了しました。「ファイル」アプリで保存先にファイルがあるか確認してください。');
 }catch(e){
  status(e?.name==='AbortError'?'保存操作を中止しました。もう一度保存先を選べます。':'共有メニューを開けませんでした。もう一度試すか、通常のダウンロードをご利用ください。');
 }finally{sharing=false;el('backup-share').disabled=!shareFile||!supportsFileShare(shareFile);el('backup-create').disabled=busy;}
});
el('backup-download').addEventListener('click',e=>{if(!SalonSecurity.fresh()){e.preventDefault();clearDownload();status('ログインし直してバックアップを作成してください。');}});
document.getElementById('logout-btn').addEventListener('click',clearDownload);
window.addEventListener('pagehide',clearDownload);
showLast();
})();