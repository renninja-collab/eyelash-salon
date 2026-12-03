/* Admin authentication: TOTP setup and verification; secrets never sent to another site. */
window.SalonSecurity=(()=>{
 const base='https://jpiyjtwdnqgfjdvmvxgq.supabase.co';
 const store='eyelash-salon-admin-session-v1', activity=store+'-activity', MAX_IDLE=30*60*1000;
 function aal(token){try{let t=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');return JSON.parse(atob(t)).aal;}catch{return null;}}
 async function request(key,token,path,method='GET',body){
  const r=await fetch(base+'/auth/v1/'+path,{method,cache:'no-store',headers:{apikey:key,Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  let d;try{d=await r.json();}catch{}
  if(!r.ok)throw Error('二段階認証の処理に失敗しました。認証コードや設定を確認してください。');
  return d;
 }
 function ask(secret,qr,verify){return new Promise((resolve,reject)=>{
  const dialog=document.createElement('dialog');dialog.style.cssText='width:min(92vw,420px);max-height:88vh;overflow:auto;border:1px solid #e9e0d7;border-radius:16px;padding:20px;color:#493b33;background:#fffdfa';
  const heading=document.createElement('h2');heading.textContent=secret?'二段階認証を初期設定':'二段階認証';
  const description=document.createElement('p');description.textContent=secret?'認証アプリに新しいアカウントを追加してください。QRコードを読み取るか、設定キーを手動入力し、表示された6桁のコードを入力します。設定キーは他の人に共有しないでください。':'認証アプリに表示されている6桁のコードを入力してください。';
  dialog.append(heading,description);
  if(secret){if(typeof qr==='string'&&qr.startsWith('data:image/svg+xml')){const img=document.createElement('img');img.src=qr;img.alt='二段階認証設定QRコード';img.style.cssText='display:block;width:180px;height:180px;margin:auto';dialog.append(img);}const k=document.createElement('p');k.textContent='設定キー：'+secret;k.style.overflowWrap='anywhere';dialog.append(k);}
  const form=document.createElement('form');const label=document.createElement('label');label.textContent='認証コード（6桁）';const code=document.createElement('input');code.type='text';code.inputMode='numeric';code.autocomplete='one-time-code';code.maxLength=6;code.required=true;code.pattern='[0-9]{6}';label.append(code);
  const status=document.createElement('p');status.setAttribute('role','status');const yes=document.createElement('button');yes.type='submit';yes.textContent='認証する';const no=document.createElement('button');no.type='button';no.textContent='キャンセル';no.style.marginLeft='8px';form.append(label,status,yes,no);dialog.append(form);document.body.append(dialog);
  let busy=false;const close=(value,error)=>{dialog.close();dialog.remove();if(error)reject(error);else resolve(value);};
  no.addEventListener('click',()=>{if(!busy)close(null,Error('二段階認証を中止しました。'));});dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)close(null,Error('二段階認証を中止しました。'));});
  form.addEventListener('submit',async e=>{e.preventDefault();if(busy||!/^[0-9]{6}$/.test(code.value))return;busy=true;yes.disabled=no.disabled=true;try{const result=await verify(code.value);close(result);}catch{status.textContent='認証できませんでした。最新の6桁コードを入力してください。';code.value='';code.focus();}finally{busy=false;yes.disabled=no.disabled=false;}});
  dialog.showModal();
 });}
 async function rpc(key,token,name){
  const r=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',cache:'no-store',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
  if(!r.ok||await r.json()!==true)throw Error('管理者認証を確認できません。');
 }
 async function activate(key,data){await rpc(key,data.access_token,'salon_admin_activate_mfa');return data;}
 async function verify(key,data){
  if(!data?.access_token)throw Error('ログインが必要です。');
  const token=data.access_token;await rpc(key,token,'salon_admin_identity');
  if(aal(token)==='aal2')return activate(key,data);const u=await request(key,token,'user');let factors=Array.isArray(u?.factors)?u.factors:[];
  let factor=factors.find(f=>f.status==='verified'&&f.factor_type==='totp'),enroll=null;
  if(!factor){
   if(factors.some(f=>f.status==='verified'))throw Error('登録済みの認証方法を確認してください。');
   for(const f of factors.filter(x=>x.status==='unverified'&&x.factor_type==='totp'))await request(key,token,'factors/'+encodeURIComponent(f.id),'DELETE');
   enroll=await request(key,token,'factors','POST',{factor_type:'totp',friendly_name:'Fuka Eyelash 管理者',issuer:'Fuka Eyelash'});
   factor=enroll;if(!factor?.id||!enroll?.totp?.secret)throw Error('認証設定を開始できませんでした。');
  }
  try{return await ask(enroll?.totp?.secret,enroll?.totp?.qr_code,async code=>{
   const id=encodeURIComponent(factor.id);const challenge=await request(key,token,'factors/'+id+'/challenge','POST',{});
   const result=await request(key,token,'factors/'+id+'/verify','POST',{challenge_id:challenge.id,code});
   if(!result?.access_token||!result.refresh_token||aal(result.access_token)!=='aal2')throw Error('認証結果を確認できません。');return await activate(key,{...result,user:result.user||u});
  });}catch(e){if(enroll)try{await request(key,token,'factors/'+encodeURIComponent(factor.id),'DELETE');}catch{}throw e;}
 }
 function touch(){sessionStorage.setItem(activity,String(Date.now()));}
 function fresh(){const t=Number(sessionStorage.getItem(activity)||0);return t>0&&Date.now()>=t&&Date.now()-t<MAX_IDLE;}
 function clear(){sessionStorage.removeItem(store);sessionStorage.removeItem(activity);}
 function protect(onLock){let last=0,locked=false;const lock=()=>{if(locked)return;locked=true;clear();onLock();};function check(){if(sessionStorage.getItem(store)&&!fresh())lock();}
  function activityEvent(){if(!sessionStorage.getItem(store))return;if(!fresh()){lock();return;}if(Date.now()-last>10000){last=Date.now();touch();}}
  for(const name of ['pointerdown','keydown','touchstart'])document.addEventListener(name,activityEvent,{passive:true});
  document.addEventListener('visibilitychange',check);window.addEventListener('pageshow',check);setInterval(check,15000);
 }
 return {verify,aal,touch,fresh,clear,protect};
})();