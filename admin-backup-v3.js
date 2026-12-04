/* Local encrypted backup. No backup password or plaintext file is uploaded. */
(()=>{
'use strict';
const el=id=>document.getElementById(id);
const MAGIC=new TextEncoder().encode('FUKA-BACKUP-V1\n'), ITER=600000;
const TABLES=['fuka_gmail_booking_delivery','salon_booking_control','salon_booking_history','salon_booking_notification_outbox','salon_booking_policy','salon_booking_proposals','salon_booking_reschedule_history','salon_bookings','salon_contact_logs','salon_customer_mail_jobs','salon_customer_mail_settings','salon_customer_visits','salon_customers','salon_menus','salon_open_days','salon_payments','salon_settings','salon_time_blocks'];
const status=msg=>{el('backup-status').textContent=msg;};
const lastKey='fuka-backup-last-created-v1';
const verifierKey='fuka-backup-password-verifier-v1';
const verifierText='FUKA-LOCAL-PASSWORD-CHECK-V1';
function readVerifier(){try{return localStorage.getItem(verifierKey);}catch{throw Error('このブラウザでパスワード照合情報を保存できません。通常のSafariで開いてください。');}}
function writeVerifier(value){try{localStorage.setItem(verifierKey,value);if(localStorage.getItem(verifierKey)!==value)throw Error();}catch{throw Error('パスワード照合情報を保存できませんでした。ブラウザの設定を確認してください。');}}
async function makeVerifier(password){
 const blob=await encrypt(new TextEncoder().encode(verifierText),password);
 return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
}
async function checkVerifier(record,password){
 try{const bytes=Uint8Array.from(atob(record),c=>c.charCodeAt(0));
  return new TextDecoder().decode(await decrypt(bytes.buffer,password))===verifierText;
 }catch{return false;}
}
function strong(password){if(Array.from(password).length<16)throw Error('バックアップ専用パスワードを16文字以上にしてください。');}
function showPasswordState(){
 try{const exists=readVerifier()!==null;
  el('backup-password-state').textContent=exists?'専用パスワード登録済み（このブラウザ）':'初回設定：以前のバックアップと同じ専用パスワードを入力してください。';
  el('backup-confirm-wrap').hidden=exists;el('backup-change-fold').hidden=!exists;
  el('backup-create').textContent=exists?'一括バックアップを作成':'パスワードを登録してバックアップを作成';
 }catch(e){el('backup-password-state').textContent=e.message;el('backup-confirm-wrap').hidden=false;el('backup-change-fold').hidden=true;}
}
function clearPasswords(){for(const id of ['backup-password','backup-confirm','backup-verify-password','backup-change-current','backup-change-new','backup-change-confirm'])el(id).value='';}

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
async function run(fn){if(busy||sharing)return;busy=true;el('backup-create').disabled=true;el('backup-check').disabled=true;el('backup-change-btn').disabled=true;try{cryptoReady();await authorize();await fn();}catch(e){status(e instanceof DOMException?'復号・暗号化に失敗しました。パスワードとファイルを確認してください。':e.message||'処理に失敗しました。');}finally{busy=false;el('backup-create').disabled=false;el('backup-check').disabled=false;el('backup-change-btn').disabled=false;clearPasswords();showPasswordState();}}
el('backup-create').addEventListener('click',()=>run(async()=>{
 clearDownload();
 const password=el('backup-password').value;
 strong(password);
 const record=readVerifier();
 if(record!==null){
  status('登録済みパスワードを確認しています…');
  if(!await checkVerifier(record,password))throw Error('登録済みの専用パスワードと一致しません。バックアップは作成していません。');
 }else if(password!==el('backup-confirm').value)throw Error('確認用パスワードが一致しません。');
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
 if(readVerifier()!==record)throw Error('別の画面でパスワード設定が変更されました。もう一度お試しください。');
 if(record===null){
  const newRecord=await makeVerifier(password);
  await authorize();
  if(readVerifier()!==null)throw Error('別の画面でパスワードが登録されました。もう一度お試しください。');
  writeVerifier(newRecord);
 }
 showPasswordState();
 downloadUrl=URL.createObjectURL(blob);
 const link=el('backup-download');link.href=downloadUrl;link.download='fuka-backup-'+data.created_at.replace(/[^0-9]/g,'').slice(0,14)+'-UTC.fukabackup';link.hidden=false;
 shareFile=new File([blob],link.download,{type:'application/octet-stream'});
 const supported=supportsFileShare(shareFile);el('backup-save-actions').hidden=false;el('backup-share').disabled=!supported;el('backup-share-note').textContent=supported?'共有メニューの「ファイルに保存」からフォルダを選べます。':'このブラウザではファイルの直接共有ができません。通常のダウンロード後、ファイルアプリで移動してください。';
 try{localStorage.setItem(lastKey,new Date().toISOString());}catch{}
 showLast();status(supported?'暗号化と復号テスト成功。「保存先を選んで保存する」を押してください。':'暗号化と復号テスト成功。「通常のダウンロード」を押してください。');
}));
el('backup-check').addEventListener('click',()=>run(async()=>{
 const file=el('backup-file').files?.[0],password=el('backup-verify-password').value;
 if(!file||!password)throw Error('保存したファイルとバックアップ専用パスワードを指定してください。');
 if(file.size>150*1024*1024)throw Error('ファイルが大きすぎます。パソコンで確認してください。');
 status('端末内でファイルを検証しています…');
 const data=validate(await decrypt(await file.arrayBuffer(),password));
 await authorize();
 status('復号・形式の確認成功。保存日時：'+new Date(data.created_at).toLocaleString('ja-JP')+'／顧客 '+data.tables.salon_customers.length+'件／予約 '+data.tables.salon_bookings.length+'件。データベースへの復元は行っていません。');
}));
el('backup-change-btn').addEventListener('click',()=>run(async()=>{
 const record=readVerifier();
 if(record===null)throw Error('先に専用パスワードを登録してください。');
 const current=el('backup-change-current').value,next=el('backup-change-new').value;
 if(!await checkVerifier(record,current))throw Error('現在の専用パスワードが一致しません。');
 strong(next);
 if(next!==el('backup-change-confirm').value)throw Error('新しいパスワードの確認が一致しません。');
 if(next===current)throw Error('現在と異なるパスワードを入力してください。');
 if(!confirm('変更後も過去のファイルには以前のパスワードが必要です。変更しますか？')){status('変更を中止しました。');return;}
 const newRecord=await makeVerifier(next);
 await authorize();
 if(readVerifier()!==record)throw Error('別の画面で設定が変更されました。もう一度お試しください。');
 writeVerifier(newRecord);clearDownload();showPasswordState();status('専用パスワードを変更しました。次回から新しいパスワードを使ってください。');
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
document.getElementById('logout-btn').addEventListener('click',()=>{clearDownload();clearPasswords();});
window.addEventListener('pagehide',()=>{clearDownload();clearPasswords();});
window.addEventListener('storage',e=>{if(e.key===verifierKey||e.key===null){clearDownload();clearPasswords();showPasswordState();}});
showLast();showPasswordState();
})();