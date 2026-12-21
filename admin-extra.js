'use strict';
// salon admin additions (menus, payments, customer contact). No automatic messages are sent.
const extraEl = id => document.getElementById(id);
let extraMenus = [];
let extraInitialized = false;

function extraElement(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined && text !== null) el.textContent = String(text);
  if (className) el.className = className;
  return el;
}
function extraInput(parent, label, type, value, options = {}) {
  const wrapper = extraElement('div');
  const lbl = extraElement('label', label);
  const input = document.createElement('input');
  input.type = type;
  input.value = value ?? '';
  if (options.min !== undefined) input.min = options.min;
  if (options.max !== undefined) input.max = options.max;
  if (options.step !== undefined) input.step = options.step;
  if (options.maxLength !== undefined) input.maxLength = options.maxLength;
  wrapper.append(lbl, input);
  parent.append(wrapper);
  return input;
}
function extraMoney(v) { return Number(v || 0).toLocaleString('ja-JP') + '円'; }
function extraDateJst(v) {
  if (!v) return '未記録';
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(new Date(v));
}
function extraToday() {
  const now = new Date(Date.now() + 9 * 3600000);
  return now.toISOString().slice(0, 10);
}
function loadExtraAdmin() {
  if (!extraInitialized) {
    extraInitialized = true;
    if (!extraEl('extra-menu-repeat-price')) {
      const field = extraElement('div');
      const label = extraElement('label', 'リピーター料金（平日・税込・円）');
      label.htmlFor = 'extra-menu-repeat-price';
      const input = document.createElement('input');
      input.id = 'extra-menu-repeat-price'; input.type = 'number'; input.min = '0'; input.max = '1000000'; input.step = '1'; input.inputMode = 'numeric'; input.placeholder = '空欄なら新規と同額';
      field.append(label,input);
      extraEl('extra-menu-price').parentElement.parentElement.after(field);
      const originalLabel = extraEl('extra-menu-price').parentElement.querySelector('label');
      if(originalLabel) originalLabel.textContent = '新規料金（平日・税込・円）';
    }
    extraEl('extra-menu-select').addEventListener('change', extraRenderMenu);
    extraEl('extra-menu-save').addEventListener('click', () =>
      runAction(extraEl('extra-menu-save'), extraSaveMenu));
    extraEl('extra-menu-refresh').addEventListener('click', () =>
      runAction(extraEl('extra-menu-refresh'), extraLoadMenus));
    extraEl('extra-payment-month').value = extraToday().slice(0, 7);
    extraEl('extra-payment-month').addEventListener('change', extraLoadSales);
    extraEl('extra-payment-refresh').addEventListener('click', () =>
      runAction(extraEl('extra-payment-refresh'), extraLoadSales));
  }
  extraLoadMenus().catch(error => { extraEl('extra-menu-status').textContent = '読み込み失敗：' + error.message; });
  extraLoadSales().catch(error => { extraEl('extra-sales-status').textContent = '読み込み失敗：' + error.message; });
}
function extraRenderMenu() {
  const id = extraEl('extra-menu-select').value;
  const item = extraMenus.find(x => String(x.id) === id);
  extraEl('extra-menu-name').value = item?.name || '';
  extraEl('extra-menu-price').value = item?.price_yen ?? '';
  extraEl('extra-menu-repeat-price').value = item?.repeat_price_yen ?? '';
  extraEl('extra-menu-minutes').value = item?.duration_minutes ?? 150;
  extraEl('extra-menu-order').value = item?.display_order ?? extraMenus.length + 1;
  extraEl('extra-menu-active').checked = item?.is_active || false;
  extraEl('extra-menu-save').textContent = item ? '変更を保存' : '新しいメニューを追加';
}
async function extraLoadMenus() {
  const rows = await api('salon_menus?select=id,name,price_yen,repeat_price_yen,duration_minutes,is_active,display_order&order=display_order.asc,id.asc');
  extraMenus = rows || [];
  const picker = extraEl('extra-menu-select');
  const previous = picker.value;
  picker.replaceChildren(new Option('＋ 新しいメニューを追加', ''));
  for (const item of extraMenus) {
    picker.append(new Option(item.name + (item.is_active ? '（公開中）' : '（非公開）'), String(item.id)));
  }
  picker.value = extraMenus.some(x => String(x.id) === previous)
    ? previous : (extraMenus.length ? String(extraMenus[0].id) : '');
  extraRenderMenu();
  extraEl('extra-menu-status').textContent = '登録メニュー：' + extraMenus.length
    + '件。新規追加時は非公開が初期設定です。';
}
async function extraSaveMenu() {
  const id = extraEl('extra-menu-select').value;
  const name = extraEl('extra-menu-name').value.trim();
  const price = Number(extraEl('extra-menu-price').value);
  const minutes = Number(extraEl('extra-menu-minutes').value);
  const order = Number(extraEl('extra-menu-order').value);
  const priceText = extraEl('extra-menu-price').value;
  const repeatText = extraEl('extra-menu-repeat-price').value.trim();
  const repeatPrice = repeatText === '' ? null : Number(repeatText);
  if (!name || name.length > 80) throw new Error('メニュー名は1〜80文字で入力してください。');
  if (priceText === '' || !Number.isInteger(price) || price < 0 || price > 1000000)
    throw new Error('新規料金は0〜100万円の整数で指定してください。');
  if (repeatPrice !== null && (!Number.isInteger(repeatPrice) || repeatPrice < 0 || repeatPrice > 1000000))
    throw new Error('リピーター料金は空欄または0〜100万円の整数で指定してください。');
  if (!Number.isInteger(minutes) || minutes < 30 || minutes > 480 || minutes % 30 !== 0)
    throw new Error('施術時間は30分単位、30〜480分で指定してください。');
  if (!Number.isInteger(order) || order < 0 || order > 9999)
    throw new Error('表示順を正しく指定してください。');
  const active = extraEl('extra-menu-active').checked;
  if (active && !confirm('このメニューをお客様向けページに公開しますか？')) return;
  const body = { name, price_yen: price, repeat_price_yen: repeatPrice, duration_minutes: minutes,
    display_order: order, is_active: active, updated_at: new Date().toISOString() };
  if (id) {
    const changed = await api('salon_menus?id=eq.' + encodeURIComponent(id), {
      method: 'PATCH', prefer: 'return=representation', body
    });
    if (!changed?.length) throw new Error('メニューを更新できませんでした。');
  } else {
    await api('salon_menus', { method: 'POST', prefer: 'return=representation', body });
  }
  await extraLoadMenus();
  const saved = extraMenus.find(x => x.name === name);
  if (saved) { extraEl('extra-menu-select').value = String(saved.id); extraRenderMenu(); }
  showMessage('メニューを保存しました。公開中のメニューはお客様ページへ反映されます。', 'success');
}
async function extraLoadSales() {
  const month = extraEl('extra-payment-month').value || extraToday().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('対象月を確認してください。');
  extraEl('extra-sales-status').textContent = '売上を集計中...';
  const totals = await api('rpc/salon_admin_monthly_sales', {
    method: 'POST', body: { p_month: month + '-01' }
  });
  const v = totals?.[0] || {};
  extraEl('extra-sales-status').textContent = month.replace('-', '年') + '月の入金済み売上：'
    + extraMoney(v.total_yen) + '（' + Number(v.payment_count || 0) + '件）'
    + '\n現金：' + extraMoney(v.cash_yen)
    + ' ／ PayPay：' + extraMoney(v.paypay_yen)
    + ' ／ その他：' + extraMoney(v.other_yen);
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const next = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 7);
  const start = encodeURIComponent(month + '-01T00:00:00+09:00');
  const end = encodeURIComponent(next + '-01T00:00:00+09:00');
  const payments = await api('salon_payments?select=booking_id,amount_yen,payment_method,paid_at'
    + '&paid_at=gte.' + start + '&paid_at=lt.' + end + '&order=paid_at.desc&limit=100');
  const listing = extraEl('extra-payment-list');
  listing.replaceChildren();
  if (!payments.length) {
    listing.textContent = 'この月の入金記録はありません。';
    return;
  }
  const ids = [...new Set(payments.map(p => Number(p.booking_id)).filter(Number.isInteger))];
  const bookings = ids.length ? await api('salon_bookings?select=id,booking_number&id=in.(' + ids.join(',') + ')') : [];
  const numbers = new Map(bookings.map(x => [Number(x.id), x.booking_number]));
  for (const p of payments) {
    const item = extraElement('div', '', 'item');
    const text = extraElement('div', '', 'info');
    text.append(extraElement('strong', (numbers.get(Number(p.booking_id)) || '予約 #' + p.booking_id)
      + '　' + extraMoney(p.amount_yen)));
    text.append(extraElement('small', extraDateJst(p.paid_at)
      + ' ／ ' + ({ cash: '現金', paypay: 'PayPay', other: 'その他' }[p.payment_method] || 'その他')));
    item.append(text); listing.append(item);
  }
  if (Number(v.payment_count) > payments.length)
    listing.append(extraElement('p', '最新100件を表示しています。合計は全件の集計値です。', 'muted'));
}
function extraContactText(booking) {
  const intro = (booking.customer_name || 'お客様') + ' 様\n'
    + 'eyelash salonです。\n\n';
  const detail = '受付番号：' + (booking.booking_number || '未発行')
    + '\n日時：' + bookingDate(booking.start_at)
    + '\nメニュー：' + (booking.menu_name || '') + '\n\n';
  const messages = {
    pending: 'ご予約のお申し込みをいただき、ありがとうございます。内容を確認後、改めてご案内いたします。\n\n',
    confirmed: 'ご予約を承りました。下記の日時でご案内いたします。\n\n',
    declined: 'お申し込みありがとうございます。申し訳ありませんが、今回のご希望日時ではご案内が難しい状況です。\n\n',
    cancelled: 'ご予約のキャンセルについて、ご案内いたします。\n\n'
  };
  return intro + (messages[booking.status] || '') + detail
    + 'ご不明な点はこのメッセージにご返信ください。';
}
function addBookingTools(card, b, paymentOptions={}) {
  // コピーは送信ではない。連絡済み記録は店側が実際に送信した後だけ登録。
  const contacts = document.createElement('details');
  contacts.style.marginTop = '12px';
  const contactTitle = extraElement('summary', 'お客様への連絡・連絡履歴');
  contactTitle.style.cursor = 'pointer';
  contactTitle.style.fontWeight = '600';
  contacts.append(contactTitle);
  const contactArea = document.createElement('textarea');
  contactArea.value = extraContactText(b);
  contactArea.rows = 7;
  contactArea.style.marginTop = '10px';
  contactArea.setAttribute('aria-label', '送信前に編集できる連絡文');
  contacts.append(contactArea);
  contacts.append(extraElement('p', '文章のコピーやメールアプリの起動だけでは送信されません。DM・メールはご自身で送ってください。', 'muted'));
  const contactButtons = extraElement('div', '', 'row');
  const copy = extraElement('button', '連絡文をコピー', 'secondary');
  copy.type = 'button';
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(contactArea.value);
      showMessage('連絡文をコピーしました。送信操作はまだ行っていません。', 'success');
    } catch (error) {
      contactArea.focus(); contactArea.select();
      showMessage('自動コピーに失敗しました。文章を選択したので、iPhoneの「コピー」を使ってください。', 'error');
    }
  });
  contactButtons.append(copy);
  if (b.contact_method === 'instagram' && b.instagram_id) {
    const id = String(b.instagram_id).replace(/^@/, '');
    if (/^[A-Za-z0-9._]{1,30}$/.test(id)) {
      const link = extraElement('a', 'Instagramを開く');
      link.href = 'https://www.instagram.com/' + encodeURIComponent(id) + '/';
      link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.style.alignSelf = 'center';
      contactButtons.append(link);
    }
  }
  if (b.email) {
    const link = extraElement('a', 'メールアプリを開く');
    link.href = 'mailto:' + b.email + '?subject=' + encodeURIComponent('eyelash salon ご予約のご案内')
      + '&body=' + encodeURIComponent(contactArea.value);
    link.addEventListener('click', () => {
      link.href = 'mailto:' + b.email + '?subject=' + encodeURIComponent('eyelash salon ご予約のご案内')
        + '&body=' + encodeURIComponent(contactArea.value);
    });
    link.style.alignSelf = 'center';
    contactButtons.append(link);
  }
  contacts.append(contactButtons);
  const logNote = extraInput(contacts, '送信後の管理メモ（任意）', 'text', '', { maxLength: 300 });
  logNote.placeholder = '例：返信待ち';
  const logButton = extraElement('button', '連絡済みとして記録', 'secondary');
  logButton.type = 'button';
  logButton.style.marginTop = '10px';
  const logs = extraElement('div', '連絡履歴を読み込みます。', 'muted');
  logs.style.marginTop = '12px';
  async function loadContactLogs() {
    const rows = await api('salon_contact_logs?select=channel,note,contacted_at'
      + '&booking_id=eq.' + b.id + '&order=contacted_at.desc&limit=10');
    logs.replaceChildren();
    if (!rows?.length) { logs.textContent = '連絡済みの記録はまだありません。'; return; }
    for (const entry of rows) {
      logs.append(extraElement('div', extraDateJst(entry.contacted_at)
        + ' ／ ' + ({ instagram: 'Instagram', email: 'メール', phone: '電話', other: 'その他' }[entry.channel] || entry.channel)
        + (entry.note ? ' ／ ' + entry.note : ''), 'muted'));
    }
  }
  logButton.addEventListener('click', () => runAction(logButton, async () => {
    if (!confirm('実際にお客様へ連絡が済んでいますか？\nまだ送信していなければキャンセルしてください。')) return;
    await api('salon_contact_logs', { method: 'POST', prefer: 'return=representation',
      body: { booking_id: b.id, channel: b.contact_method || 'other', note: logNote.value.trim() } });
    logNote.value = '';
    await loadContactLogs();
    showMessage('連絡済みの記録を保存しました。', 'success');
  }));
  contacts.append(logButton, logs);
  contacts.addEventListener('toggle', () => {
    if (contacts.open) loadContactLogs().catch(err => {
      logs.textContent = '履歴の取得に失敗：' + err.message;
    });
  });
  card.append(contacts);

  addBookingPaymentTools(card,b,paymentOptions);
}
function addBookingPaymentTools(card,b,options={}) {
  if (b.status !== 'confirmed') return;
  const payment = document.createElement('details');
  payment.style.marginTop = '12px';
  const paymentHeading = extraElement('summary', '会計・来店完了');
  paymentHeading.style.cursor = 'pointer';
  paymentHeading.style.fontWeight = '600';
  payment.append(paymentHeading);
  const amountInput = extraInput(payment, '入金額（円）', 'number', b.price_yen, { min: 0, max: 1000000, step: 1 });
  const methodLabel = extraElement('label', 'お支払い方法');
  const methodSelect = document.createElement('select');
  for (const [value, text] of [['cash', '現金'], ['paypay', 'PayPay'], ['other', 'その他']])
    methodSelect.append(new Option(text, value));
  payment.append(methodLabel, methodSelect);
  const paidDate = extraInput(payment, 'お支払い日（日本時間）', 'date', options.defaultPaidDate||extraToday());
  const currentPayment = extraElement('p', '未記録', 'muted');
  payment.append(currentPayment);
  const actionRow = extraElement('div', '', 'row');
  const paySave = extraElement('button', '入金して来店完了');
  const payDelete = extraElement('button', '入金記録を削除', 'danger');
  payDelete.style.display = 'none';
  const nextVisit = extraElement('button', '次回予約を登録', 'secondary');
  nextVisit.type='button';nextVisit.hidden=true;
  actionRow.append(paySave, payDelete); payment.append(actionRow,nextVisit);
  nextVisit.addEventListener('click',()=>openNextVisitDialog(b,options));
  let paymentReady=false;
  paySave.disabled=true;
  async function reloadPayment() {
    paymentReady=false;paySave.disabled=true;payDelete.disabled=true;
    const rows = await api('salon_payments?select=id,amount_yen,payment_method,paid_at&booking_id=eq.' + b.id);
    const record = rows?.[0];
    payDelete.style.display = record ? '' : 'none';paymentReady=true;paySave.disabled=false;payDelete.disabled=false;
    nextVisit.hidden=!(record&&b.attendance_status==='completed');
    paySave.textContent=record&&b.attendance_status==='completed'?'入金内容を修正':'入金して来店完了';
    if(b.attendance_status==='no_show'){paySave.disabled=true;currentPayment.textContent='未来店の記録を取り消してから会計してください。';}
    else if(new Date(b.start_at)>new Date()){paySave.disabled=true;currentPayment.textContent='施術開始後に会計できます。';}
    if(typeof options.onPayment==='function')options.onPayment(record||null);
    if (!record) {
      if(!paySave.disabled)currentPayment.textContent = '入金すると来店完了・顧客の施術履歴も同時に記録します。';
      return;
    }
    amountInput.value = record.amount_yen;
    methodSelect.value = record.payment_method;
    paidDate.value = new Date(new Date(record.paid_at).getTime() + 9 * 3600000).toISOString().slice(0, 10);
    currentPayment.textContent = '保存済み：' + extraMoney(record.amount_yen)
      + ' ／ ' + extraDateJst(record.paid_at);
  }
  payment.addEventListener('toggle', () => {
    if (payment.open) reloadPayment().catch(err => {
      currentPayment.textContent = '入金情報を取得できません：' + err.message;
    });
  });
  paySave.addEventListener('click', () => runAction(paySave, async () => {
    if(!paymentReady)throw new Error('入金情報を読み込んでから操作してください。');
    const amount = Number(amountInput.value);
    if (amountInput.value === '' || !Number.isInteger(amount) || amount < 0 || amount > 1000000)
      throw new Error('入金額を0〜100万円の整数で指定してください。');
    if (!paidDate.value) throw new Error('お支払い日を入力してください。');
    const completeBefore=b.attendance_status==='completed';
    try {
      const edits=typeof options.checkoutEdits==='function'?options.checkoutEdits():null;
      if(!confirm((b.customer_name||b.booking_number)+' 様の入金 '+extraMoney(amount)
        +' を保存しますか？\n'+(completeBefore?'来店履歴は重複登録されません。':'入金と同時に来店完了を記録します。')))return;
      const paidAt = paidDate.value === extraToday()
        ? new Date().toISOString() : paidDate.value + 'T12:00:00+09:00';
      const result=await api('rpc/salon_admin_checkout',{method:'POST',body:{
        p_booking_id:Number(b.id),p_amount:amount,p_method:methodSelect.value,p_paid_at:paidAt,p_customer_edits:edits
      }});
      b.attendance_status='completed';b.customer_id=result.customer_id;b.customer_name=result.customer_name;
      paySave.textContent='入金内容を修正';nextVisit.hidden=false;
      payDelete.style.display='';payDelete.disabled=false;
      currentPayment.textContent='会計・来店完了：'+extraMoney(amount);
      if(typeof options.onPayment==='function')options.onPayment({amount_yen:amount,payment_method:methodSelect.value,paid_at:paidAt});
      showMessage('会計・来店完了を保存しました。売上と顧客台帳に反映されます。','success');
      // After successful checkout, keep the next-visit form independent of the card being re-rendered.
      if(!completeBefore||result.new_payment)openNextVisitDialog(b,options,true);
      try{
        if(extraEl('extra-payment-month'))await extraLoadSales();
        if(typeof options.onSaved==='function')await options.onSaved();
      }catch(e){showMessage('会計・来店完了は保存済みです。一覧の更新に失敗しました：'+e.message,'error');}
    }catch(e){currentPayment.textContent='会計できません：'+e.message;throw e;}
  }));
  payDelete.addEventListener('click', () => runAction(payDelete, async () => {
    if (!confirm(b.booking_number + ' の入金記録を削除しますか？\n売上から除外します。来店履歴・施術メモは残ります。')) return;
    await api('salon_payments?booking_id=eq.' + b.id, { method: 'DELETE' });
    amountInput.value = b.price_yen;
    paidDate.value = options.defaultPaidDate||extraToday();
    await reloadPayment();
    if(extraEl('extra-payment-month'))await extraLoadSales().catch(e=>showMessage('入金記録は保存済みですが売上表示の更新に失敗しました：'+e.message,'error'));
    showMessage('入金記録を削除しました。来店履歴はそのままです。', 'success');
    if(typeof options.onSaved==='function')await options.onSaved();
  }));
  card.append(payment);
}

function openNextVisitDialog(b,options={},justPaid=false){
  const existing=document.getElementById('next-visit-dialog');
  if(existing)return;
  const dialog=document.createElement('dialog');dialog.id='next-visit-dialog';dialog.className='next-visit-dialog';
  const title=extraElement('h2','次回予約');title.id='next-visit-title';dialog.setAttribute('aria-labelledby',title.id);
  const name=extraElement('p',(b.customer_name||'お客様')+' 様','next-visit-name');
  const note=extraElement('p',justPaid?'会計・来店完了を記録しました。同じお客様の次回予約を登録できます。':'同じ顧客台帳に次回予約を登録します。','muted');
  dialog.append(title,name,note);
  const timeRow=extraElement('div','','row');
  const day=extraInput(timeRow,'次回の施術日','date','');day.min=extraToday();
  const time=extraInput(timeRow,'開始時間','time','',{step:1800});
  dialog.append(timeRow);
  const menuLabel=extraElement('label','施術メニュー');
  const menu=document.createElement('select');menu.disabled=true;menu.append(new Option('読み込み中…',''));dialog.append(menuLabel,menu);
  const price=extraInput(dialog,'金額（円）','number','',{min:0,max:1000000,step:1});price.inputMode='numeric';price.disabled=true;
  const priceHint=extraElement('p','','muted');dialog.append(priceHint);
  dialog.append(extraElement('p','保存済みのメールアドレスがあり、自動メール設定がONの場合は、通常のリピーター予約と同様に確定・前日メールが送信されます。','muted'));
  const message=extraElement('p','','status hidden');message.setAttribute('role','status');dialog.append(message);
  const actions=extraElement('div','','row');
  const close=extraElement('button',justPaid?'次回予約なし・閉じる':'閉じる','secondary');close.type='button';
  const save=extraElement('button','次回予約を確定');save.type='button';save.disabled=true;
  actions.append(close,save);dialog.append(actions);
  let available=[],overridden=false,saving=false,saved=false;
  function updatePrice(){
    const m=available.find(x=>x.name===menu.value);
    const weekend=day.value&&[0,6].includes(new Date(day.value+'T12:00:00+09:00').getUTCDay());
    if(!overridden)price.value=m?String(Number(m.repeat_price_yen??m.price_yen)+(weekend?500:0)):'';
    priceHint.textContent=overridden?'入力した金額が最終料金です。':m?'リピーター料金を自動入力'+(weekend?'（土日＋500円含む）':'')+'。変更できます。':'';
  }
  day.addEventListener('change',updatePrice);
  menu.addEventListener('change',()=>{overridden=false;updatePrice();});
  price.addEventListener('input',()=>{overridden=true;updatePrice();});
  function setMessage(text,error=false){message.className='status '+(error?'error':'success');message.textContent=text;}
  close.addEventListener('click',()=>{if(!saving)dialog.close();});
  dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
  dialog.addEventListener('close',()=>dialog.remove());
  save.addEventListener('click',async()=>{
    if(saving||saved)return;
    const amount=Number(price.value);
    if(!day.value||!time.value||!/^([01][0-9]|2[0-3]):(00|30)$/.test(time.value)||!available.some(m=>m.name===menu.value)){
      setMessage('日時（30分単位）とメニューを入力してください。',true);return;
    }
    if(price.value===''||!Number.isInteger(amount)||amount<0||amount>1000000){
      setMessage('金額を0〜100万円の整数で入力してください。',true);return;
    }
    saving=true;save.disabled=true;close.disabled=true;
    try{
      const result=await api('rpc/salon_admin_book_next_visit',{method:'POST',body:{
        p_booking_id:Number(b.id),p_day:day.value,p_time:time.value,p_menu_name:menu.value,p_price:amount
      }});
      saved=true;save.hidden=true;close.textContent='閉じる';
      for(const field of [day,time,menu,price])field.disabled=true;
      setMessage(result.booking_number+'：'+day.value+' '+time.value+' の予約を確定しました。');
      showMessage('次回予約 '+result.booking_number+' を登録しました。','success');
      try{if(typeof options.onNextSaved==='function')await options.onNextSaved();}
      catch(e){setMessage('予約は確定済みです。画面更新に失敗しました。一覧を更新してください。');}
    }catch(e){setMessage('予約できません：'+e.message,true);}
    finally{saving=false;close.disabled=false;if(!saved)save.disabled=false;}
  });
  document.body.append(dialog);dialog.showModal();
  (async()=>{
    try{
      available=await api('salon_menus?select=name,price_yen,repeat_price_yen,duration_minutes&is_active=eq.true&order=display_order.asc')||[];
      if(!dialog.isConnected)return;
      menu.replaceChildren(new Option('メニューを選択',''));
      for(const m of available)menu.append(new Option(m.name+'（'+m.duration_minutes+'分）',m.name));
      if(available.some(m=>m.name===b.menu_name))menu.value=b.menu_name;
      menu.disabled=false;price.disabled=false;save.disabled=false;updatePrice();
      if(!available.length){save.disabled=true;setMessage('登録できる公開メニューがありません。',true);}
    }catch(e){setMessage('メニューを取得できません。閉じて再度開いてください：'+e.message,true);}
  })();
}

async function bookingPaymentMap(ids){
 if(!ids.length)return new Map();
 const rows=await api('salon_payments?select=booking_id,amount_yen,payment_method,paid_at&booking_id=in.('+ids.map(Number).join(',')+')');
 return new Map((rows||[]).map(p=>[String(p.booking_id),p]));
}
function bookingStateLine(card,b,record,known=true){
 const root=extraElement('div','','booking-state-line');
 const attend=extraElement('span','','booking-state-chip');
 const payment=extraElement('span','','booking-state-chip');
 root.append(attend,payment);card.append(root);
 const update=(p,ready=true)=>{
  attend.textContent=({completed:'来店完了',no_show:'未来店',unmarked:'来店未処理'})[b.attendance_status]||'来店未記録';
  attend.dataset.state=b.attendance_status==='completed'?'done':b.attendance_status==='no_show'?'neutral':'todo';
  if(b.status!=='confirmed'){attend.textContent=({pending:'仮受付',cancelled:'取消',declined:'お断り'})[b.status]||b.status;attend.dataset.state='neutral';}
  payment.textContent=!ready?'入金状況未確認':p?'入金済 '+extraMoney(p.amount_yen):'入金未登録';
  payment.dataset.state=!ready?'neutral':p?'done':'todo';
  payment.hidden=b.status!=='confirmed'&&!p;
 };
 update(record,known);return update;
}

