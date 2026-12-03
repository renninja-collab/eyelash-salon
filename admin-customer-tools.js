'use strict';
// 予約情報と運営者専用顧客台帳を結びつける。公開ページでは読み込まない。
function bookingCustomerTools(card, booking, options={}) {
 const refresh=options.refresh||loadBookings;
 const section=document.createElement('details');section.style.marginTop='13px';
 const label=document.createElement('summary');
 label.textContent='顧客台帳・来店完了を管理';label.style.fontWeight='600';label.style.cursor='pointer';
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
 const notesLabel=document.createElement('label');notesLabel.textContent='施術メモ（次の予約時にカレンダー上部へ表示）';
 const notes=document.createElement('textarea');notes.maxLength=2000;
 notes.placeholder='今回の施術について、次回確認したいことなど。履歴にも日付付きで残ります。';
 notes.style.width='100%';notes.style.minHeight='70px';
 box.append(notesLabel,notes);
 const buttons=document.createElement('div');buttons.className='row';buttons.style.flexWrap='wrap';
 const linkBtn=document.createElement('button');linkBtn.type='button';linkBtn.className='secondary';linkBtn.textContent='顧客との紐付けを保存';
 const completeBtn=document.createElement('button');completeBtn.type='button';completeBtn.textContent='来店完了として記録';
 const noShowBtn=document.createElement('button');noShowBtn.type='button';noShowBtn.className='danger';noShowBtn.textContent='未来店として記録';
 const resetBtn=document.createElement('button');resetBtn.type='button';resetBtn.className='secondary';resetBtn.textContent='来店状況の記録を取り消す';
 if(booking.attendance_status!=='completed')buttons.append(linkBtn);
 if(booking.status==='confirmed'){
  if(booking.attendance_status==='unmarked')buttons.append(completeBtn,noShowBtn);
  else buttons.append(resetBtn);
 }
 const noteSave=document.createElement('button');noteSave.type='button';noteSave.textContent='施術メモを保存';noteSave.disabled=true;
 if(booking.status==='confirmed'&&booking.attendance_status==='completed'){buttons.prepend(noteSave);search.disabled=true;select.disabled=true;}
 if(booking.status!=='confirmed')notes.disabled=true;
 box.append(buttons);
 const feedback=document.createElement('p');feedback.className='muted';
 feedback.setAttribute('role','status');
 box.append(feedback);
 section.append(box);card.append(section);
 let customers=[],loaded=false,visitId=null,loadVersion=0;
 linkBtn.disabled=true;completeBtn.disabled=true;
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
  if(matched.some(x=>String(x.id)===current))select.value=current;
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
  if(!section.open)return;
  const request=++loadVersion;loaded=false;linkBtn.disabled=true;completeBtn.disabled=true;noteSave.disabled=true;
  try{
   const rows=await api('salon_customers?select=id,customer_number,name,name_kana,phone&order=customer_number.asc&limit=1000');
   if(request!==loadVersion)return;
   customers=rows||[];fill();loaded=true;linkBtn.disabled=false;completeBtn.disabled=false;
   if(booking.attendance_status==='completed'){
    const visits=await api('salon_customer_visits?select=id,treatment_notes,next_visit_note&booking_id=eq.'+Number(booking.id));
    if(request!==loadVersion)return;
    if(visits?.length!==1)throw Error('この予約の来店履歴を特定できませんでした。');
    visitId=visits[0].id;notes.value=visits[0].next_visit_note||visits[0].treatment_notes||'';noteSave.disabled=false;
   }
  }catch(e){feedback.textContent='顧客台帳の読み込みに失敗：'+e.message;}
 });
 search.addEventListener('input',fill);
 linkBtn.addEventListener('click',()=>runAction(linkBtn,async()=>{
  if(!loaded)throw new Error('顧客台帳の読み込みを確認してください。');
  if(!select.value)throw new Error('既存のお客様を選択してください。新規のお客様は来店完了時に自動登録されます。');
  const customer=customers.find(x=>String(x.id)===select.value);
  if(!customer)throw new Error('お客様を選び直してください。');
  if(!confirm(booking.booking_number+' を No.'+customer.customer_number+' '+customer.name+' に紐付けますか？'))return;
  const changed=await api('salon_bookings?id=eq.'+booking.id,{
   method:'PATCH',body:{customer_id:Number(select.value)},prefer:'return=representation'
  });
  if(!changed?.length)throw new Error('紐付けを保存できませんでした。');
  await refresh();showMessage('既存のお客様と予約を紐付けました。','success');
 }));
 completeBtn.addEventListener('click',()=>runAction(completeBtn,async()=>{
  if(!loaded)throw new Error('顧客台帳の読み込みを確認してください。');
  const existing=customers.find(c=>String(c.id)===select.value);
  const noChoice=!select.value;
  if(booking.customer_id&&noChoice)throw new Error('紐付け済みの顧客を選択してください。');
  if(noChoice&&booking.visit_type==='repeat')
   throw new Error('再来のお客様は先に既存顧客を選択してください。');
  const msg=existing
   ? (existing.customer_number?'No.'+existing.customer_number:'採番待ち')+' '+existing.name+' の来店履歴を1件追加しますか？'
   : '初回来店として顧客を登録しますか？番号は施術日時順に後から発行されます。';
  if(!confirm(msg+'\n※実際にご来店された場合のみ実行してください。'))return;
  const result=await api('rpc/salon_admin_complete_visit_v2',{
   method:'POST',body:{p_booking_id:booking.id,p_customer_id:existing?.id||null,
     p_notes:notes.value.trim(),p_next_visit_note:notes.value.trim()}
  });
  await refresh();
  showMessage('来店完了を保存しました。'+(result.customer_number
   ? '顧客 No.'+result.customer_number+' に記録しました。'
   : '新規顧客は採番待ちです。施術日時順に番号が付与されます。'),'success');
 }));
 noShowBtn.addEventListener('click',()=>runAction(noShowBtn,async()=>{
  if(!confirm(booking.booking_number+' を未来店（来店回数には含めない）として記録しますか？'))return;
  await api('rpc/salon_admin_mark_no_show',{method:'POST',body:{p_booking_id:booking.id}});
  await refresh();showMessage('未来店を記録しました。','success');
 }));
 noteSave.addEventListener('click',()=>runAction(noteSave,async()=>{
  if(visitId===null)throw Error('来店履歴が読み込まれていません。');
  const value=notes.value.trim();
  const changed=await api('salon_customer_visits?id=eq.'+Number(visitId)+'&booking_id=eq.'+Number(booking.id)+'&customer_id=eq.'+Number(booking.customer_id),{method:'PATCH',prefer:'return=representation',body:{treatment_notes:value,next_visit_note:value,next_visit_note_updated_at:new Date().toISOString()}});
  if(changed?.length!==1)throw Error('施術メモを保存できませんでした。');
  feedback.textContent='施術メモを保存しました。';showMessage('施術メモを保存しました。','success');
 }));
 resetBtn.addEventListener('click',()=>runAction(resetBtn,async()=>{
  if(!confirm('来店完了・未来店の記録を取り消しますか？\n来店完了の場合、その予約に紐付く施術メモも削除されます。'))return;
  await api('rpc/salon_admin_reset_attendance',{method:'POST',body:{p_booking_id:booking.id}});
  await refresh();showMessage('来店状況を未記録に戻しました。','success');
 }));
}
