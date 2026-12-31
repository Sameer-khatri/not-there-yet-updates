/* Backups are local files; verification never uploads user records. */
let stagedRestore=null,pendingBackupExport=null,restoreInProgress=false;
function backupSummary(s){
 const logs=Object.values(s.days||{}),all=s.items||[];
 return {habits:(s.tasks||[]).length,entries:all.length,days:Object.keys(s.days||{}).length,photos:(s.avatar?1:0)+all.filter(t=>t.photo).length,recordings:logs.reduce((n,l)=>n+(l.recordings?.length||0)+(l.clip&&!l.recordings?.some(r=>r.src===l.clip)?1:0),0)+(s.speakingSession?.audio?1:0),transactions:all.filter(t=>t.kind==='Transaction').length};
}
function validateBackupState(s){
 if(!s||s.version!==1||!Array.isArray(s.tasks)||!Array.isArray(s.items)||!s.days||Array.isArray(s.days)||typeof s.days!=='object')throw Error('This is not a full Not There Yet backup.');
 const id=t=>t&&typeof t.id==='string'&&/^[a-z0-9_:-]+$/i.test(t.id);
 if(!s.tasks.every(t=>id(t)&&typeof t.name==='string'&&(typeof t.days==='string'||t.freq==='every')))throw Error('Some habit records are incomplete.');
 if(!s.items.every(t=>id(t)&&typeof t.kind==='string'))throw Error('Some saved entries are incomplete.');
 if(!Object.keys(s.days).every(validDateKey)||!Object.values(s.days).every(l=>l&&typeof l==='object'&&!Array.isArray(l)))throw Error('Some dated records are invalid.');
 const image=/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\r\n]+$/i,audio=/^data:audio\/[a-z0-9.+-]+(?:;codecs=[a-z0-9.+_-]+)?;base64,[a-z0-9+/=\r\n]+$/i;
 if(s.avatar&&!image.test(s.avatar)||s.items.some(t=>t.photo&&!image.test(t.photo)))throw Error('A photo could not be validated. Nothing was changed.');
 for(const l of Object.values(s.days))if(l.clip&&!audio.test(l.clip)||l.recordings&&(!Array.isArray(l.recordings)||l.recordings.some(r=>!r||!audio.test(r.src))))throw Error('A recording could not be validated. Nothing was changed.');
 if(s.speakingSession?.audio&&!audio.test(s.speakingSession.audio))throw Error('The pending recording is invalid.');
 function inspect(v,depth=0){if(depth>80)throw Error('The file is nested too deeply.');if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){if(['__proto__','prototype','constructor'].includes(k))throw Error('The file contains an unsupported property.');inspect(x,depth+1)}}inspect(s);
 return backupSummary(s);
}
async function backupDigest(text){const bytes=new TextEncoder().encode(text),hash=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('')}
function freezeBackupTimers(s,at=Date.now()){
 if(s.timer){const total=safeAmount(s.timer.min)*60000,left=s.timer.left??Math.max(0,s.timer.end-at);s.timer.left=Math.max(1,Math.min(total||1,left));s.timer.end=at+s.timer.left}
 if(s.speakingSession?.runningSince){s.speakingSession.elapsedMs=num(s.speakingSession.elapsedMs)+Math.max(0,at-s.speakingSession.runningSince);s.speakingSession.runningSince=0}
 return s;
}
async function makeBackupEnvelope(state=S){
 const payload=freezeBackupTimers(JSON.parse(JSON.stringify(state)));validateBackupState(payload);
 return {format:'not-there-yet-backup',formatVersion:1,createdAt:new Date().toISOString(),appRelease:'1.8',checksum:{algorithm:'SHA-256',value:await backupDigest(JSON.stringify(payload))},payload};
}
async function inspectBackupText(text){
 let file;try{file=JSON.parse(text)}catch{throw Error('This file is incomplete or is not valid JSON.')}
 let payload=file,verified=false;
 if(file?.format==='not-there-yet-backup'){
  if(file.formatVersion!==1||file.checksum?.algorithm!=='SHA-256'||typeof file.checksum.value!=='string')throw Error('Unsupported backup format.');
  if(await backupDigest(JSON.stringify(file.payload))!==file.checksum.value)throw Error('Backup integrity check failed. Nothing was restored.');
  payload=file.payload;verified=true;
 }
 const summary=validateBackupState(payload);return {payload,summary,verified,createdAt:verified?file.createdAt:null};
}
function commitStateAtomically(state){return new Promise((resolve,reject)=>{
 try{const tx=db.transaction('orbit','readwrite');tx.objectStore('orbit').put(state,'state');tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(Error('The database could not save the file. Existing records were not replaced.'))}catch{reject(Error('The database is unavailable. Existing records were not replaced.'))}
})}
async function createFullBackup(){
 if(pendingBackupExport)return toast('Finish or cancel the current backup first');
 if(recording||speakingMicPending)return toast('Pause your recording before making a backup');
 try{await commitStateAtomically(S);const envelope=await makeBackupEnvelope(),text=JSON.stringify(envelope),token=uid();pendingBackupExport={token,summary:backupSummary(envelope.payload),createdAt:envelope.createdAt};
  if(window.Android?.saveJsonV2){Android.saveJsonV2(text,'Not There Yet-full-backup-'+now()+'.json',token);toast('Choose where to save your full backup')}
  else{download(envelope,'full-backup');pendingBackupExport=null;toast('File download started. Use Check backup file to verify it.')}
 }catch(e){toast(e.message||'Could not create a full backup. Your records are unchanged.')}
}
function onBackupExportResult(result){
 const pending=pendingBackupExport;if(!pending||pending.token!==result.token)return;pendingBackupExport=null;
 if(result.ok&&result.verified){S.backupReceipt={createdAt:pending.createdAt,verifiedAt:new Date().toISOString(),summary:pending.summary,bytes:result.bytes};save('Full backup saved and read-back verified');backupCenter()}
 else toast(result.cancelled?'Backup cancelled. Your records are unchanged.':result.ok?'File saved, but Android could not read it back. Use Check backup file before relying on it.':'Backup was not saved. Your records are unchanged.');
}
function backupCenter(){
 const receipt=S.backupReceipt;
 sheet('Backup & recovery','<h2>Keep your records safe.</h2><p>These actions use the records on this device. Nothing is uploaded.</p><details class="more-fields"><summary>Records currently on this device</summary>'+backupSummaryHtml(backupSummary(S))+'</details><div class="r16-permission"><b>'+ (receipt?'Last verified backup':'No verified backup recorded yet')+'</b><p>'+esc(receipt?new Date(receipt.verifiedAt).toLocaleString():'Create a full backup, then keep the file somewhere outside the app.')+'</p></div><div class="r16-actions">'+btn('Create full backup','createFullBackup()','btn-primary')+btn('Check a backup file · no changes',"backupFilePicker('check')",'btn-soft')+btn('Restore a full backup',"backupFilePicker('restore')",'btn-soft')+ (window.Android?.listRecoveryCopies?btn('On-device recovery copies','recoveryCopies()','btn-soft'):'')+'</div><p class="subtle-note">A weekly report or routine file is not a full backup. Full backups include your photos, recordings, notes, financial entries and settings. Keep exported files private. On-device recovery copies do not survive uninstalling or clearing app storage.</p>',null,'Save','settings()');
}
function backupFilePicker(mode='check'){sheet(mode==='check'?'Check backup file':'Restore backup','<p>'+(mode==='check'?'Open a backup to check its integrity and see what is inside. This does not replace anything.':'First inspect the backup. You will see its contents before any replacement.')+'</p><label class="r16-file-button">Choose full backup<input type="file" accept=".json,application/json" onchange="inspectChosenBackup(this,\''+mode+'\')"></label>',null,'Save','backupCenter()')}
async function inspectChosenBackup(input,mode){
 try{const f=input.files?.[0];if(!f)return;const r=await inspectBackupText(await f.text());stagedRestore=r;showBackupInspection(r,mode)}catch(e){stagedRestore=null;toast(e.message||'Could not read this backup. Nothing was changed.')}
}
function backupSummaryHtml(s){return '<div class="stat-grid">'+Object.entries(s).map(([k,v])=>statBox(k[0].toUpperCase()+k.slice(1),v)).join('')+'</div>'}
function showBackupInspection(r,mode){sheet(mode==='check'?'Backup checked':'Review backup','<span class="tag teal">'+(r.verified?'Integrity verified':'Earlier backup · no checksum')+'</span><h2>'+ (mode==='check'?'Your file can be read.':'Review before restoring')+'</h2>'+backupSummaryHtml(r.summary)+'<p>'+esc(r.createdAt?'Created '+new Date(r.createdAt).toLocaleString():'This older full-backup format has no creation timestamp. Its structure was checked; its original completeness cannot be proven.')+'</p>'+ (mode==='restore'?'<p>Restoring replaces this device’s records with this file. A recovery copy of the current state is saved first. Active timers in the backup will be paused.</p>'+btn('Restore this backup','applyStagedRestore()','btn-primary'):'<p>No records have been changed. Check that these counts match what you expected from the phone that created the backup.</p>')+btn('Back to backup & recovery','stagedRestore=null;backupCenter()','btn-soft'),null,'Save','backupCenter()')}
async function applyStagedRestore(){
 if(!stagedRestore||restoreInProgress)return;
 if(recording||speakingMicPending||S.speakingSession?.runningSince||S.timer&&!S.timer.left)return toast('Pause active practice before restoring a backup');
 if(!confirm('Replace this device’s current records with the inspected backup?'))return;
 restoreInProgress=true;main.inert=true;nav.inert=true;
 const r=stagedRestore;
 try{
  validateBackupState(r.payload);
  if(!window.Android?.storeRecoveryCopy)return toast('Install the Android safety update before replacing records. You can still check the backup without restoring.');
  const saved=JSON.parse(Android.storeRecoveryCopy(JSON.stringify(S),'before-restore'));
  if(!saved.ok)throw Error('Could not save a recovery copy. Restore cancelled; your current records are unchanged.');
  const replacement=freezeBackupTimers(JSON.parse(JSON.stringify(r.payload)),r.createdAt?new Date(r.createdAt).getTime():Date.now());
  await commitStateAtomically(replacement);
  S=replacement;stagedRestore=null;applySavedDayBoundary();if(window.Android)Android.enableReminders(!!S.androidReminders);syncSoundSettings();syncAndroidReminders();formView=null;render();toast('Backup restored. Previous records are available in recovery copies.');
 }catch(e){toast(e.message||'Restore cancelled. Your current records are unchanged.')}finally{restoreInProgress=false;main.inert=false;nav.inert=false}
}
function checkpointAfterSave(force=false){
 if(!window.Android?.storeRecoveryCopy||!S)return;
 if(!force&&S.recoveryDay===now())return;
 try{const result=JSON.parse(Android.storeRecoveryCopy(JSON.stringify(S),force?'before-update':'daily'));if(result.ok){S.recoveryDay=now()}else if(force)return false;return result.ok}catch{return false}
}
function recoveryCopies(){let list=[];try{list=JSON.parse(Android.listRecoveryCopies())}catch{}sheet('Recovery copies','<p>Private copies kept on this device. They are a safety net, not a replacement for an exported backup.</p><div class="list-card">'+(list.map(t=>listRow(esc(t.reason),esc(new Date(t.createdAt).toLocaleString())+' · '+t.bytes+' bytes',`inspectRecoveryCopy('${t.id}')`)).join('')||'<div class="empty">A recovery copy is created after a successful save each day, and before restores or feature updates.</div>')+'</div>',null,'Save','backupCenter()')}
async function inspectRecoveryCopy(id){try{const copy=JSON.parse(Android.readRecoveryCopy(id));if(!copy.ok)throw Error('Recovery copy could not be verified. Nothing was changed.');const r=await inspectBackupText(copy.json);r.verified=true;r.createdAt=copy.createdAt;stagedRestore=r;showBackupInspection(r,'restore')}catch(e){toast(e.message||'Could not read that recovery copy')}}
function restorePicker(){backupFilePicker('restore')}
function routineImportPicker(){sheet('Import routines','<p>Import a routine JSON file. This adds or updates habits without replacing your other records.</p><label class="r16-file-button">Choose routine file<input type="file" accept=".json,application/json" onchange="restore(this)"></label>',null,'Save','settings()')}
async function restore(input){
 const f=input.files?.[0];if(!f)return;
 try{const text=await f.text(),v=JSON.parse(text);if(!v.version&&!v.format&&Array.isArray(v.tasks)){
   if(!v.tasks.every(t=>t&&typeof t.name==='string'&&typeof t.days==='string'&&/^[a-z0-9-]+$/i.test(t.id)))throw Error('Invalid routine file.');
   if(!confirm('Import '+v.tasks.length+' habits? This does not restore notes, photos or other records.'))return;
   const next=JSON.parse(JSON.stringify(S));for(const t of v.tasks){const old=next.tasks.find(x=>x.id===t.id);if(old)Object.assign(old,t);else next.tasks.push({...t,from:t.from||day})}validateBackupState(next);await commitStateAtomically(next);S=next;finish('Routines imported');
  }else{const r=await inspectBackupText(text);stagedRestore=r;showBackupInspection(r,'restore')}
 }catch(e){toast(e.message||'Invalid file. Existing records are unchanged.')}
}
