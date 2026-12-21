'use strict';
// 予約情報と運営者専用顧客台帳を結びつける。公開ページでは読み込まない。
function bookingCustomerTools(card, booking, options={}) {
 const refresh=options.refresh||loadBookings;
 const section=document.createElement('details');section.style.marginTop='13px';
 const label=document.createElement('summary');
 label.textContent='顧客台帳・メモを管理';label.style.fontWeight='600';label.style.cursor='pointer';
 section.append(label);
 const box=document.createElement('div');box.style.marginTop='12px';
 const state=document.createElement('p');state.className='muted';
 state.textContent='来店状況：'+({completed:'来店完了',no_show:'未来店',unmarked:'未記録'}[booking.attendance_status]||'未登録')
  +(booking.customer_id?' ／ 顧客台帳に紐付け済み':' ／ 顧客未紐付け');
 box.append(state);
 if(booking.customer_id){
  const link=document.createElement('a');
  link.href='./customers.html?customer='+encodeURIComponent(booking.customer_id);
  link.textContent='このお客様の顧客台帳を開く';
  box.append(link);
 }
 const hint=document.createElement('p');hint.className='muted';
 hint.textContent='顧客番号は管理者だけが確認できます。候補の照合は必ず人が行ってください。';
 box.append(hint);
 const searchLabel=document.createElement('label');searchLabel.textContent='登録済みのお客様を名前・電話番号で検索';
 const search=document.createElement('input');search.type='search';search.placeholder='名前、フリガナ、電話番号で検索';
 const candidateLabel=document.createElement('label');candidateLabel.textContent='紐付けするお客様（管理者だけに表示）';
 const select=document.createElement('select');
 select.append(new Option('一覧を読み込み中...',''));
 box.append(searchLabel,search,candidateLabel,select);
 const suggested=document.createElement('p');suggested.className='muted';
 box.append(suggested);
 const editor=document.createElement('div');editor.style.marginTop='14px';
 const title=document.createElement('p');title.textContent='お客様情報・メモの編集';title.style.fontWeight='600';editor.append(title);
 const editHint=document.createElement('p');editHint.className='muted';editHint.textContent='新規のお客様は来店完了前でも保存できます。登録済みのお客様は先に紐付けを確認してください。';editor.append(editHint);
 function field(labelText,tag,type,max,placeholder){
  const label=document.createElement('label');label.textContent=labelText;
  const input=document.createElement(tag);if(type)input.type=type;input.maxLength=max;input.placeholder=placeholder||'';input.disabled=true;
  if(tag==='textarea'){input.style.width='100%';input.style.minHeight='70px';}
  label.append(input);editor.append(label);return input;
 }
 const name=field('お名前','input','text',80,'姓・名');
 const kana=field('フリガナ（任意）','input','text',100,'全角カタカナ');
 const phone=field('電話番号（任意）','input','tel',40,'電話番号');
 const instagram=field('Instagramアカウント（任意）','input','text',31,'@ユーザーネーム');
 instagram.autocapitalize='none';instagram.spellcheck=false;
 const email=field('メールアドレス（任意）','input','email',254,'example@email.com');
 email.autocapitalize='none';email.spellcheck=false;
 const contactHint=document.createElement('p');contactHint.className='muted';contactHint.textContent='顧客台帳用の連絡先です。この予約のメール送信先は変更しません。';editor.append(contactHint);
 const main=field('メインメモ（顧客台帳に保存）','textarea',null,2000,'お客様について継続して記録したいこと');
 const draftHint=document.createElement('p');draftHint.className='muted';draftHint.style.whiteSpace='pre-wrap';editor.append(draftHint);
 box.append(editor);
 const notesLabel=document.createElement('label');notesLabel.textContent='施術メモ（次の予約時にカレンダー上部へ表示）';
 const notes=document.createElement('textarea');notes.maxLength=2000;
 notes.placeholder='今回の施術について、次回確認したいことなど。履歴にも日付付きで残ります。';
 notes.style.width='100%';notes.style.minHeight='70px';notes.disabled=true;
 box.append(notesLabel,notes);
 const buttons=document.createElement('div');buttons.className='row';buttons.style.flexWrap='wrap';
 const linkBtn=document.createElement('button');linkBtn.type='button';linkBtn.className='secondary';linkBtn.textContent='顧客との紐付けを保存';
 const noShowBtn=document.createElement('button');noShowBtn.type='button';noShowBtn.className='danger';noShowBtn.textContent='未来店として記録';
 const resetBtn=document.createElement('button');resetBtn.type='button';resetBtn.className='secondary';resetBtn.textContent='来店状況の記録を取り消す';
 if(booking.attendance_status!=='completed')buttons.append(linkBtn);
 if(booking.status==='confirmed'){
  if(booking.attendance_status==='unmarked')buttons.append(noShowBtn);
  else buttons.append(resetBtn);
 }
 const noteSave=document.createElement('button');noteSave.type='button';noteSave.textContent='お客様情報・メモを保存';noteSave.disabled=true;
 if(booking.status==='confirmed'&&booking.attendance_status!=='no_show')buttons.prepend(noteSave);
 if(booking.attendance_status==='completed'){search.disabled=true;select.disabled=true;}
 const canEdit=booking.status==='confirmed'&&booking.attendance_status!=='no_show';
 box.append(buttons);
 const feedback=document.createElement('p');feedback.className='muted';
 feedback.setAttribute('role','status');
 box.append(feedback);
 section.append(box);card.append(section);
 let customers=[],loaded=false,loadVersion=0,draftMain='';
 linkBtn.disabled=true;
 const digits=v=>String(v||'').replace(/[^0-9]/g,'');
 function fill(){
  const term=search.value.trim().toLowerCase();
  const matched=customers.filter(c=>{
   if(!term)return true;
   return [c.name,c.name_kana,c.customer_number,c.phone].some(v=>String(v??'').toLowerCase().includes(term)
    ||digits(term).length>=4&&digits(v).includes(digits(term)));
  }).slice(0,200);
  const current=select.value||String(booking.customer_id||'');
  select.replaceChildren();
  select.append(new Option('未選択（初回来店なら顧客を新規登録・採番待ち）',''));
  for(const c of matched){
   select.append(new Option((c.customer_number?'No.'+c.customer_number:'採番待ち')+' '+c.name+' / '+(c.name_kana||'読み未登録')+' / '+(c.phone||'電話未登録'),String(c.id)));
  }
  if(current&&!matched.some(x=>String(x.id)===current)){
   const c=customers.find(x=>String(x.id)===current);
   if(c)select.append(new Option((c.customer_number?'No.'+c.customer_number:'採番待ち')+' '+c.name,String(c.id)));
  }
  if(Array.from(select.options).some(x=>x.value===current))select.value=current;
  const same=customers.filter(c=>{
   const phone=digits(booking.phone);
   return phone.length>=10&&phone===digits(c.phone)||
    c.name===booking.customer_name&&c.name_kana&&c.name_kana===booking.customer_name_kana;
  });
  suggested.textContent=same.length
   ? '照合候補：'+same.map(x=>'No.'+x.customer_number+' '+x.name).join(' / ')+'。同一人物か必ず確認してください。'
   : '自動一致候補なし。既存のお客様かどうかを確認してください。';
 }
 section.addEventListener('toggle',async()=>{
  if(!section.open||loaded)return;
  const request=++loadVersion;loaded=false;linkBtn.disabled=true;noteSave.disabled=true;
  try{
   const rows=await api('salon_customers?select=id,customer_number,name,name_kana,phone&order=customer_number.asc&limit=1000');
   if(request!==loadVersion)return;
   customers=rows||[];
   const records=await api('salon_bookings?select=id,customer_id,customer_name,customer_name_kana,phone,email,instagram_id,admin_email_draft,admin_instagram_draft,admin_main_note_draft,admin_visit_note_draft&id=eq.'+Number(booking.id));
   if(request!==loadVersion)return;
   if(records?.length!==1)throw Error('予約情報を特定できませんでした。');
   const record=records[0];
   if(String(record.customer_id??'')!==String(booking.customer_id??''))throw Error('紐付けが変更されています。ページを更新してください。');
   let customer=null;
   if(record.customer_id){
    const found=await api('salon_customers?select=id,customer_number,name,name_kana,phone,email,instagram_username,treatment_notes&id=eq.'+Number(record.customer_id));
    if(request!==loadVersion)return;
    if(found?.length!==1)throw Error('紐付け済みのお客様を取得できませんでした。');
    customer=found[0];
    if(!customers.some(c=>String(c.id)===String(customer.id)))customers.unshift(customer);
   }
   name.value=customer?.name??record.customer_name??'';
   kana.value=customer?.name_kana??record.customer_name_kana??'';
   phone.value=customer?.phone??record.phone??'';
   instagram.value=record.admin_instagram_draft??(customer?(customer.instagram_username??''):(record.instagram_id??''));
   email.value=record.admin_email_draft??(customer?(customer.email??''):(record.email??''));
   if(customer&&(record.admin_email_draft!==null||record.admin_instagram_draft!==null)){
    contactHint.textContent='紐付け前に保存した連絡先がある場合は入力欄に表示しています。既存カルテの情報と照合してから保存してください。保存してもこの予約のメール送信先は変更しません。';
   }
   draftMain=record.admin_main_note_draft??'';
   main.value=customer?(customer.treatment_notes??''):draftMain;
   if(customer&&draftMain&&draftMain!==main.value){
    draftHint.textContent='紐付け前に保存したメインメモ：\n'+draftMain+'\n必要に応じて上のメインメモ欄に追記してください。';
   }
   notes.value=record.admin_visit_note_draft??'';
   if(booking.attendance_status==='completed'){
    const visits=await api('salon_customer_visits?select=id,treatment_notes,next_visit_note&booking_id=eq.'+Number(booking.id));
    if(request!==loadVersion)return;
    if(visits?.length!==1)throw Error('この予約の来店履歴を特定できませんでした。');
    notes.value=visits[0].next_visit_note||visits[0].treatment_notes||'';
   }
   fill();loaded=true;linkBtn.disabled=booking.attendance_status==='completed';noteSave.disabled=!canEdit;
   for(const field of [name,kana,phone,instagram,email,main,notes])field.disabled=!canEdit;
   feedback.textContent='';
  }catch(e){feedback.textContent='顧客台帳の読み込みに失敗：'+e.message;}
 });
 search.addEventListener('input',fill);
 for(const input of [name,kana,phone,instagram,email,main,notes])input.addEventListener('input',()=>{input.dataset.edited='1';});
 async function saveDetails(action){
  if(!loaded)throw Error('顧客台帳の読み込みを確認してください。');
  const target=select.value?Number(select.value):null;
  const linked=booking.customer_id?Number(booking.customer_id):null;
  if(action!=='link'&&target!==linked)throw Error('先に「顧客との紐付けを保存」を押してください。');
  if(action!=='link'&&!name.value.trim())throw Error('お名前を入力してください。');
  if(action!=='link'&&linked&&draftMain&&draftMain!==main.value&&!main.value.includes(draftMain)&&!confirm('紐付け前のメインメモが現在の入力欄に含まれていません。この内容で保存しますか？'))return null;
  if(action!=='link'&&email.value.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()))throw Error('メールアドレスの形式を確認してください。');
  if(action!=='link'&&instagram.value.trim()&&!/^@?[a-zA-Z0-9._]{1,30}$/.test(instagram.value.trim()))throw Error('Instagramはユーザーネームを入力してください。');
  return api('rpc/salon_admin_save_booking_customer_v2',{method:'POST',body:{
   p_booking_id:Number(booking.id),p_expected_customer_id:linked,p_customer_id:target,
   p_name:name.value.trim(),p_kana:kana.value.trim(),p_phone:phone.value.trim(),
   p_main_note:main.value.trim(),p_visit_note:notes.value.trim(),p_action:action,p_email:email.value.trim(),p_instagram:instagram.value.trim()
  }});
 }
 linkBtn.addEventListener('click',()=>runAction(linkBtn,async()=>{
  if(!loaded)throw new Error('顧客台帳の読み込みを確認してください。');
  if(!select.value)throw new Error('既存のお客様を選択してください。新規のお客様は来店完了時に自動登録されます。');
  const customer=customers.find(x=>String(x.id)===select.value);
  if(!customer)throw new Error('お客様を選び直してください。');
  if(!confirm(booking.booking_number+' を No.'+customer.customer_number+' '+customer.name+' に紐付けますか？'))return;
  if([name,kana,phone,instagram,email,main,notes].some(el=>el.dataset.edited==='1')&&!confirm('未保存の入力内容があります。紐付けを変更すると画面が更新されます。続けますか？'))return;
  await saveDetails('link');
  await refresh();showMessage('既存のお客様と予約を紐付けました。','success');
 }));
 noShowBtn.addEventListener('click',()=>runAction(noShowBtn,async()=>{
  if((await api('salon_payments?select=id&booking_id=eq.'+Number(booking.id))).length)throw Error('入金記録があります。先に入金記録を確認してください。');
  if(!confirm(booking.booking_number+' を未来店（来店回数には含めない）として記録しますか？'))return;
  await api('rpc/salon_admin_mark_no_show',{method:'POST',body:{p_booking_id:booking.id}});
  await refresh();showMessage('未来店を記録しました。','success');
 }));
 noteSave.addEventListener('click',()=>runAction(noteSave,async()=>{
  const result=await saveDetails('save');if(!result)return;
  await refresh();
  showMessage(booking.customer_id?'お客様情報・メモを保存しました。':'お客様情報・メモを予約に保存しました。来店完了時に顧客台帳へ反映されます。','success');
 }));
 resetBtn.addEventListener('click',()=>runAction(resetBtn,async()=>{
  if((await api('salon_payments?select=id&booking_id=eq.'+Number(booking.id))).length)throw Error('入金記録があります。先に入金記録を確認してください。');
  if(!confirm('来店完了・未来店の記録を取り消しますか？\n来店完了の場合、その予約に紐付く施術メモも削除されます。'))return;
  await api('rpc/salon_admin_reset_attendance',{method:'POST',body:{p_booking_id:booking.id}});
  await refresh();showMessage('来店状況を未記録に戻しました。','success');
 }));
 return {
  checkoutEdits(){
   if(!loaded)return null;
   const fields=[name,kana,phone,instagram,email,main,notes];
   const linked=booking.customer_id?Number(booking.customer_id):null;
   const target=select.value?Number(select.value):null;
   if(target!==linked)throw Error('先に「顧客との紐付けを保存」を押してください。');
   if(!fields.some(e=>e.dataset.edited==='1'))return null;
   if(!name.value.trim())throw Error('お名前を入力してください。');
   if(linked&&draftMain&&draftMain!==main.value&&!main.value.includes(draftMain)&&!confirm('紐付け前のメインメモが現在の入力欄に含まれていません。この内容で保存しますか？'))throw Error('会計を中止しました。');
   if(email.value.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()))throw Error('メールアドレスの形式を確認してください。');
   if(instagram.value.trim()&&!/^@?[a-zA-Z0-9._]{1,30}$/.test(instagram.value.trim()))throw Error('Instagramはユーザーネームを入力してください。');
   return {expected_customer_id:linked,customer_id:target,name:name.value.trim(),kana:kana.value.trim(),phone:phone.value.trim(),main_note:main.value.trim(),visit_note:notes.value.trim(),email:email.value.trim(),instagram:instagram.value.trim()};
  }
 };

}

