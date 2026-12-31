/* 1.6: local-only purchase records, review, settings and occurrence controls. */
function shelfPurchases(productId=''){
 const tx=uniqueRecords('Transaction').filter(t=>t.Type==='Expense'&&t.productId&&(!productId||t.productId===productId));
 const legacy=items('Product').filter(p=>(!productId||p.id===productId)&&!p.purchaseMigrated&&safeAmount(p.Price)>0&&!tx.some(t=>t.legacyProductId===p.id)).map(p=>({id:'legacy-'+p.id,productId:p.id,name:p.name,date:p.date||trackingStart(),Amount:safeAmount(p.Price),legacy:true}));
 return [...tx,...legacy].sort((a,b)=>b.date.localeCompare(a.date));
}
function productBuyAgain(id){gTransactionForm('','Expense',id)}
function productPurchaseHistory(id='',thisMonth=false){
 const rows=shelfPurchases(id).filter(t=>t.date<=now()&&(!thisMonth||t.date.slice(0,7)===day.slice(0,7)));
 sheet(thisMonth?'This month’s purchases':id?(byId(id)?.name||'Product')+' · purchases':'All product purchases',
 '<div class="r16-total"><small>'+rows.length+' purchases</small><h2>'+moneyFmt(sum(rows,t=>t.Amount))+'</h2></div><div class="list-card">'+(rows.map(t=>listRow(esc(t.name),esc(t.date+(t.legacy?' · Earlier shelf entry':' · '+(t.quantity||1)+' purchased')),t.legacy?`migrateProductPurchase('${t.productId}')`:`gTransactionForm('${t.id}')`,'',moneyFmt(t.Amount))).join('')||'<div class="empty">No purchases recorded for this period.</div>')+'</div><p class="subtle-note">Every new purchase is one expense in Money. Earlier shelf prices stay visible until you review and move them; they are not silently added to your bank balance.</p>'+(id?btn('Buy again',`productBuyAgain('${id}')`,'btn-primary'):''),null,'Save','products()');
}
function migrateProductPurchase(id){
 const p=byId(id);if(!p||p.purchaseMigrated)return products();
 const candidates=items('Transaction').filter(t=>t.Type==='Expense'&&!t.productId&&t.date===p.date&&gMinor(t.Amount)===gMinor(p.Price));
 sheet('Review earlier purchase','<h2>'+esc(p.name)+'</h2><p>'+esc(p.date||'Date not recorded')+' · '+moneyFmt(p.Price)+'</p>'+field('date','Purchase date',p.date||day,'date','required')+
 '<label>Was this already entered in Money?<select name="existing"><option value="">No · create one expense</option>'+candidates.map(t=>'<option value="'+t.id+'">'+esc(t.name+' · '+moneyFmt(t.Amount))+'</option>').join('')+'</select></label><p class="subtle-note">Select an existing expense to link it without counting it twice. Your original shelf details are kept.</p>',x=>{
  const existing=byId(x.existing);if(existing){if(existing.Type!=='Expense'||existing.productId)return toast('Choose an unlinked expense');Object.assign(existing,{productId:id,productName:p.name,legacyProductId:id})}
  else gPut('Transaction',{name:p.name,Type:'Expense',Amount:safeAmount(p.Price),date:x.date,Category:'Personal care',productId:id,productName:p.name,quantity:1,legacyProductId:id,notes:'Earlier purchase reviewed from product shelf'});
  p.purchaseMigrated=true;save('Earlier purchase linked');productPurchaseHistory(id);
 },'Confirm purchase',`productPurchaseHistory('${id}')`);
}
function gTransactionForm(id='',type='Expense',productId=''){
 const t=byId(id)||{},pid=t.productId||productId,p=byId(pid),opts=items('Product');
 sheet(id?'Edit transaction':pid?'Buy again':'New transaction',field('name','What was it for?',t.name||p?.name||'','text','required maxlength=150')+
 field('Type','Type',t.Type||type,['Expense','Income'])+field('Amount','Total amount ('+curSym()+')',t.Amount,'number','required min=0.01 step=0.01')+
 field('date','Date',t.date||day,'date','required')+field('Category','Category',t.Category||(pid?'Personal care':'Other'),[...new Set(['Food','Transport','Shopping','Personal care','Learning','Bills','Work','Gift','Other',t.Category].filter(Boolean))])+
 '<div id="txProduct">'+choose('productId','Link a shelf product (optional)',opts.concat(pid&&!p?[{id:pid,name:t.productName||'Removed product'}]:[]),pid)+field('quantity','Number purchased',t.quantity||1,'number','min=1 max=10000 step=1')+'<p class="subtle-note">The amount above is the total paid, not the unit price. One product can have many dated purchases.</p></div>'+field('notes','Notes (optional)',t.notes,'area')+
 (id?btn('Delete transaction',`gDelete('${id}')`,'btn-soft danger'):''),x=>{
  if(gMinor(x.Amount)<=0||!x.name.trim()||!validDateKey(x.date))return toast('Enter a description, valid date and amount above zero');
  if(x.Type==='Expense'&&x.productId&&(!Number.isInteger(+x.quantity)||+x.quantity<1||+x.quantity>10000))return toast('Enter a whole quantity from 1 to 10000');
  gPut('Transaction',{...x,name:x.name.trim(),Amount:gMinor(x.Amount)/100,productId:x.Type==='Expense'?x.productId:'',productName:x.Type==='Expense'?(byId(x.productId)?.name||t.productName||''):'',quantity:+x.quantity||1},id);if(productId){save('Purchase saved');productPurchaseHistory(productId)}else finish('Transaction saved');
 },'Save transaction',pid?`productPurchaseHistory('${pid}')`:'closeSheet()');
 const f=main.querySelector('form');f.Type.onchange=()=>{$('#txProduct').hidden=f.Type.value!=='Expense'};f.Type.onchange();
}

/* An occurrence exception belongs to a habit chain, not a duplicated schedule. */
let occurrenceUndo=null;
function habitOccurrenceMenu(id,d=day){
 const t=S.tasks.find(t=>t.id===id);if(!t)return;
 const c=done(t,d);
 sheet('Habit options','<h2>'+esc(t.name)+'</h2><p>'+esc(fmtLong(d))+' · '+esc(t.at||t.time||'Anytime')+'</p><div class="r16-actions">'+
 (!c&&isDue(t,d)?btn('Move this occurrence',`moveHabitOccurrenceForm('${id}','${d}')`,'btn-primary')+btn('Remove from this day',`removeHabitOccurrence('${id}','${d}')`,'btn-soft danger'):'<p class="subtle-note">This completion stays in your history. Uncheck it first if it was entered by mistake.</p>')+
 btn('Change repeating schedule',`habitForm('${latestHabit(t).id}')`,'btn-soft')+btn('Habit details & history',`habitLibraryDetail('${id}')`,'btn-soft')+'</div><p class="subtle-note">Moving or removing one occurrence does not change other days. Removed occurrences are excluded from completion targets and missed-day counts.</p>');
}
function occurrenceSnapshot(chain){occurrenceUndo={chain,value:structuredClone(S.habitOccurrences?.[chain]||{})}}
function occurrenceResult(message){save(message);sheet('Schedule updated','<h2>'+esc(message)+'</h2><div class="r16-actions">'+btn('Done','closeSheet()','btn-primary')+btn('Undo this change','undoHabitOccurrence()','btn-soft')+'</div>')}
function removeHabitOccurrence(id,d=day){
 const t=S.tasks.find(t=>t.id===id);if(!t||done(t,d)||!isDue(t,d))return toast('Only an uncompleted scheduled occurrence can be removed');
 const chain=habitChain(t);occurrenceSnapshot(chain);S.habitOccurrences||={};S.habitOccurrences[chain]||={};S.habitOccurrences[chain][d]={removed:true};occurrenceResult('Removed from '+fmt(d));
}
function moveHabitOccurrenceForm(id,from=day){
 const t=S.tasks.find(t=>t.id===id);if(!t)return;
 sheet('Move one occurrence','<h2>'+esc(t.name)+'</h2><p>Move from '+esc(fmtLong(from))+'. Other repeat days stay unchanged.</p>'+field('to','Move to',add(now(),1),'date','required min="'+now()+'"'),x=>moveHabitOccurrence(id,from,x.to),'Move occurrence',`habitOccurrenceMenu('${id}','${from}')`);
}
function moveHabitOccurrence(id,from,to){
 const t=S.tasks.find(t=>t.id===id);if(!t||done(t,from)||!isDue(t,from))return toast('Choose an uncompleted scheduled occurrence');
 if(!validDateKey(to)||to<now()||to===from)return toast('Choose a different date, today or later');
 const chain=habitChain(t),existing=progressTasks(to).some(v=>habitChain(v)===chain);
 occurrenceSnapshot(chain);S.habitOccurrences||={};S.habitOccurrences[chain]||={};S.habitOccurrences[chain][from]={removed:true};
 if(!existing)S.habitOccurrences[chain][to]={taskId:id};
 occurrenceResult('Moved to '+fmt(to)+(existing?' · one occurrence on that day':''));
}
function undoHabitOccurrence(){if(!occurrenceUndo)return closeSheet();S.habitOccurrences[occurrenceUndo.chain]=occurrenceUndo.value;occurrenceUndo=null;save('Schedule change undone');closeSheet()}
function habitLibraryDetail(id){
 const source=S.tasks.find(t=>t.id===id);if(!source)return;
 const t=latestHabit(source),versions=habitVersions(t),status=habitStatus(t);
 let next='';for(let i=0;i<367;i++){const d=add(now(),i);if(progressTasks(d).some(v=>habitChain(v)===habitChain(t))){next=d;break}}
 sheet('Habit details','<span class="tag teal">'+esc(status)+'</span><h2>'+esc(t.name)+'</h2><p>'+esc(sectionLabel(category(t))+' · '+(t.at||t.time||'Anytime')+' · '+freqLabel(t))+'</p><div class="r16-total"><small>Next scheduled</small><b>'+esc(next?fmtLong(next):'No upcoming occurrence')+'</b></div><div class="r16-actions">'+
 (isSavedHabit(t)?btn('Resume habit',`resumeHabit('${t.id}')`,'btn-primary'):btn('Change repeating schedule',`habitForm('${t.id}')`,'btn-primary'))+
 (progressTasks(day).find(v=>habitChain(v)===habitChain(t))?btn('Manage '+esc(fmt(day)),`habitOccurrenceMenu('${progressTasks(day).find(v=>habitChain(v)===habitChain(t)).id}')`,'btn-soft'):'')+
 (!isSavedHabit(t)?btn('Pause habit',`pauseHabit('${t.id}')`,'btn-soft'):'')+btn('Replace practice',`replaceHabit('${t.id}')`,'btn-soft')+'</div><details class="more-fields"><summary>Schedule history · '+versions.length+' versions</summary><div class="hl-timeline">'+versions.slice().reverse().map(v=>'<div><b>'+esc(v.name)+'</b><small>'+esc(v.from+(v.end?' → '+add(v.end,-1):' → ongoing'))+'</small></div>').join('')+'</div></details>'+btn('Daily history',`showHeat('${category(t)}')`,'btn-soft')+'<p class="subtle-note">Pausing keeps your completed days, notes and practice records. Use Remove from this day for an accidental occurrence.</p>',null,'Save',`openHabitLibrary('${isSavedHabit(t)?'saved':'active'}')`);
}

/* Real review: scheduled opportunities and saved work; no inferred life score. */
function reviewFacts(ds){return ds.map(d=>({date:d,future:d>now(),...progressCounts(d),focus:d>now()?0:deepWorkMinutes(d)}))}
function reviewBars(ds,key,label){
 const facts=reviewFacts(ds),max=key==='p'?100:Math.max(1,...facts.map(f=>f[key]));
 return '<div class="r16-chart" role="group" aria-label="'+label+'">'+facts.map(f=>'<button type="button" aria-label="'+esc(fmtLong(f.date)+' · '+(f.future?'Planned':key==='p'?f.v+' of '+f.n+' complete':f.focus+' focus minutes'))+'" onclick="selectProgressDay(\''+f.date+'\')"><span class="r16-bar-value">'+(f.future?'·':key==='p'?(f.n?f.p+'%':'—'):roundMetric(f.focus))+'</span><span class="r16-bar-track"><i class="'+(key==='focus'?'purple':'')+'" style="height:'+(f.future?0:100*f[key]/max)+'%"></i></span><small>'+date(f.date).getDate()+'</small></button>').join('')+'</div>';
}
function reviewGrid(ds){
 const chains=[...new Set(ds.flatMap(d=>progressTasks(d).map(habitChain)))];
 if(!chains.length)return '<div class="empty">No scheduled habits in this period.</div>';
 return '<div class="r16-grid-scroll"><table class="r16-matrix"><thead><tr><th>Habit</th>'+ds.map(d=>'<th scope="col"><small>'+fmt(d)[0]+'</small>'+date(d).getDate()+'</th>').join('')+'<th>Done</th></tr></thead><tbody>'+chains.map(chain=>{
  const versions=S.tasks.filter(t=>habitChain(t)===chain),label=versions.at(-1).name;let n=0,v=0;
  const cells=ds.map(d=>{const t=progressTasks(d).find(t=>habitChain(t)===chain),future=d>now();if(t&&!future){n++;if(done(t,d))v++}const state=!t?'off':future?'planned':done(t,d)?'done':d===now()?'pending':'missed';return '<td><button type="button" class="r16-cell '+state+'" aria-label="'+esc(label+' · '+fmt(d)+' · '+state)+'" onclick="selectProgressDay(\''+d+'\')">'+reviewStatusMark(state)+'</button></td>'}).join('');
  return '<tr><th>'+esc(label)+'</th>'+cells+'<td>'+v+'/'+n+'</td></tr>';
 }).join('')+'</tbody></table></div><div class="review-legend">'+[['done','Complete'],['missed','Missed'],['pending','Pending'],['planned','Planned'],['off','Not scheduled']].map(([state,label])=>'<span><i class="r16-cell '+state+'">'+reviewStatusMark(state)+'</i>'+label+'</span>').join('')+'</div><p class="subtle-note">Swipe across the grid for more dates. Today stays pending until your day ends.</p>';
}
function progressTab(){
 const ds=progressPeriodDays(),r=report(ds),comp=progressComparison(ds,reportMode),curr=report(comp.current),prev=report(comp.previous),chartDays=reportMode==='Day'?datesBetween(add(day,-6),day):ds;
 const percent=r.habits?Math.round(r.done/r.habits*100):0,habitDelta=curr.habits&&prev.habits?Math.round(curr.done/curr.habits*100-prev.done/prev.habits*100):null;
 return topBrand()+pageHead('Progress',true)+segmented(['Day','Week','Month'],['Day','Week','Month'].indexOf(reportMode),i=>"reportMode='"+['Day','Week','Month'][i]+"';render()")+weekStrip()+
 '<section class="r16-review-hero"><small>'+esc(reportMode==='Day'?(day>now()?'Planned day':fmtLong(day)):reportMode+' totals · '+ds[0]+' – '+ds.at(-1))+'</small><h2>'+ (day>now()&&reportMode==='Day'?progressCounts(day).n+' habits planned':r.habits?percent+'% of scheduled habits complete':'No scheduled habits')+'</h2><div class="r16-hero-metrics"><div><b>'+r.done+'<small> / '+r.habits+'</small></b><span>'+ (reportMode==='Day'?'Scheduled habits':reportMode+' habit total')+'</span></div><div><b>'+r.focus+'<small> min</small></b><span>Saved focus</span></div></div><p>'+esc(reportMode==='Day'?'Only records saved for '+fmtLong(day)+'.':r.dates.length+' elapsed days · through '+(r.dates.at(-1)||'—')+'. Future plans excluded.')+'</p>'+btn('Export records',`download(report(${JSON.stringify(ds)}),'report')`,'btn-soft')+'</section>'+
 '<div class="desktop-grid"><div>'+gCard('<div class="sec-head"><h2>Habit consistency</h2><small>'+(reportMode==='Day'?'Last 7 days':'Daily completion')+'</small></div>'+reviewBars(chartDays,'p','Daily scheduled habit completion')+'<p class="subtle-note">Tap any bar for that day. Percentages use that day’s own scheduled count.</p>')+
 gCard('<div class="sec-head"><h2>Where focus went</h2><small>Saved minutes</small></div>'+reviewBars(chartDays,'focus','Daily saved focus minutes')+reviewFocusTopics(ds))+
 (reportMode!=='Day'?gCard('<h2>Compared fairly</h2><p>First '+comp.current.length+' matching elapsed days of the previous '+reportMode.toLowerCase()+'.</p><div class="stat-grid">'+statBox('Focus change',(curr.focus-prev.focus>=0?'+':'')+roundMetric(curr.focus-prev.focus)+' min')+statBox('Completion change',habitDelta===null?'—':(habitDelta>=0?'+':'')+habitDelta+' percentage points')+'</div>'+ (habitDelta===null?'<p class="subtle-note">Completion comparison needs scheduled habits in both periods.</p>':'') ):'')+
 '</div><div>'+gCard('<h2>Your habits, day by day</h2>'+reviewGrid(chartDays))+heatCard('All',true)+'</div></div>'+
 '<details class="more-fields"><summary>Saved practice & training details</summary><div class="stat-grid">'+statBox('Speaking',r.speaking+' min')+statBox('Reading entries',r.readingEntries)+statBox('Study logged',r.study+' min')+statBox('Workout days',r.workoutDays)+statBox('Completed sessions',r.workouts)+statBox('Completed routines',r.workoutRoutines)+'</div>'+personalRecordsCard(r.dates.at(-1)||now())+'</details>'+timelineCard(ds);
}
function reviewFocusTopics(ds){
 const records=uniqueRecords('FocusSession').filter(t=>ds.includes(t.date)&&t.date<=now()),groups=new Map();for(const t of records)groups.set(t.name||'Untitled focus',(groups.get(t.name||'Untitled focus')||0)+safeAmount(t.Minutes));
 const total=sum(records,t=>safeAmount(t.Minutes)),unlabelled=Math.max(0,report(ds).focus-total);if(unlabelled>.01)groups.set('Earlier focus without a saved topic',unlabelled);
 return [...groups].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([name,n])=>'<div class="r16-topic"><span>'+esc(name)+'</span><b>'+roundMetric(n)+' min</b></div>').join('')||'<p class="empty">Finished sessions and their topics will appear here.</p>';
}

/* Grouped settings and truthful permissions. */
const appTones=[['clear','Clear'],['soft','Soft'],['rise','Rise'],['pulse','Pulse'],['bell','Bell']];
function settingsGroup(label,rows){return '<section class="r16-settings-group"><h3>'+label+'</h3><div class="list-card">'+rows.map(([title,sub,action,icon])=>listRow(title,sub,action,'<span class="pill-badge teal">'+ico(icon||'gear')+'</span>')).join('')+'</div></section>'}
function permissionState(){try{return JSON.parse(Android.permissionStatus())}catch{return {notifications:'unknown',microphone:'Only requested when recording',nativeUpgrade:true}}}
function settings(){sheet('Settings',
 settingsGroup('Make it yours', [['Profile & photo',esc(S.name||'Your profile'),'preferences()','gear'],['Currency',curSym(),'currencyForm()','wallet'],['Home cards','Choose what you see first','pinForm()','growth']])+
 settingsGroup('Sound & privacy',[['Reminders & sound',S.androidReminders?'Reminders on':'Reminders off','reminderSettings()','clock'],['Privacy & microphone','Recording is optional and stays on this device','privacySettings()','mic']])+
 settingsGroup('Your day',[['Day starts at',dayStartLabel(),'dayBoundaryForm()','clock'],['Tracking start',fmtLong(trackingStart()),'trackingStartForm()','today']])+
 settingsGroup('Your data',[['Backup & recovery','Verified full backups, file checks and recovery copies','backupCenter()','download']])+
 '<details class="more-fields"><summary>Routine files & report export</summary>'+btn('Export routines',"download({tasks:S.tasks.filter(t=>!t.end)},'routines')",'btn-soft')+btn('Import routines','routineImportPicker()','btn-soft')+btn('Export selected week','exportWeek()','btn-soft')+'</details>'+
 settingsGroup('App',[['App updates','Version 1.8 · updates & release details','appUpdates()','progress']])+
 '<p class="subtle-note">Your records stay on this device. No account, advertising or background microphone. Update checks fetch public app files; they do not upload your records.</p>',null,'Save','closeSheet()')}
function restorePicker(){sheet('Restore or import','<h2>Choose your saved file</h2><p>A full backup restores your records. A routine file imports habits.</p><label class="r16-file-button">Choose JSON file<input type="file" accept=".json,application/json" onchange="restore(this)"></label><p class="subtle-note">Keep a current backup before restoring a different one.</p>',null,'Save','settings()')}
function soundSettings(){reminderSettings()}
function previewAppTone(tone){const a=new Audio('tone-'+tone+'.wav');a.volume=.35;a.play().catch(()=>toast('Tap again to preview sound'))}
function selectAppTone(tone){if(!appTones.some(t=>t[0]===tone))return;S.appTone=tone;save('');syncSoundSettings()}
function syncSoundSettings(){window.Android?.setNotificationSound?.(S.reminderSilent?'silent':S.appTone||'clear')}
function reminderSettings(){const p=permissionState();sheet('Reminders & sound','<label class="r16-switch">Scheduled reminders<input type="checkbox" '+(S.androidReminders?'checked':'')+' onchange="setAppReminders(this.checked)"></label><p>One notification at each habit’s exact time. Focus timers notify you when finished.</p><div class="r16-permission"><b>Notification permission</b><p>'+esc(window.Android?p.notifications:'Available in the Android app')+'</p></div><h3>Notification sound</h3><div class="r16-tone-list">'+[...appTones,['silent','Silent']].map(([key,label])=>'<div><label><input type="radio" name="tone" '+((S.reminderSilent?'silent':S.appTone||'clear')===key?'checked':'')+' onchange="selectReminderTone(\''+key+'\')">'+label+'</label>'+(key==='silent'?'':btn('Preview',`previewAppTone('${key}')`,'btn-soft'))+'</div>').join('')+'</div><div class="btn-row">'+btn('Test notification','testAppReminder()','btn-soft')+(window.Android?.openNotificationSettings?btn('Android notification controls','Android.openNotificationSettings()','link-btn'):'')+'</div><p class="subtle-note">Android volume, Do Not Disturb and battery saving can affect alerts. Set an exact time in each habit.</p><label class="r16-switch">In-app feedback sounds<input type="checkbox" '+(S.sound?'checked':'')+' onchange="S.sound=this.checked;save(\'\')"></label><p class="subtle-note">Microphone access is separate and only requested when you record.</p>',null,'Save','settings()')}
function selectReminderTone(tone){S.reminderSilent=tone==='silent';if(!S.reminderSilent)S.appTone=tone;save('');syncSoundSettings()}

function setAppReminders(enabled){S.androidReminders=enabled;save('');window.Android?.enableReminders(enabled);syncSoundSettings();syncAndroidReminders();if(!window.Android)toast('Android reminders require the installed app')}
function notifications(){reminderSettings()}
function reminders(){
 if(!S?.androidReminders)return;
 const tm=new Date().toTimeString().slice(0,5);
 for(const t of progressTasks(now()))if((t.at||t.remind)===tm&&!done(t,now())&&!alerted.has(now()+t.id)){
  alerted.add(now()+t.id);toast('Time for '+t.name);
  if(!S.reminderSilent)cue('notify');
 }
}
function testAppReminder(){if(!S.androidReminders)return toast('Enable reminders first');if(window.Android?.testNotification)Android.testNotification();else toast('Install Android 1.3 for test notifications and custom sounds')}
function syncAndroidReminders(){
 if(!window.Android||!S?.androidReminders)return;syncSoundSettings();const upcoming=[];
 for(let i=0;i<7;i++){const d=add(now(),i);for(const t of progressTasks(d)){const at=t.at||t.remind;if(!at||done(t,d))continue;const when=habitTimeForDay(d,at);if(when>Date.now())upcoming.push({when,title:t.name,type:category(t)==='Workout'?'workout':category(t)==='Speak'?'speaking':'habit',followupDelayMinutes:0,message:'Your scheduled habit is ready.'})}}
 if(S.timer&&!S.timer.left&&S.timer.end>Date.now())upcoming.push({when:S.timer.end,title:S.timer.topic||'Focused work',type:'focus'});
 upcoming.sort((a,b)=>a.when-b.when);Android.syncReminders(JSON.stringify(upcoming));
}
function privacySettings(){const p=permissionState();sheet('Privacy','<h2>Your practice stays yours.</h2><div class="r16-permission"><b>Microphone · '+esc(p.microphone)+'</b><p>The microphone is requested only after you choose Record audio and start a speaking session. Pausing, leaving the app or finishing releases it. Normal practice uses only a timer.</p></div><p>Photos, recordings, habits and financial entries are stored locally. Backups are created only when you choose to export them. Uninstalling can erase local records.</p><p>There is no always-on microphone, account signup, analytics upload or advertising. Updating contacts GitHub to download public app files.</p>',null,'Save','settings()')}

/* Profile editor: photo actions and cancellable local crop, no upload. */
let profileDraft=null,cropDraft=null;
function preferences(){profileDraft={name:S.name||'',avatar:S.avatar||''};drawProfile()}
function drawProfile(){sheet('Profile','<div class="r16-profile"><button type="button" class="r16-avatar" onclick="profilePhotoActions()" aria-label="Change profile photo">'+(profileDraft.avatar?'<img src="'+profileDraft.avatar+'" alt="Profile">':'<span>'+esc((profileDraft.name||'You').slice(0,1).toUpperCase())+'</span>')+'<i>'+ico('camera')+'</i></button>'+btn('Edit photo','profilePhotoActions()','link-btn')+'</div>'+field('name','Your name',profileDraft.name,'text','maxlength=24')+'<p class="subtle-note">Your photo stays on this device. Choose a picture, adjust the crop, then save your profile.</p>',x=>{S.name=x.name.trim();if(profileDraft.avatar)S.avatar=profileDraft.avatar;else delete S.avatar;profileDraft=null;finish('Profile saved')},'Save profile','settings()');main.querySelector('[name=name]').oninput=e=>profileDraft.name=e.target.value}
function dismissPhotoOverlay(){document.getElementById('r16-photo-overlay')?.remove();main.inert=false;nav.inert=false}
function photoOverlay(body){dismissPhotoOverlay();const el=document.createElement('div');el.id='r16-photo-overlay';el.className='r16-overlay';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Profile photo');el.innerHTML='<div class="r16-dialog">'+body+'</div>';document.body.appendChild(el);main.inert=true;nav.inert=true;el.querySelector('button')?.focus()}
function profilePhotoActions(){photoOverlay('<div class="row"><h2>Profile photo</h2>'+btn('Close','dismissPhotoOverlay()','link-btn')+'</div><p class="subtle-note">Choose a photo, frame it, then save your profile.</p><div class="photo-action-list">'+btn(ico('camera')+'<span><b>Camera</b><small>Take a new photo</small></span>',"pickProfilePhoto(true)",'photo-action')+btn(ico('image')+'<span><b>Photos & gallery</b><small>Choose a photo from your device</small></span>',"pickProfilePhoto(false)",'photo-action')+(profileDraft.avatar?btn(ico('eye')+'<span><b>View photo</b><small>Open your current picture</small></span>','viewProfilePhoto()','photo-action')+btn(ico('trash')+'<span><b>Remove photo</b></span>',"profileDraft.avatar='';dismissPhotoOverlay();drawProfile()",'photo-action danger'):'')+'</div>')}

function viewProfilePhoto(){photoOverlay('<img class="r16-full-photo" src="'+profileDraft.avatar+'" alt="Your profile photo">'+btn('Close','dismissPhotoOverlay()','btn-soft'))}
function pickProfilePhoto(camera=false){
 dismissPhotoOverlay();const input=document.createElement('input');input.type='file';input.accept='image/*';if(camera)input.setAttribute('capture','user');input.style.display='none';document.body.appendChild(input);
 input.onchange=async()=>{try{const f=input.files[0];if(!f)return;if(!f.type.startsWith('image/')||f.size>24000000)return toast('Choose an image under 24 MB');const url=await fileData(f);const img=new Image();img.onload=()=>openProfileCrop(img);img.onerror=()=>toast('This image format could not be opened');img.src=url}catch{toast('Could not open that photo')}finally{input.remove()}};input.click();
}
function clampCrop(c){const scale=Math.max(c.size/c.img.width,c.size/c.img.height)*c.zoom,w=c.img.width*scale,h=c.img.height*scale;c.x=Math.min(0,Math.max(c.size-w,c.x));c.y=Math.min(0,Math.max(c.size-h,c.y));return {scale,w,h}}
function openProfileCrop(img){
 cropDraft={img,size:300,zoom:1,x:0,y:0};const c=cropDraft,scale=Math.max(300/img.width,300/img.height);c.x=(300-img.width*scale)/2;c.y=(300-img.height*scale)/2;
 photoOverlay('<div class="row"><h2>Frame your photo</h2>'+btn('Cancel','dismissPhotoOverlay();cropDraft=null','link-btn')+'</div><p>Drag to position. Use the slider to zoom.</p><div class="r16-crop"><canvas id="profileCrop" width="300" height="300" aria-label="Drag photo to reposition"></canvas><span></span></div><label>Zoom<input id="profileZoom" type="range" min="1" max="4" step="0.01" value="1"></label>'+btn('Use this photo','commitProfileCrop()','btn-primary'));
 const canvas=document.getElementById('profileCrop');let pointer=null;
 canvas.onpointerdown=e=>{pointer={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)};
 canvas.onpointermove=e=>{if(!pointer)return;const factor=c.size/canvas.getBoundingClientRect().width;c.x+=(e.clientX-pointer.x)*factor;c.y+=(e.clientY-pointer.y)*factor;pointer={x:e.clientX,y:e.clientY};drawProfileCrop()};canvas.onpointerup=canvas.onpointercancel=()=>pointer=null;
 document.getElementById('profileZoom').oninput=e=>{const old=c.zoom;c.zoom=+e.target.value;c.x=150-(150-c.x)*c.zoom/old;c.y=150-(150-c.y)*c.zoom/old;drawProfileCrop()};drawProfileCrop();
}
function drawProfileCrop(){const c=cropDraft;if(!c)return;const {w,h}=clampCrop(c),canvas=document.getElementById('profileCrop'),pixels=Math.min(1200,Math.max(600,Math.ceil(canvas.getBoundingClientRect().width*(window.devicePixelRatio||1))));if(canvas.width!==pixels)canvas.width=canvas.height=pixels;const ctx=canvas.getContext('2d'),ratio=pixels/c.size;ctx.setTransform(ratio,0,0,ratio,0,0);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.clearRect(0,0,c.size,c.size);ctx.drawImage(c.img,c.x,c.y,w,h)}
function commitProfileCrop(){if(!cropDraft)return;const c=cropDraft,{scale}=clampCrop(c),canvas=document.createElement('canvas'),sourceSize=c.size/scale,pixels=Math.min(1024,Math.max(1,Math.round(sourceSize)));canvas.width=canvas.height=pixels;const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(c.img,-c.x/scale,-c.y/scale,sourceSize,sourceSize,0,0,pixels,pixels);profileDraft.avatar=canvas.toDataURL('image/jpeg',.94);cropDraft=null;dismissPhotoOverlay();drawProfile()}

document.addEventListener('visibilitychange',()=>{if(document.hidden){if(speakingRecorder)stopSpeakingAudio();const s=S?.speakingSession;if(s?.runningSince){s.elapsedMs=speakingElapsed(s);s.runningSince=0;save('')}}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.getElementById('r16-photo-overlay'))dismissPhotoOverlay()});

/* Mobile review controls: no records are changed by navigation. */
function reviewStatusMark(state){
 return state==='done'?'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 10 3.2 3.2L15 6.5"/></svg>':state==='off'?'':'<span aria-hidden="true" class="review-status-dot"></span>';
}
function beginProgressSwipe(event){
 if(event.isPrimary===false||event.button>0)return;
 const el=event.currentTarget,startX=event.clientX,startY=event.clientY,id=event.pointerId;let dx=0,locked=false,cancelled=false;
 function cleanup(){el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',end);el.removeEventListener('pointercancel',cancel);el.style.transform='';el.classList.remove('date-dragging')}
 function move(e){if(e.pointerId!==id)return;dx=e.clientX-startX;const dy=e.clientY-startY;if(!locked&&Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){cancelled=true;cleanup();return}if(Math.abs(dx)>10&&Math.abs(dx)>Math.abs(dy)*1.3){locked=true;el.classList.add('date-dragging');el.style.transform='translateX('+Math.max(-72,Math.min(72,dx*.35))+'px)';if(el.setPointerCapture)el.setPointerCapture(id);if(e.pointerType==='mouse')e.preventDefault()}}
 function cancel(){cancelled=true;cleanup()}
 function end(e){if(e.pointerId!==id)return;cleanup();if(cancelled||!locked||Math.abs(dx)<45)return;const swallow=e=>{e.preventDefault();e.stopPropagation()};el.addEventListener('click',swallow,{capture:true,once:true});setTimeout(()=>el.removeEventListener('click',swallow,true),500);selectProgressDay(add(day,dx<0?7:-7))}
 el.addEventListener('pointermove',move);el.addEventListener('pointerup',end);el.addEventListener('pointercancel',cancel);
}
