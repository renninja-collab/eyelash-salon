'use strict';
const BASE='https://jpiyjtwdnqgfjdvmvxgq.supabase.co', KEY='sb_publishable_0WJdc3bQYjImcdamMrF4aw_T-bOzFAk', STORE='eyelash-salon-admin-session-v1', IDLE='eyelash-salon-admin-session-v1-activity';
const el=id=>document.getElementById(id);let authSession=null,factorId=null;
const allowed=['admin-bookings.html','schedule.html','customers.html'];const target=new URLSearchParams(location.search).get('return');const destination=allowed.includes(target)?target:'admin-bookings.html';
async function request(path,method='GET',body,token){const r=await fetch(BASE+path,{method,cache:'no-store',headers:{apikey:KEY,...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});let d=null;try{d=await r.json();}catch{}if(!r.ok)throw Error('認証に失敗しました。入力内容を確認してください。');return d;}
function message(s){el('msg').textContent=s;}
function claims(token){try{return JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));}catch{return {};}}
function clearSetup(){el('secret').textContent='';el('qr').removeAttribute('src');el('setup').hidden=true;}
async function run(btn,task){btn.disabled=true;message('処理中…');try{await task();}catch(e){message(e.message||'処理に失敗しました。');}finally{btn.disabled=false;}}
async function logout(){const t=authSession?.access_token;authSession=null;factorId=null;clearSetup();sessionStorage.removeItem(STORE);sessionStorage.removeItem(IDLE);if(t)try{await request('/auth/v1/logout?scope=local','POST',undefined,t);}catch{}location.replace('./security.html?return='+encodeURIComponent(destination));}
async function finish(d){const access=d.access_token;if(claims(access).aal!=='aal2')throw Error('二段階認証を確認できません。');const ok=await request('/rest/v1/rpc/salon_admin_activate_mfa','POST',{},access);if(ok!==true)throw Error('管理者権限を確認できません。');sessionStorage.setItem(STORE,JSON.stringify({access_token:access,refresh_token:d.refresh_token,expires_at:d.expires_at||Math.floor(Date.now()/1000)+(d.expires_in||3600),email:d.user?.email||authSession?.user?.email||''}));sessionStorage.setItem(IDLE,String(Date.now()));authSession=null;clearSetup();location.replace('./'+destination);}
async function prepare(d){authSession=d;const token=d.access_token;
 const isOwner=await request('/rest/v1/rpc/salon_admin_identity','POST',{},token);if(isOwner!==true)throw Error('管理者アカウントではありません。');
 const u=await request('/auth/v1/user','GET',undefined,token);const factors=Array.isArray(u.factors)?u.factors:[];
 const verified=factors.find(f=>f.factor_type==='totp'&&f.status==='verified');
 el('login').hidden=true;el('verify').hidden=false;
 if(verified){factorId=verified.id;message('認証アプリに表示される6桁のコードを入力してください。');return;}
 // Remove only abandoned, unverified TOTP enrollments before starting a new one.
 for(const factor of factors.filter(f=>f.factor_type==='totp'&&f.status==='unverified'))await request('/auth/v1/factors/'+encodeURIComponent(factor.id),'DELETE',undefined,token);
 const factor=await request('/auth/v1/factors','POST',{factor_type:'totp',friendly_name:'Fuka Eyelash',issuer:'Fuka Eyelash'},token);
 factorId=factor.id;el('setup').hidden=false;el('secret').textContent=factor.totp.secret;
 const qr=factor.totp.qr_code;if(typeof qr==='string'&&qr.startsWith('data:image/svg+xml'))el('qr').src=qr;else if(typeof qr==='string'&&qr.startsWith('<svg'))el('qr').src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(qr);
 message('認証アプリに登録し、6桁のコードを入力してください。設定キーは他の人に共有しないでください。');
}
el('login').addEventListener('submit',e=>{e.preventDefault();run(el('login-btn'),async()=>{const d=await request('/auth/v1/token?grant_type=password','POST',{email:el('email').value.trim(),password:el('password').value});el('password').value='';await prepare(d);});});
el('verify').addEventListener('submit',e=>{e.preventDefault();run(el('verify-btn'),async()=>{if(!authSession||!factorId)throw Error('ログインし直してください。');const code=el('code').value.trim();if(!/^\d{6}$/.test(code))throw Error('6桁のコードを入力してください。');const path='/auth/v1/factors/'+encodeURIComponent(factorId);const ch=await request(path+'/challenge','POST',{},authSession.access_token);const d=await request(path+'/verify','POST',{challenge_id:ch.id,code},authSession.access_token);el('code').value='';await finish(d);});});
el('cancel').addEventListener('click',logout);
window.addEventListener('pagehide',()=>clearSetup());
