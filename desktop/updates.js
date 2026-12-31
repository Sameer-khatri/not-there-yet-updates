/* Feature updates use the native downloader; personal data is never transmitted. */
let updateViewOpen=false
function nativeUpdateState(){
 try{return JSON.parse(Android.updateStatus())}catch{return {phase:'unsupported',message:'Install the Android release with update support first.'}}
}
function updateDate(value){return value?new Date(value).toLocaleString():'Not yet'}
function appUpdates(){
 updateViewOpen=true
 sheet('App updates','<div id="app-update-content"></div>',null,'Save','settings()')
 appUpdateChanged()
 const s=nativeUpdateState()
 if(window.Android?.checkAppUpdate&&s.phase==='idle')Android.checkAppUpdate()
}
function checkUpdate(){
 if(window.Android){appUpdates();return}
 if(reg){reg.update().then(()=>{if(reg.waiting)reg.waiting.postMessage('apply');else toast('Checked for web updates')}).catch(()=>toast('Could not check for updates'))}
 else toast('Updates are available in the Android app')
}
function appUpdateChanged(){
 const el=document.getElementById('app-update-content');if(!el)return
 const s=nativeUpdateState(),busy=['checking','downloading'].includes(s.phase),r=s.release
 const titles={checking:'Checking for an update',downloading:'Downloading & verifying',available:'Update available',ready:'Ready to apply',native:'Android update available',current:'You’re up to date',error:'Update needs attention',idle:'Ready to check',unsupported:'Android app required'}
 el.innerHTML='<span class="g-eyebrow">NOT THERE YET</span><h2>App updates</h2>'+
  '<div class="r16-update-version">'+esc(s.featureVersionName||('Build '+(s.featureVersion||12)))+'</div><small>Installed · Android '+esc(s.nativeVersion||'1.2')+'</small>'+
  '<section class="r16-update-status '+(s.phase==='error'?'error':'')+'" role="status"><h3>'+esc(titles[s.phase]||'Update status')+'</h3><p>'+esc(s.message)+'</p></section>'+
  '<div class="r16-actions">'+(busy?'<progress aria-label="'+esc(titles[s.phase])+'"></progress>':
   (!['available','ready','native','unsupported'].includes(s.phase)?btn(s.phase==='error'?'Retry check':'Check for updates','Android.checkAppUpdate()','btn-primary'):'')+
   (s.phase==='available'?btn('Download feature update','Android.downloadAppUpdate()','btn-primary'):'')+
   (s.phase==='ready'?btn('Restart and apply','applyFeatureUpdate()','btn-primary'):'')+
   (s.phase==='native'?btn('Download Android update','Android.openApkUpdate()','btn-primary'):''))+'</div>'+
  (r?'<details class="more-fields"><summary>What’s new · '+esc(r.versionName)+'</summary><ul>'+r.notes.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul></details>':'')+
  '<details class="r16-update-details"><summary>Update details & recovery</summary><p>Last checked: '+esc(updateDate(s.lastChecked))+'</p><p>Last feature update: '+esc(updateDate(s.lastUpdated))+'</p>'+(s.canRollback&&!busy?btn('Restore previous feature version','restoreFeatureUpdate()','btn-soft'):'')+'</details>'+
  '<p class="subtle-note">Your records stay on this device. Android updates open a browser and require installation confirmation. Install over the existing app; do not uninstall it. Camera, notification icons and custom reminder sounds require Android 1.3.</p>'
}
function persistBeforeFeatureChange(action){
 if(recording||S?.speakingSession?.runningSince)return toast('Save or pause your speaking session first')
 try{
  const tx=db.transaction('orbit','readwrite');tx.objectStore('orbit').put(S,'state');
  tx.oncomplete=()=>{if(typeof checkpointAfterSave==='function'&&window.Android?.storeRecoveryCopy&&checkpointAfterSave(true)===false)return toast('Could not save a recovery copy. Update postponed.');action()};tx.onerror=()=>toast('Could not save your data. Update postponed.');tx.onabort=tx.onerror
 }catch{toast('Could not save your data. Update postponed.')}
}
function applyFeatureUpdate(){persistBeforeFeatureChange(()=>Android.activateAppUpdate())}
function restoreFeatureUpdate(){
 if(confirm('Restore the previous feature version? Your saved records will stay on this device.'))persistBeforeFeatureChange(()=>Android.rollbackAppUpdate())
}
