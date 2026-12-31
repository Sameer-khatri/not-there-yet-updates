/* Not There Yet — Apple Health-inspired UI (v3.0) */
const $ = s => document.querySelector(s)
const main = $('main')
const nav = $('nav')
const tabs = ['Today', 'Body', 'Growth', 'Vision', 'Progress']
const periods = ['Morning', 'Afternoon', 'Evening', 'Night']
const categories = ['Care', 'Workout', 'Focus', 'Speak', 'Other']
const trainingFields = ['name', 'status', 'moves', 'duration', 'exerciseNote']

const date = d => new Date(d + 'T12:00:00')
const iso = t => [t.getFullYear(), String(t.getMonth() + 1).padStart(2, '0'), String(t.getDate()).padStart(2, '0')].join('-')
let dayStartHour = 0
const calendarNow = () => iso(new Date())
const now = () => appDayFor(new Date(),dayStartHour)
const add = (d, n) => { let t = date(d); t.setDate(t.getDate() + n); return iso(t) }
const range = n => Array.from({ length: n }, (_, i) => i)
const fmt = d => date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const fmtLong = d => date(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
const uid = () => crypto.randomUUID()
const esc = s => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
const num = x => Number.isFinite(+x) ? +x : 0
const sum = (a, fn) => a.reduce((n, x) => n + num(fn(x)), 0)
const spanDays = (a, b) => Math.round((date(b) - date(a)) / 86400000)
const datesBetween = (a, b) => range(Math.max(0, Math.min(3660, spanDays(a, b) + 1))).map(i => add(a, i))
const monthDays = d => { let a = d.slice(0, 8) + '01'; return datesBetween(a, add(add(a, 32).slice(0, 8) + '01', -1)) }
const avg = (a, k) => { let v = a.filter(l => l[k] !== undefined && l[k] !== ''); return v.length ? (sum(v, l => l[k]) / v.length).toFixed(1) : '—' }
const attr = s => s.replaceAll('"', '&quot;')

/* App State */
let day = now()
let page = 0
let panel = 0
let route = ''
let formView = null
let reportMode = 'Day'
let historyCategory = 'All'
let lastDate = now()
let db, S, toastId, reg, recording = false
let draft = [], sessionIndex = -1
let alerted = new Set()

const seed = () => ({ version: 1, sound: true, name: '', currency: '₹', days: {}, items: [], tasks: [] })
const CURRENCIES = [
  { symbol: '₹', label: 'INR · Indian Rupee' },
  { symbol: '$', label: 'USD · US Dollar' },
  { symbol: '€', label: 'EUR · Euro' },
  { symbol: '£', label: 'GBP · British Pound' },
  { symbol: '¥', label: 'JPY · Japanese Yen' },
  { symbol: 'A$', label: 'AUD · Australian Dollar' },
  { symbol: 'C$', label: 'CAD · Canadian Dollar' }
]
const curSym = () => S?.currency || '₹'
function moneyFmt(n, forceDecimals = false) {
  const v = num(n)
  const str = forceDecimals || !Number.isInteger(v) ? v.toFixed(2) : String(v)
  return curSym() + str
}
const log = (d = day) => S.days[d] || {}
const isDue = (t, d = day) => {
  if(!t||!validDateKey(d)||!validDateKey(t.from)||(t.end&&!validDateKey(t.end)))return false
  const exception=S.habitOccurrences?.[t.chain||t.id]?.[d]
  if(exception?.removed)return false
  if(exception?.taskId)return exception.taskId===t.id&&!(t.endedReason&&t.end&&d>=t.end)
  if (t.from > d || (t.end && t.end <= d)) return false
  if (t.freq === 'every') {
    const step=Number(t.everyDays);if(!Number.isInteger(step)||step<1||!validDateKey(t.repeatAnchor||t.from))return false
    const diff = spanDays(t.repeatAnchor || t.from, d)
    return diff >= 0 && diff % step === 0
  }
  return typeof t.days==='string'&&t.days.includes(String(date(d).getDay()))
}
const tasks = (d = day) => d<trackingStart()?[]:S.tasks.filter(t => isDue(t, d)).sort(compareHabitOrder)
const freqLabel = t => {
  if (t.freq === 'every' && num(t.everyDays) > 1) return `Every ${Math.round(num(t.everyDays))} days`
  if (t.days === '0123456' || t.freq === 'daily' || (t.freq === 'every' && num(t.everyDays) === 1)) return 'Daily'
  return [1, 2, 3, 4, 5, 6, 0].filter(i => t.days.includes(String(i))).map(i => 'SMTWTFS'[i]).join(' ')
}
function nextDueInfo(t, fromDay = day) {
  if (t.freq !== 'every' || num(t.everyDays) < 2) return null
  const step = Math.round(num(t.everyDays))
  const diff = Math.max(0, spanDays(t.from, fromDay))
  const rem = diff % step
  const daysLeft = rem === 0 ? 0 : step - rem
  return { daysLeft, date: add(fromDay, daysLeft), label: daysLeft === 0 ? 'Today' : daysLeft === 1 ? 'Tomorrow' : `In ${daysLeft} days` }
}
function lastDoneDate(t) {
  const keys = Object.keys(S.days).filter(d => S.days[d]?.[t.id]).sort()
  return keys.at(-1) || ''
}
function markPeriodicDoneEarly(id) {
  const t = S.tasks.find(x => x.id === id)
  if (!t) return
  t.from = day
  update({ [id]: true })
  save(`Done! Next in ${Math.round(num(t.everyDays))} days`, 'chimes')
  render()
}
const done = (t, d = day) => !!log(d)[t.id]
const items = k => S.items.filter(i => i.kind === k)
const sorted = k => items(k).sort((a, b) => (b.date || '').localeCompare(a.date || ''))
const byId = id => S.items.find(i => i.id === id)

function legacyCategory(t) {
  if (t.category) return t.category
  if (/skin|hair|brush|bath|floss|shav|care/i.test(t.name) || t.area === 'Care') return 'Care'
  if (/run|walk|squat|push|pull|gym|workout/i.test(t.name)) return 'Workout'
  if (/speak|english|vocab/i.test(t.name)) return 'Speak'
  if (/focus|study|read/i.test(t.name)) return 'Focus'
  return 'Other'
}

const dayTasks = (d = day, cat = 'All') => tasks(d).filter(t => cat === 'All' || category(t) === cat)
function counts(d = day, cat = 'All') {
  const a = progressTasks(d, cat)
  const v = a.filter(t => done(t, d)).length
  return { v, n: a.length, p: a.length ? Math.round(v / a.length * 100) : 0 }
}

function legacyGoalGroup(cat) {
  if (cat === 'Workout') return 'Body'
  if (cat === 'Care') return 'Care'
  return 'Mind'
}

function legacyScore(d = day) {
  const l = log(d)
  const list = tasks(d).map(t => ({ done: done(t, d), group: goalGroup(category(t)) }))
  // Include completed/active training, focus, speaking sessions if not already represented
  if (l.status === 'Completed') list.push({ done: true, group: 'Body' })
  if (num(l.focus) > 0) list.push({ done: true, group: 'Mind' })
  if (num(l.voice) > 0) list.push({ done: true, group: 'Mind' })
  const v = list.filter(x => x.done).length
  const n = list.length
  const byGroup = g => {
    const sub = list.filter(x => x.group === g)
    return { v: sub.filter(x => x.done).length, n: sub.length }
  }
  return { v, n, p: n ? Math.round(100 * v / n) : 0, Body: byGroup('Body'), Mind: byGroup('Mind'), Care: byGroup('Care') }
}

function legacyStreak(cat = 'All') {
  let n = 0, d = now()
  const firstFrom = S.tasks.map(t => t.from).sort()[0] || now()
  const todayC = counts(d, cat)
  if (!todayC.n || todayC.v !== todayC.n) d = add(d, -1)
  for (let i = 0; i < 3660; i++, d = add(d, -1)) {
    const a = counts(d, cat)
    if (!a.n) {
      if (d < firstFrom) break
      continue
    }
    if (a.v !== a.n) break
    n++
  }
  return n
}

function ensureSimple() {
  if (S.simpleVersion) return
  // Never inject starter habits into an existing database or a restored backup.
  S.simpleVersion = 1
  save('')
}

/* Icons — crisp thin-stroke Apple Health style */
const ICONS = {
  nutrition:'<path d="M5 3v5m3-5v5M3 3v5a3.5 3.5 0 0 0 7 0V3M6.5 11v10M17 3c-3 4-3 8 0 9h3V3h-3ZM20 12v9"/>',
  measure:'<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M7 6v5m4-5v3m4-3v5m4-5v3"/>',
  groom: '<circle cx="6" cy="7" r="3"/><circle cx="6" cy="17" r="3"/><path d="m8.5 8.5 11 11M8.5 15.5l11-11M12 12l-3 3"/>',
  hair: '<path d="M5 4v11a4 4 0 0 0 8 0V4M5 7h8M5 10h8M5 13h8M17 4v16M20 4v16"/>',
  tooth: '<path d="M8 3c-3 0-4 3-3 6l2 10c.5 2 2 2 2.5 0l1-4c.4-1.8 2.6-1.8 3 0l1 4c.5 2 2 2 2.5 0l2-10c1-3 0-6-3-6-2 0-2 1-4 1s-2-1-4-1Z"/>',
  today: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18M8 14h3M8 17.5h6"/>',
  body: '<path d="M12 20.5s-7.5-4.7-9.2-9.5C1.5 7.4 4.3 4 7.7 4c1.9 0 3.3 1 4.3 2.4C13 5 14.4 4 16.3 4c3.4 0 6.2 3.4 4.9 7-1.7 4.8-9.2 9.5-9.2 9.5Z"/>',
  growth: '<path d="M5 20v-4M10 20v-8M15 20v-12M20 20V4"/>',
  vision: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
  progress: '<path d="m4 17 5-5 4 3 7-8"/><path d="M15 7h5v5"/>',
  heartPulse: '<path d="M12 20.5s-7.5-4.7-9.2-9.5C1.5 7.4 4.3 4 7.7 4c1.9 0 3.3 1 4.3 2.4C13 5 14.4 4 16.3 4c3.4 0 6.2 3.4 4.9 7-1.7 4.8-9.2 9.5-9.2 9.5Z"/><path d="M4.5 12h3l1.7-3 2.3 6 1.8-3h3"/>',
  leaf: '<path d="M9 8h6v3H9zM10 8V5h4v3M12 5V3h5v2"/><rect x="7" y="11" width="10" height="10" rx="2.5"/><path d="M10 15h4"/>',
  headphones: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="13" width="4" height="7" rx="2"/><rect x="17" y="13" width="4" height="7" rx="2"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11v1a6.5 6.5 0 0 0 13 0v-1M12 18.5V22M8.5 22h7"/>',
  runner: '<circle cx="14.5" cy="4.5" r="2"/><path d="m6.5 14.5 3-3 3 2 2.5 5.5M9.5 11.5l1.5-4 4 2 3-1.5M6.5 19.5l3-3"/>',
  flame: '<path d="M12.5 2.5c1 4.5-3.5 5.5-2 9.5 1-1 1.8-2 2-3.5 4.2 3.5 5.2 6.8 2.8 9.8-2 2.4-6.2 2.6-8.6 0-3.2-3.4-.8-7.5 1.8-10.2-.6 3 .2 4.4 1.1 5.1-.8-4.4 3.4-6.2 2.9-10.7Z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  chevRight: '<path d="m9 6 6 6-6 6"/>',
  chevLeft: '<path d="m15 6-6 6 6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  drop: '<path d="M12 3.5c-2.5 4-6.5 7.5-6.5 11a6.5 6.5 0 0 0 13 0c0-3.5-4-7-6.5-11Z"/>',
  moon: '<path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5Z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M16 12.5h2.5M3 10h18"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6H9l1.5-2h3L15 6h2.5A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5Z"/><circle cx="12" cy="13" r="3.5"/>',
  pen: '<path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3Z"/><path d="m14 7 3 3"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  flag: '<path d="M5 3v18M5 4h11l-2.5 4.5L16 13H5"/>',
  gear: '<path d="m10 3-.7 2.1-2 .9-2-.4-2 3.5 1.4 1.6v2.5l-1.4 1.7 2 3.5 2-.4 2 .9L10 21h4l.7-2.1 2-.9 2 .4 2-3.5-1.4-1.7v-2.5l1.4-1.6-2-3.5-2 .4-2-.9L14 3Z"/><circle cx="12" cy="12" r="3"/>',
  download: '<path d="M12 3.5v11M7.5 10 12 14.5 16.5 10M4.5 19.5h15"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 3-3 6 6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',
  dumbbell: '<path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11"/>'
}
const ico = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.target}</svg>`

/* Storage, Sound & Toast */
function toast(msg) {
  const out = $('output')
  if (!out) return
  out.textContent = msg
  clearTimeout(toastId)
  toastId = setTimeout(() => { out.textContent = '' }, 2800)
}
function cue(name = 'ding') {
  if (!S?.sound) return
  const a = new Audio('tone-'+(['clear','soft','rise','pulse','bell'].includes(S.appTone)?S.appTone:'clear')+'.wav')
  a.volume = 0.18
  a.play().catch(() => {})
}
function save(msg = 'Saved', sound = 'ding') {
  const tx = db.transaction('orbit', 'readwrite')
  tx.objectStore('orbit').put(S, 'state')
  tx.oncomplete = () => { if(window.Android){syncAndroidReminders();if(typeof checkpointAfterSave==='function')checkpointAfterSave()}if (msg) { toast(msg); cue(sound) } }
  tx.onabort = () => alert('Save failed. Export a backup now and check free space.')
}
function update(data) { S.days[day] = { ...log(), ...data } }
function fileData(f) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f) })
}

/* UI Primitives */
const btn = (html, action, cls = '') => `<button type="button" class="${cls}" onclick="${attr(action)}">${html}</button>`
const listRow = (title, sub, action, lead = '', tail = `<span class="chev">${ico('chevRight')}</span>`) =>
  btn(`${lead}<span class="row-body"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${tail}`, action, 'list-row')
const pillBtn = (title, sub, action, iconName = 'runner', color = '') =>
  btn(`<span class="pill-badge ${color}">${ico(iconName)}</span><span class="row-body"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="chev">${ico('chevRight')}</span>`, action, 'action-pill')
const segmented = (labels, active, actionFn) =>
  `<div class="segmented">${labels.map((n, i) => btn(n, actionFn(i), active === i ? 'active' : '')).join('')}</div>`
const statBox = (label, value) => `<div class="stat-box"><small>${esc(label)}</small><b>${esc(value)}</b></div>`
const field = (key, title, value = '', type = 'text', attrs = '') =>
  `<label>${title}${type === 'area'
    ? `<textarea name="${key}">${esc(value)}</textarea>`
    : Array.isArray(type)
      ? `<select name="${key}">${type.map(v => `<option ${v === value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`
      : `<input name="${key}" type="${type}" value="${esc(value)}" ${type === 'number' ? 'min=0 step=any ' : ''}${attrs}>`
  }</label>`
const checkOpt = (name, label, on) => `<label class="check-opt"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span>${esc(label)}</span></label>`
const choose = (key, label, list, value) =>
  `<label>${label}<select name="${key}"><option value="">None</option>${list.map(t => `<option value="${t.id}" ${t.id === value ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>`

function initials() {
  const n = (S.name || 'You').trim()
  return n ? n.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() : 'O'
}
function topBrand() {
  const av = S.avatar ? `<img src="${S.avatar}" alt="Profile">` : esc(initials())
  return `<div class="app-top"><span class="brand"><img src="app-icon-192.png" alt="" width="24" height="24">Not There Yet</span>${btn(av, 'settings()', 'avatar-btn')}</div>`
}
function pageHead(title, showDateNav = false) {
  const chooseDate=title==='Progress'?'selectProgressDay(this.value)':'day=this.value;render()'
  const picker = `<label class="date-pick">${fmtLong(day)}<input type="date" aria-label="Choose date" value="${day}" onchange="if(this.value){${chooseDate}}"></label>`
  const shift=offset=>title==='Progress'?`selectProgressDay(add(day,${offset}))`:`day=add(day,${offset});render()`
  const todayAction=title==='Progress'?'selectProgressDay(now())':'day=now();render()'
  const navRow = showDateNav
    ? `<div class="date-nav">${btn(ico('chevLeft'),shift(-1),'icon-pill')}${btn(ico('chevRight'),shift(1),'icon-pill')}${day !== now() ? btn('Today',todayAction,'chip-btn') : ''}</div>`
    : (day !== now() ? `<div class="date-nav">${btn('Back to Today',todayAction,'chip-btn')}</div>` : '')
  const dateLine=title==='Summary'?'<div class="home-day-controls">'+picker+btn('Day starts: '+dayStartLabel(),'dayBoundaryForm()','chip-btn day-cutoff-control')+'</div>':picker
  return `<div class="page-head"><h1>${esc(title)}</h1>${dateLine}${dayStartHour?'<small class="day-boundary-note">App day resets at '+dayStartLabel()+' · local time</small>':''}${navRow}</div>`
}
function subTop(title, rightHtml = '', backAction = 'back()') {
  return `<div class="sub-top">${btn(ico('chevLeft') + 'Back', backAction, 'back-btn')}<span class="sub-title">${esc(title)}</span>${rightHtml || '<span style="width:34px"></span>'}</div>`
}

/* Full-Page Form / View System (replaces legacy modal dialogs) */
function sheet(title, body, submit, label = 'Save', backAction = 'closeSheet()') {
  if (recording) return toast('Stop the recording first')
  formView = { title, body, submit, label, backAction }
  main.innerHTML = `${subTop(title, '', backAction)}<div class="form-card"><form>${body}${submit ? `<button type="submit" class="btn-primary">${esc(label)}</button>` : ''}</form></div>`
  const form = main.querySelector('form')
  form.onsubmit = async e => {
    e.preventDefault()
    if (submit) await submit(Object.fromEntries(new FormData(form)))
  }
  window.scrollTo(0, 0)
}
function closeSheet() {
  if (recording) return toast('Stop the recording first')
  formView = null
  render()
  window.scrollTo(0, 0)
}
function back() {
  if(recording)return toast("Stop the recording first")
  formView = null
  route = ''
  render()
  window.scrollTo(0, 0)
}
function navigate(to) {
  habitReordering=false
  if(recording)return toast("Stop the recording first")
  formView = null
  route = to
  render()
  window.scrollTo(0, 0)
}
function go(i) {
  habitReordering=false
  if(recording)return toast("Stop the recording first")
  formView = null
  route = ''
  panel = 0
  page = i
  if(i===4)reportMode='Day'
  if (i === 0) day = now()
  render()
  window.scrollTo(0, 0)
}
function finish(msg, sound) {
  save(msg, sound)
  closeSheet()
}

/* Live Metrics & Mini Charts for Apple Health Cards */
function workoutMinutes(d = day) {
  const l = log(d)
  const fromSessions = sum(sessions(d).filter(s => ['Completed', 'Partial'].includes(s.status)), s => s.duration)
  if (fromSessions > 0) return fromSessions
  if (num(l.duration) > 0) return num(l.duration)
  return 0
}
function legacyDeepWorkMinutes(d = day) {
  const f = num(log(d).focus)
  const st = sum(items('Study').filter(x => x.date === d), x => x.Minutes)
  return f + st
}
function speakingMinutes(d = day) {
  const recorded=savedSpeakingMinutes(d)
  return Math.round(Math.max(safeAmount(log(d).voice),recorded)*100)/100
}
function last7() {
  return range(7).map(i => add(day, i - 6))
}
function miniBarsSvg(values, color = 'coral') {
  const max = Math.max(1, ...values)
  return `<div class="mini-bars">${values.map((v, i) => {
    const h = v > 0 ? Math.max(18, Math.round(v / max * 100)) : 12
    return `<i class="${v === 0 ? 'zero' : i === values.length - 1 ? 'today' : ''}" style="height:${h}%;${v > 0 ? `background:var(--${color})` : ''}"></i>`
  }).join('')}</div>`
}
function miniAreaSvg(values) {
  const max = Math.max(1, ...values)
  const w = 140, h = 36, pad = 4
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w
    const y = h - pad - (v / max) * (h - pad * 2)
    return [x, y]
  })
  // Smooth quadratic path
  let line = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`
  for (let i = 1; i < pts.length; i++) {
    const px = pts[i - 1][0], py = pts[i - 1][1]
    const cx = (px + pts[i][0]) / 2
    line += ` Q${cx.toFixed(1)},${py.toFixed(1)} ${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)}`
  }
  const area = `${line} L${w},${h} L0,${h} Z`
  return `<div class="mini-area"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="dwGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#8975f8" stop-opacity=".42"/>
      <stop offset="100%" stop-color="#8975f8" stop-opacity=".06"/>
    </linearGradient></defs>
    <path d="${area}" fill="url(#dwGrad)" stroke="none"/>
    <path d="${line}" fill="none" stroke="#8975f8" stroke-width="2" stroke-linecap="round"/>
  </svg></div>`
}
function miniWave(active = false) {
  const heights = active
    ? [34, 62, 85, 48, 96, 68, 40, 88, 56, 30, 74, 42]
    : [22, 42, 68, 36, 78, 54, 30, 64, 46, 26, 52, 28]
  return `<div class="mini-wave">${heights.map(h => `<i style="height:${h}%"></i>`).join('')}</div>`
}
function miniChecks(v, n) {
  const total = Math.max(3, Math.min(4, n || 3))
  const filled = n ? Math.min(total, v) : 0
  return `<div class="mini-checks">${range(total).map(i => `<span class="mini-check ${i < filled ? 'on' : ''}">${ico('check')}</span>`).join('')}</div>`
}

/* Pinned Cards Registry (user-customizable) */
const PIN_DEFS = {
  Workout: {
    label: 'Workout', icon: 'dumbbell', color: 'coral', action: "navigate('workouts')",
    render: () => {
      const w = workoutMinutes()
      const pi = planItems()
      const pd = pi.filter(x => x.done).length
      const wc = counts(day, 'Workout')
      const vals = last7().map(d => workoutMinutes(d) || planItems(d).filter(x => x.done).length || counts(d, 'Workout').v)
      const val = w ? `${w} min` : (pi.length ? `${pd}/${pi.length}` : (wc.n ? `${wc.v}/${wc.n}` : '0 min'))
      return { value: val, viz: miniBarsSvg(vals, 'coral') }
    }
  },
  Care: {
    label: 'Self-care', icon: 'leaf', color: 'green', action: "navigate('care')",
    render: () => {
      const c = counts(day, 'Care')
      return { value: c.n ? `${c.v}/${c.n}` : '0/0', viz: miniChecks(c.v, c.n) }
    }
  },
  Focus: {
    label: 'Deep work', icon: 'headphones', color: 'purple', action: 'timer()',
    render: () => {
      const t = S.timer?.day === day ? S.timer : null
      const vals = last7().map(d => deepWorkMinutes(d))
      return {
        value: `<span data-focus-total="${day}">${focusTotalText(day)}</span>`,
        viz: '<div class="focus-trend-caption">Focused today'+(t?(t.left?' · Paused':' · Live'):'')+'</div>'+(vals.some(x=>x>0)?'<div class="focus-trend-caption">Last 7 days · '+roundMetric(vals.reduce((a,b)=>a+b,0))+' min saved</div>'+miniAreaSvg(vals):'<div class="mini-meter"><span>'+(t?'Includes this session':'No focus time logged')+'</span></div>')
      }
    }
  },
  Speak: {
    label: 'Speaking', icon: 'mic', color: 'orange', action: 'voice()',
    render: () => {
      const m = speakingMinutes()
      return { value: `${m} min`, viz: miniWave(m > 0) }
    }
  },
  Water: {
    label: 'Water', icon: 'drop', color: 'blue', action: 'water()',
    render: () => {
      const ml = waterConsumed()
      const target = hTarget('water')
      const pct = target > 0 ? Math.min(100, Math.round(ml / target * 100)) : 0
      return { value: `${ml} ml`, viz: `<div class="mini-meter"><div class="track"><i style="width:${pct}%;background:var(--blue)"></i></div><span>${target ? `of ${hNum(target)} ml goal` : 'Set a daily goal'} · Open tracker</span></div>` }
    }
  },
  Sleep: {
    label: 'Sleep', icon: 'moon', color: 'purple', action: 'sleepEntryForm()',
    render: () => {
      const raw=log()['sleep hours'],has=raw!==undefined&&raw!==null&&String(raw).trim()!==''&&Number.isFinite(+raw)&&+raw>=0&&+raw<=24,h=has?+raw:0,target=hTarget('sleep'),pct=target?Math.min(100,Math.round(h/target*100)):0
      return {value:has?`${h} h`:'—',viz:`<div class="mini-meter"><div class="track"><i style="width:${pct}%;background:var(--purple)"></i></div><span>${target?'Target '+target+' h':'No sleep target set'}</span></div>`}
    }
  },
  Reading: {
    label: 'Reading', icon: 'book', color: 'teal', action: "edit('Reading')",
    render: () => {
      const m = sum(items('Reading').filter(x => x.date === day), x => x.Minutes)
      return { value: `${m} min`, viz: miniBarsSvg(last7().map(d => sum(items('Reading').filter(x => x.date === d), x => x.Minutes)), 'teal') }
    }
  },
  Habits: {
    label: 'Habits', icon: 'check', color: 'green', action: "navigate('habits')",
    render: () => {
      const c = counts()
      return { value: c.n ? `${c.v}/${c.n}` : '0', viz: `<div class="mini-meter"><div class="track"><i style="width:${c.p}%;background:var(--green)"></i></div><span>${c.p}% done</span></div>` }
    }
  }
}

function getPins() {
  const saved = (S.pins || ['Workout', 'Care', 'Focus', 'Speak']).filter(k => PIN_DEFS[k])
  return saved.length ? saved.slice(0, 4) : ['Workout', 'Care', 'Focus', 'Speak']
}
function pinForm() {
  const keys = Object.keys(PIN_DEFS)
  sheet('Pinned cards',
    `<p class="subtle-note" style="margin-top:0">Choose up to four cards for your Summary screen.</p>` +
    range(4).map(i => field('p' + i, 'Slot ' + (i + 1), getPins()[i] || 'None', ['None', ...keys])).join(''),
    x => {
      const next = [...new Set(Object.values(x).filter(v => v !== 'None'))]
      S.pins = next.length ? next : ['Workout', 'Care', 'Focus', 'Speak']
      finish('Pinned updated')
    }
  )
}

/* Main Summary (Today) View — Matches User Reference */
function summaryView() {
  const sc = score()
  const c = counts()
  const hero = dailySummaryHero()

  const pinned = `<div class="sec-head first"><h2>Pinned</h2>${btn('Edit', 'pinForm()', 'link-btn')}</div>
    <div class="pinned-grid">${getPins().map(key => {
      const def = PIN_DEFS[key]
      const data = def.render()
      return btn(`
        <div class="pin-top">
          <span class="pin-ico ${def.color}">${ico(def.icon)}</span>
          <div class="pin-info">
            <div class="pin-label">${esc(def.label)}</div>
            <div class="pin-value">${data.value}</div>
          </div>
        </div>
        <div class="pin-viz">${data.viz}</div>
      `, def.action, 'pin-card tone-' + def.color + ' pin-' + key)
    }).join('')}</div>`

  const focusPill = S.timer
    ? pillBtn(
        S.timer.topic || 'Deep work session',
        S.timer.left ? 'Paused · Tap to resume' : 'Running · Tap to open timer',
        'timer()',
        'headphones',
        'purple'
      )
    : ''

  const activityList = `<div class="sec-head"><h2>Today’s activity</h2><div class="row" style="gap:12px">${dayTasks().length>1?btn(habitReordering?'Done':'Reorder','toggleHabitReorder()','link-btn'):''}${btn('Manage', "openHabitLibrary()", 'link-btn')}${btn('＋ Add', 'newHabit()', 'link-btn')}</div></div>${habitReordering?'<p class="uh-order-help" role="status">Drag the handles into your order. On a keyboard, focus a handle and use ↑ or ↓. Changes save automatically.</p>':''}
    <div class="list-card">
      <div class="progress-foot activity-progress-top">
        <span>${c.v} of ${c.n} habits complete</span>
        <span>${c.p}%</span>
        <div class="progress-bar"><i style="width:${c.p}%"></i></div>
      </div>
      ${taskRows(progressTasks(), true)}
    </div>`

  return `${topBrand()}${pageHead('Summary')}${hero}${pinned}${focusPill}${activityList}`
}

/* Task / Habit Rows (fades cleanly when done, no strikethrough) */
function taskRows(a,reorderable=false) {
  if(!a.length)return '<div class="empty">No habits yet. Tap + Add to start tracking.</div>'
  const sorting=reorderable&&habitReordering
  return '<div '+(reorderable?'id="todayActivityList"':'')+' class="habit-rows '+(sorting?'habit-reorder-list':'')+'">'+a.map(t=>{
    const linked=t.workoutSchedule||t.readingBookId||isSpeakingHabit(t)
    const action=t.workoutSchedule?`openScheduledWorkout('${t.id}')`:t.readingBookId?`openReadingHabit('${t.id}')`:isSpeakingHabit(t)?`openSpeakingHabit('${t.id}')`:`tapHabit('${t.id}')`
    const details=[t.at||t.time||'Anytime',t.workoutTemplateName,t.readingBookId&&(byId(t.readingBookId)?.name||t.readingBookName),isSpeakingHabit(t)&&(speakingTarget(t)+' min · '+(t.speakingDrill||'Speaking practice')),linkedHabitCue(t),t.product&&byId(t.product)?.name,!isDue(t,day)&&done(t,day)&&'Saved · completed'].filter(Boolean).join(' · ')
    return `<div class="habit-row unified-habit-row ${done(t)?'done':''}" data-id="${esc(t.id)}">
      <button type="button" class="habit-check-button" role="checkbox" aria-checked="${done(t)}" aria-label="Complete ${esc(t.name)}" onclick="tapHabit('${t.id}')" ${sorting?'disabled':''}><span class="habit-circle">${ico('check')}</span></button>
      <button type="button" class="habit-main-button" onclick="${attr(action)}" ${sorting?'disabled':''}><span class="habit-text"><b>${esc((t.type==='Avoid'?'Avoid · ':'')+t.name)}</b><small>${esc(details)}</small></span>${linked&&!sorting?ico('chevRight'):''}</button>
      ${sorting?`<button type="button" class="habit-drag" aria-label="Reorder ${esc(t.name)}" onpointerdown="beginHabitDrag(event,'${t.id}')" onkeydown="reorderHabitKeyboard(event,'${t.id}')"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><g fill="currentColor"><circle cx="8" cy="6" r="1.7"/><circle cx="16" cy="6" r="1.7"/><circle cx="8" cy="12" r="1.7"/><circle cx="16" cy="12" r="1.7"/><circle cx="8" cy="18" r="1.7"/><circle cx="16" cy="18" r="1.7"/></g></svg></button>`:btn(ico('more'),`habitOccurrenceMenu('${t.id}')`,'habit-more')}
    </div>`
  }).join('')+'</div>'
}

function tapHabit(id) {
  if(day>now())return toast('Future habits are planned; complete them on the actual day')
  const scheduled = S.tasks.find(t => t.id === id && t.workoutSchedule)
  if (scheduled) { toggleScheduledWorkout(id); if (!formView) render(); return }
  const value=!log()[id],sources={...(log().habitCompletionSources||{})}
  if(value)sources[id]={kind:'manual'};else delete sources[id]
  update({ [id]: value,habitCompletionSources:sources })
  const allDone = counts().n > 0 && counts().v === counts().n
  save('', allDone ? 'chimes' : 'ding')
  const el = document.querySelector(`[data-id="${id}"]`)
  if (el) el.classList.toggle('done', !!log()[id])
  setTimeout(() => { if (!formView) render() }, 180)
}
function originalNewHabit() {
  habitForm('', route === 'care' ? 'Care' : route === 'workouts' ? 'Workout' : 'Other')
}
function setHabitFormFreq(val, el) {
  const input = main.querySelector('[name=freqDays]')
  const custom = $('#customEveryWrap')
  if (val === 'custom') {
    if (custom) custom.style.display = 'flex'
    if (input) input.focus()
  } else {
    if (custom) custom.style.display = 'none'
    if (input) input.value = val
  }
  main.querySelectorAll('.hf-freq .freq-chip').forEach(b => b.classList.toggle('on', b === el))
}
function setHabitFormTime(val, el) {
  const input = main.querySelector('[name=time]')
  if (input) input.value = val
  main.querySelectorAll('.hf-time .freq-chip').forEach(b => b.classList.toggle('on', b === el))
}

function originalHabitForm(id = '', cat = 'Other', subcat = '') {
  const t = S.tasks.find(x => x.id === id) || { days: '0123456', time: 'Morning', category: cat, subcat, freq: 'daily', everyDays: 1 }
  const currentCat = id ? category(t) : cat
  const currentSub = t.subcat || (currentCat === 'Care' ? inferCareSubcat(t) : '')
  const curEvery = t.freq === 'every' && num(t.everyDays) > 1 ? Math.round(num(t.everyDays)) : 1
  const curTime = periods.includes(t.time) ? t.time : 'Morning'
  const presets = [1, 2, 3, 4, 7, 14, 30]
  const isPreset = presets.includes(curEvery)

  sheet(id ? 'Edit habit' : 'New habit',
    (currentCat !== 'Care' ? pillBtn('Schedule a workout', 'Link a template · Choose time and dates', 'workoutHabitForm()', 'dumbbell', 'purple') + pillBtn('Read a book', 'Link a saved book to your reading habit', "gHabit('', 'Focus')", 'book', 'teal') : '') +
    field('name', 'Name', t.name, 'text', 'required maxlength=100 placeholder="e.g. Shampoo, Brush teeth, Floss"') +
    `<label>When</label>
    <input type="hidden" name="time" value="${curTime}">
    <div class="care-freq-row hf-time">
      ${periods.map(w => `<button type="button" class="freq-chip ${curTime === w ? 'on' : ''}" onclick="setHabitFormTime('${w}',this)">${w}</button>`).join('')}
    </div>
    <label>How often?</label>
    <input type="hidden" name="freqDays" value="${curEvery}">
    <div class="care-freq-row hf-freq">
      ${presets.map(d => `<button type="button" class="freq-chip ${isPreset && curEvery === d ? 'on' : ''}" onclick="setHabitFormFreq('${d}',this)">${d === 1 ? 'Daily' : `Every ${d}d`}</button>`).join('')}
      <button type="button" class="freq-chip ${!isPreset ? 'on' : ''}" onclick="setHabitFormFreq('custom',this)">Custom</button>
    </div>
    <div id="customEveryWrap" class="every-wrap" style="display:${!isPreset ? 'flex' : 'none'}">
      <span>Every</span>
      <input name="customDays" type="number" min="2" max="365" step="1" value="${curEvery > 1 ? curEvery : 3}" aria-label="Custom days" oninput="main.querySelector('[name=freqDays]').value=this.value">
      <span>days</span>
    </div>
    <details class="more-fields">
      <summary>More options (area, product, reminder)</summary>
      <div class="more-fields-body">
        ${field('category', 'Section', currentCat, categories)}
        ${currentCat === 'Care' ? field('subcat', 'Care area', currentSub || 'Skincare', CARE_AREAS.map(a => a.key)) : ''}
        ${choose('product', 'Linked product', items('Product'), t.product)}
        ${field('at', 'Reminder time', t.at || t.remind, 'time')}
        ${field('type', 'Habit type', t.type || 'Build', ['Build', 'Avoid'])}
      </div>
    </details>` +
    (id ? `<div class="btn-row" style="justify-content:center;margin-top:10px">${btn('Stop tracking', `stopHabit('${id}')`, 'btn-soft danger')}</div>` : ''),
    x => {
      const every = Math.max(1, Math.min(365, Math.round(num(x.freqDays) || 1)))
      if (id) t.end = day
      const key = uid()
      S.tasks.push({
        id: key,
        name: x.name.trim(),
        chain: t.chain || id || key,
        category: x.category || currentCat,
        area: (x.category || currentCat) === 'Care' ? 'Care' : 'Growth',
        subcat: (x.category || currentCat) === 'Care' ? (x.subcat || currentSub || 'Skincare') : '',
        type: x.type || t.type || 'Build',
        time: x.time || curTime,
        at: x.at || '',
        remind: x.at || '',
        product: x.product || '',
        freq: every > 1 ? 'every' : 'daily',
        everyDays: every > 1 ? every : '',
        days: '0123456',
        from: every > 1 ? day : (id ? (t.from || day) : day)
      })
      if (id) for (const d of Object.keys(S.days)) if (d >= day && log(d)[id]) log(d)[key] = true
      finish(every > 1 ? `Every ${every} days` : 'Saved')
    }
  )
}
function legacyStopHabit(id) {
  S.tasks.find(t => t.id === id).end = day
  finish('Habit removed')
}

/* Sub-Pages: Care, Workout, Habits, Heatmap */
function legacyShowHeat(cat) { historyCategory = cat; navigate('heat') }

function legacyHeatCard(cat = 'All', showTraining = false) {
  const ds = monthDays(day)
  const label = date(day).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  return `<div class="card">
    <div class="row">
      <h2>${esc(label)}</h2>
      <div class="row" style="gap:6px">
        ${btn(ico('chevLeft'), "day=add(monthDays(day)[0],-1);render()", 'icon-pill')}
        ${btn(ico('chevRight'), "day=add(monthDays(day).at(-1),1);render()", 'icon-pill')}
      </div>
    </div>
    <div class="heat-head">${[...'MTWTFSS'].map(c => `<span>${c}</span>`).join('')}</div>
    <div class="heat">
      ${'<span class="blank"></span>'.repeat((date(ds[0]).getDay() + 6) % 7)}
      ${ds.map(d => {
        const a = cat === 'All' ? score(d) : counts(d, cat)
        const st = log(d).status
        const cls = [
          d === day ? 'picked' : '',
          a.n && a.p === 100 ? 'hit' : a.v > 0 ? 'some' : st === 'Rest' ? 'rest' : d < now() && a.n ? 'miss' : ''
        ].join(' ')
        const badge = showTraining && st ? `<small>${({ Completed: '✓', Partial: '½', Rest: 'R', Skipped: '×', Planned: 'P' })[st] || ''}</small>` : ''
        return btn(`${date(d).getDate()}${badge}`, `day='${d}';render()`, cls)
      }).join('')}
    </div>
    <div class="heat-legend">
      <span><i style="background:var(--teal)"></i>Complete</span>
      <span><i style="background:#cdeee7"></i>Partial</span>
      <span><i style="background:var(--coral-soft)"></i>Missed</span>
      <span><i style="background:var(--purple-soft)"></i>Rest</span>
    </div>
  </div>`
}

function legacyHeatPage() {
  const a = historyCategory === 'All' ? counts() : counts(day, historyCategory)
  const st = streak(historyCategory)
  return `${subTop(historyCategory === 'All' ? 'Consistency' : historyCategory + ' progress', btn(ico('plus'), 'newHabit()', 'top-add'))}
    ${segmented(['All', 'Care', 'Workout', 'Focus', 'Speak'], ['All', 'Care', 'Workout', 'Focus', 'Speak'].indexOf(historyCategory), i => `historyCategory='${['All', 'Care', 'Workout', 'Focus', 'Speak'][i]}';render()`)}
    <div class="card">
      <div class="row">
        <div>
          <h2 style="font-size:28px;letter-spacing:-.04em">${st} day streak</h2>
          <small>Scheduled habits completed consecutively</small>
        </div>
        <span class="pill-badge orange">${ico('flame')}</span>
      </div>
    </div>
    ${heatCard(historyCategory, historyCategory === 'All' || historyCategory === 'Workout')}
    <div class="sec-head"><h2>${fmt(day)} · ${a.v}/${a.n}</h2>${btn('＋ Add', 'newHabit()', 'link-btn')}</div>
    <div class="list-card">${taskRows(dayTasks(day, historyCategory))}</div>`
}

/* Self-care Multi-Select Area Builder (Skin, Hair, Oral, Body, Grooming) */
const CARE_AREAS = [
  { key: 'Skincare', short: 'Skin', icon: 'leaf', color: 'green', defaultDays: 1, placeholder: 'e.g. Cleanser, Sunscreen', chips: ['Cleanser', 'Moisturizer', 'Sunscreen', 'Toner', 'Serum'] },
  { key: 'Haircare', short: 'Hair', icon: 'hair', color: 'blue', defaultDays: 3, placeholder: 'e.g. Shampoo, Hair oil', chips: ['Shampoo', 'Conditioner', 'Hair oil', 'Scalp massage', 'Hair mask'] },
  { key: 'Oral hygiene', short: 'Oral', icon: 'tooth', color: 'teal', defaultDays: 1, placeholder: 'e.g. Floss, Mouthwash', chips: ['Brush morning', 'Brush before bed', 'Floss', 'Mouthwash'] },
  { key: 'Body care', short: 'Body', icon: 'body', color: 'orange', defaultDays: 1, placeholder: 'e.g. Body lotion, Deodorant', chips: ['Take a bath', 'Body lotion', 'Deodorant', 'Body scrub'] },
  { key: 'Grooming', short: 'Grooming', icon: 'groom', color: 'purple', defaultDays: 7, placeholder: 'e.g. Trim beard, Cut nails', chips: ['Shave / trim beard', 'Trim nails', 'Haircut', 'Eyebrows'] }
]
const CARE_FREQ_PRESETS = [
  { d: 1, label: 'Daily' },
  { d: 2, label: '2d' },
  { d: 3, label: '3d' },
  { d: 4, label: '4d' },
  { d: 7, label: '7d' },
  { d: 14, label: '14d' },
  { d: 30, label: '30d' }
]
const careMeta = key => CARE_AREAS.find(a => a.key === key) || CARE_AREAS[0]
let careFilter = 'All'
let careWhen = {}
let careEvery = {}

function getCareEvery(key) {
  return careEvery[key] ?? careMeta(key).defaultDays ?? 1
}
function setCareEvery(key, days) {
  const n = Math.max(1, Math.min(90, Math.round(num(days) || 1)))
  careEvery[key] = n
  render()
}

function inferCareSubcat(t) {
  if (t.subcat && CARE_AREAS.some(a => a.key === t.subcat)) return t.subcat
  const n = (t.name || '').toLowerCase()
  if (/hair|shampoo|condition|scalp|comb/.test(n)) return 'Haircare'
  if (/brush|teeth|floss|mouth|oral|tongue/.test(n)) return 'Oral hygiene'
  if (/bath|shower|soap|lotion|deo|body|perfume/.test(n)) return 'Body care'
  if (/shav|beard|nail|trim|haircut|groom|brow/.test(n)) return 'Grooming'
  return 'Skincare'
}
function selectedCareAreas() {
  return Array.isArray(S.careAreas) ? S.careAreas : []
}
function toggleCareArea(key) {
  const set = new Set(selectedCareAreas())
  if (set.has(key)) set.delete(key); else set.add(key)
  S.careAreas = [...set]
  save('')
  render()
}
function setCareWhen(key, when) {
  careWhen[key] = when
  render()
}
function addCareStep(key, raw, whenOverride, daysOverride) {
  const parts = String(raw || '').split(/,|\n/).map(s => s.trim()).filter(Boolean)
  if (!parts.length) return toast('Type a care step first')
  const when = whenOverride || careWhen[key] || 'Morning'
  const every = Math.max(1, Math.min(90, Math.round(num(daysOverride ?? getCareEvery(key)) || 1)))
  let added = 0
  for (const name of parts) {
    if (S.tasks.some(t => !t.end && t.name.toLowerCase() === name.toLowerCase() && t.time === when)) continue
    S.tasks.push({
      id: uid(),
      name,
      category: 'Care',
      subcat: key,
      area: 'Care',
      time: when,
      freq: every > 1 ? 'every' : 'daily',
      everyDays: every > 1 ? every : '',
      days: '0123456',
      from: day
    })
    added++
  }
  const fTxt = every > 1 ? `every ${every} days` : 'daily'
  save(added ? `Added (${when}, ${fTxt})` : 'Already in your routine')
  render()
}
function submitCareInput(e, key) {
  e.preventDefault()
  const input = e.target.querySelector('input')
  if (!input) return
  addCareStep(key, input.value)
}
function careTaskRows(list) {
  if (!list.length) return `<div class="empty">No habits here yet. Select an area above to add some.</div>`
  return list.map(t => {
    const m = careMeta(inferCareSubcat(t))
    return `<div class="habit-row ${done(t) ? 'done' : ''}" data-id="${t.id}">
      ${btn(`<span class="habit-circle">${ico('check')}</span><span class="habit-text"><b>${esc((t.type === 'Avoid' ? 'Avoid · ' : '') + t.name)}</b><small>${esc([t.at || t.time || 'Anytime', t.freq === 'every' && num(t.everyDays) > 1 ? `Every ${Math.round(num(t.everyDays))} days` : '', t.product && byId(t.product)?.name].filter(Boolean).join(' · '))}</small></span>`, `tapHabit('${t.id}')`, 'habit-toggle')}
      <span class="care-row-meta">
        <span class="tag ${m.color}">${esc(m.short)}</span>
        ${btn(ico('more'), `habitForm('${t.id}')`, 'habit-more')}
      </span>
    </div>`
  }).join('')
}

function careSection() {
  const prod = items('Product')
  const activeAreas = selectedCareAreas()
  const allCare = dayTasks(day, 'Care')
  const doneAll = allCare.filter(t => done(t)).length
  const pctAll = allCare.length ? Math.round(doneAll / allCare.length * 100) : 0
  const filtered = careFilter === 'All' ? allCare : allCare.filter(t => inferCareSubcat(t) === careFilter)

  const selector = `<div class="sec-head first"><h2>Build your care</h2><small style="color:var(--ink-3)">Select 1 or more</small></div>
    <div class="care-types">
      ${CARE_AREAS.map(a => btn(`
        <span class="pill-badge ${a.color}">${ico(a.icon)}</span>
        <b>${esc(a.key)}</b>
        <span class="type-check">${ico('check')}</span>
      `, `toggleCareArea('${a.key}')`, 'type-card ' + (activeAreas.includes(a.key) ? 'on' : ''))).join('')}
    </div>`

  const builders = activeAreas.map(key => {
    const a = careMeta(key)
    const when = careWhen[key] || 'Morning'
    const every = getCareEvery(key)
    return `<div class="plan-add-card">
      <div class="plan-add-head">
        <span class="pill-badge ${a.color}" style="width:28px;height:28px">${ico(a.icon)}</span>
        <b>${esc(a.key)}</b>
        <div class="care-when-toggle">
          ${btn('Morning', `setCareWhen('${a.key}','Morning')`, when === 'Morning' ? 'on' : '')}
          ${btn('Night', `setCareWhen('${a.key}','Night')`, when === 'Night' ? 'on' : '')}
        </div>
      </div>
      <form class="plan-add-form" onsubmit="submitCareInput(event,'${a.key}')">
        <input type="text" placeholder="${esc(a.placeholder)}" aria-label="${esc(a.key)} step">
        <button type="submit">＋ Add</button>
      </form>
      <div class="care-freq-row">
        <small>Every:</small>
        ${CARE_FREQ_PRESETS.map(p => btn(p.label, `setCareEvery('${a.key}',${p.d})`, 'freq-chip ' + (every === p.d ? 'on' : ''))).join('')}
        <input class="freq-inline-num" type="number" min="1" max="90" value="${every}" aria-label="Custom days" onchange="setCareEvery('${a.key}',this.value)">
        <small>d</small>
      </div>
      <div class="plan-suggestions">
        ${a.chips.map(ch => btn('+ ' + ch, `addCareStep('${a.key}','${ch}')`, 'plan-chip')).join('')}
      </div>
    </div>`
  }).join('')

  const banner = allCare.length && doneAll === allCare.length
    ? `<div class="plan-done-banner">
        <span class="pill-badge">${ico('check')}</span>
        <div><b>Self-care complete!</b><small>All ${allCare.length} care step${allCare.length === 1 ? '' : 's'} done today.</small></div>
      </div>`
    : ''

  const filterBar = `<div class="filter-strip">
    ${btn(`All (${allCare.length})`, `careFilter='All';render()`, 'filter-chip ' + (careFilter === 'All' ? 'on' : ''))}
    ${CARE_AREAS.map(a => {
      const cnt = allCare.filter(t => inferCareSubcat(t) === a.key).length
      return btn(cnt ? `${a.short} (${cnt})` : a.short, `careFilter='${a.key}';render()`, 'filter-chip ' + (careFilter === a.key ? 'on' : ''))
    }).join('')}
  </div>`

  const routineHtml = ['Morning', 'Night'].map(time => {
    const list = filtered.filter(t => time === 'Morning' ? t.time !== 'Night' : t.time === 'Night')
    const dCount = list.filter(t => done(t)).length
    return `<div class="sec-head"><h2>${time} routine</h2><div class="row" style="gap:8px">${list.length ? `<small style="color:var(--ink-3)">${dCount}/${list.length}</small>` : ''}${btn('＋ Add', `habitForm('','Care','${careFilter !== 'All' ? careFilter : 'Skincare'}')`, 'link-btn')}</div></div>
      <div class="list-card">${careTaskRows(list)}</div>`
  }).join('')

  const progressFoot = allCare.length
    ? `<div class="card" style="padding:13px 16px"><div class="row" style="margin-bottom:8px"><b style="font-size:13.5px">Today’s self-care</b><small style="font-weight:650;color:var(--ink-2)">${doneAll} of ${allCare.length} · ${pctAll}%</small></div><div class="progress-bar green"><i style="width:${pctAll}%"></i></div></div>`
    : ''

  const upcomingCare = S.tasks
    .filter(t => (!t.end || t.end > day) && category(t) === 'Care' && t.freq === 'every' && num(t.everyDays) > 1 && !isDue(t, day))
    .filter(t => careFilter === 'All' || inferCareSubcat(t) === careFilter)
    .sort((a, b) => (nextDueInfo(a, day)?.daysLeft ?? 999) - (nextDueInfo(b, day)?.daysLeft ?? 999))

  const upcomingHtml = upcomingCare.length
    ? `<div class="sec-head"><h2>Upcoming &amp; periodic</h2><small style="color:var(--ink-3)">Not due today</small></div>
      <div class="list-card">
        ${upcomingCare.map(t => {
          const m = careMeta(inferCareSubcat(t))
          const info = nextDueInfo(t, day)
          const last = lastDoneDate(t)
          return `<div class="upcoming-row">
            <span class="pill-badge ${m.color}" style="width:36px;height:36px">${ico(m.icon)}</span>
            <div class="upcoming-body">
              <b>${esc(t.name)}</b>
              <small>${esc([`Every ${Math.round(num(t.everyDays))} days`, last && 'Last ' + last, t.product && byId(t.product)?.name].filter(Boolean).join(' · '))}</small>
            </div>
            <span class="tag ${m.color}">${esc(info?.label || '')}</span>
            ${btn('Done', `markPeriodicDoneEarly('${t.id}')`, 'btn-soft neutral')}
            ${btn(ico('more'), `habitForm('${t.id}')`, 'habit-more')}
          </div>`
        }).join('')}
      </div>`
    : ''

  const currentProducts = `<div class="sec-head"><h2>Currently using</h2>${btn('＋ Add', "productForm('','care')", 'link-btn')}</div>
    <div class="list-card">
      ${prod.length
        ? prod.map(t => {
            const qty = formatQty(t)
            const stars = starText(t.Rating)
            return `<div class="product-item">
              <div class="row">
                ${productThumb(t)}
                <button type="button" class="row-body" style="flex:1" onclick="productDetail('${t.id}','care')">
                  <b>${esc(t.name)}</b>
                  <small>${esc([productType(t), qty, t.Price && moneyFmt(t.Price), stars].filter(Boolean).join(' · '))}</small>
                </button>
                ${btn(t.locked ? '✓ Using' : 'Lock', `byId('${t.id}').locked=!byId('${t.id}').locked;save('');render()`, 'btn-soft ' + (t.locked ? 'on' : 'neutral'))}
              </div>
            </div>`
          }).join('')
        : `<div class="empty">Add skincare, haircare, or grooming products you use.</div>`}
    </div>`

  const shelfLink = `<div class="list-card">
    ${listRow('Build a full care plan', 'Weekly, monthly, or ongoing across all 5 areas', 'carePlanBuilder()', `<span class="pill-badge teal">${ico('plus')}</span>`)}
    ${listRow('Product shelf', `${prod.length} product${prod.length === 1 ? '' : 's'} · Grouped by type, ratings & reviews`, 'products()', `<span class="pill-badge orange">${ico('leaf')}</span>`)}
  </div>`

  return `${selector}${builders}${banner}${filterBar}${routineHtml}${progressFoot}${upcomingHtml}${currentProducts}${shelfLink}`
}

/* Complete Multi-Area Care Plan Builder (Week / Month / Ongoing) */
const CARE_PLAN_TEMPLATES = [
  {
    area: 'Skincare', items: [
      { name: 'Cleanser', time: 'Morning', every: 1 },
      { name: 'Moisturizer', time: 'Morning', every: 1 },
      { name: 'Sunscreen', time: 'Morning', every: 1 },
      { name: 'Night cleanser', time: 'Night', every: 1 },
      { name: 'Night moisturizer', time: 'Night', every: 1 },
      { name: 'Serum', time: 'Night', every: 2 }
    ]
  },
  {
    area: 'Haircare', items: [
      { name: 'Shampoo', time: 'Morning', every: 3 },
      { name: 'Conditioner', time: 'Morning', every: 3 },
      { name: 'Hair oil', time: 'Night', every: 2 },
      { name: 'Scalp massage', time: 'Night', every: 1 },
      { name: 'Hair mask', time: 'Morning', every: 7 }
    ]
  },
  {
    area: 'Oral hygiene', items: [
      { name: 'Brush morning', time: 'Morning', every: 1 },
      { name: 'Brush before bed', time: 'Night', every: 1 },
      { name: 'Floss', time: 'Night', every: 1 },
      { name: 'Mouthwash', time: 'Night', every: 1 }
    ]
  },
  {
    area: 'Body care', items: [
      { name: 'Take a bath', time: 'Morning', every: 1 },
      { name: 'Body lotion', time: 'Morning', every: 1 },
      { name: 'Deodorant', time: 'Morning', every: 1 },
      { name: 'Body scrub', time: 'Morning', every: 7 }
    ]
  },
  {
    area: 'Grooming', items: [
      { name: 'Shave / trim beard', time: 'Morning', every: 4 },
      { name: 'Trim nails', time: 'Morning', every: 7 },
      { name: 'Eyebrows cleanup', time: 'Morning', every: 14 },
      { name: 'Haircut', time: 'Morning', every: 30 }
    ]
  }
]
const PLAN_DUR_OPTIONS = [
  { key: '0', label: 'Ongoing' },
  { key: '7', label: 'Next week' },
  { key: '14', label: 'Next 2 weeks' },
  { key: '30', label: 'Next month' }
]
const PB_FREQ_OPTS = [1, 2, 3, 4, 5, 7, 14, 30]
let pbDur = '0'
let pbStart = ''
let pbAddingArea = ''

function getPbStart() {
  return pbStart || day
}
function setPbStart(val, el) {
  pbStart = val
  const dateEl = main.querySelector('[name=planStart]')
  if (dateEl) dateEl.value = getPbStart()
  main.querySelectorAll('.start-strip .filter-chip').forEach(b => b.classList.toggle('on', b === el))
  updatePbDurPreview()
}
function onPbStartDate(val) {
  if (!val) return
  pbStart = val
  main.querySelectorAll('.start-strip .filter-chip').forEach(b => {
    const mode = b.dataset.mode
    b.classList.toggle('on', (mode === 'today' && val === now()) || (mode === 'tomorrow' && val === add(now(), 1)))
  })
  updatePbDurPreview()
}

function getCareTemplates() {
  if (!Array.isArray(S.careTemplates) || !S.careTemplates.length) {
    S.careTemplates = structuredClone(CARE_PLAN_TEMPLATES)
  }
  return S.careTemplates
}
function snapshotPbDraft() {
  const form = $('#carePlanForm')
  if (!form) return null
  const fd = Object.fromEntries(new FormData(form))
  const map = new Map()
  for (const k of Object.keys(fd)) {
    if (!k.startsWith('name_')) continue
    const i = k.slice(5)
    map.set(fd['area_' + i] + '::' + fd[k], {
      on: !!fd['on_' + i],
      time: fd['time_' + i],
      every: fd['every_' + i],
      custom: fd['custom_' + i]
    })
  }
  return map
}
function togglePbAddArea(area) {
  const snap = snapshotPbDraft()
  pbAddingArea = pbAddingArea === area ? '' : area
  carePlanBuilder(snap)
  if (pbAddingArea) $('#pbNewName')?.focus()
}
function addPbTemplateItem(area) {
  const nameEl = $('#pbNewName')
  const name = nameEl?.value.trim()
  if (!name) return toast('Enter a habit name')
  const time = $('#pbNewTime')?.value || 'Morning'
  const rawFreq = $('#pbNewFreq')?.value || '1'
  const every = Math.max(1, Math.min(365, Math.round(num(rawFreq === 'custom' ? $('#pbNewCustom')?.value : rawFreq) || 1)))
  const list = getCareTemplates()
  const grp = list.find(g => g.area === area)
  if (!grp) return
  if (grp.items.some(x => x.name.toLowerCase() === name.toLowerCase())) return toast('Already in this list')
  const snap = snapshotPbDraft() || new Map()
  grp.items.push({ name, time, every })
  snap.set(area + '::' + name, { on: true, time, every: PB_FREQ_OPTS.includes(every) ? String(every) : 'custom', custom: String(every) })
  pbAddingArea = ''
  save(`Added ${name}`)
  carePlanBuilder(snap)
}
function removePbTemplateItem(area, name) {
  const snap = snapshotPbDraft()
  const grp = getCareTemplates().find(g => g.area === area)
  if (!grp) return
  grp.items = grp.items.filter(x => x.name !== name)
  save(`Removed ${name}`)
  carePlanBuilder(snap)
}
function resetCareTemplates() {
  if (!confirm('Restore the default care plan lists?')) return
  S.careTemplates = structuredClone(CARE_PLAN_TEMPLATES)
  save('Defaults restored')
  carePlanBuilder()
}

function updatePbDurPreview() {
  const box = $('#pbDurPreview')
  if (!box) return
  const start = main.querySelector('[name=planStart]')?.value || getPbStart()
  const mode = main.querySelector('[name=planDur]')?.value || '0'
  let days = 0
  if (mode === 'custom') {
    const n = Math.max(1, Math.round(num(main.querySelector('[name=durNum]')?.value) || 1))
    const unit = main.querySelector('[name=durUnit]')?.value || 'days'
    days = unit === 'weeks' ? n * 7 : unit === 'months' ? n * 30 : n
  } else {
    days = Math.round(num(mode))
  }
  box.textContent = days > 0
    ? `${fmt(start)} – ${fmt(add(start, days - 1))} (${days} days)`
    : `Starts ${fmt(start)} · Runs until you stop it.`
}

function setPbDur(val, el) {
  pbDur = val
  const input = main.querySelector('[name=planDur]')
  if (input) input.value = val
  const custom = $('#pbDurCustom')
  if (custom) custom.style.display = val === 'custom' ? 'flex' : 'none'
  main.querySelectorAll('.dur-strip .filter-chip').forEach(b => b.classList.toggle('on', b === el))
  if (val === 'custom') custom?.querySelector('input')?.focus()
  updatePbDurPreview()
}
function updatePbCount() {
  const n = main.querySelectorAll('#carePlanForm input[type=checkbox]:checked').length
  const b = $('#pbSubmitBtn')
  if (b) b.textContent = n ? `Create plan · ${n} habit${n === 1 ? '' : 's'}` : 'Select habits to add'
}
function togglePbCustom(i, val) {
  const box = $('#pbCustom_' + i)
  if (!box) return
  box.style.display = val === 'custom' ? 'inline-flex' : 'none'
  if (val === 'custom') box.querySelector('input')?.focus()
}

function carePlanBuilder(draftSnap = null) {
  const activeNames = new Set(S.tasks.filter(t => !t.end || t.end > day).sort(compareHabitOrder).map(t => t.name.toLowerCase()))
  const durs = [...PLAN_DUR_OPTIONS]
  const jan19 = '2027-01-19'
  if (day < jan19) durs.push({ key: String(spanDays(day, jan19) + 1), label: 'Until Jan 19' })
  durs.push({ key: 'custom', label: 'Custom…' })
  if (!durs.some(o => o.key === pbDur)) pbDur = '0'

  let idx = 0
  const groupsHtml = getCareTemplates().map(g => {
    const m = careMeta(g.area)
    const addingHere = pbAddingArea === g.area
    return `<div class="plan-builder-group">
      <div class="plan-builder-head">
        <span class="pill-badge ${m.color}" style="width:30px;height:30px">${ico(m.icon)}</span>
        <b>${esc(g.area)}</b>
        <span class="tag ${m.color}">${g.items.length}</span>
        <button type="button" class="pb-head-add" aria-label="Add to ${esc(g.area)}" onclick="togglePbAddArea('${g.area}')">＋</button>
      </div>
      ${g.items.length ? g.items.map(it => {
        const i = idx++
        const already = activeNames.has(it.name.toLowerCase())
        const saved = draftSnap?.get(g.area + '::' + it.name)
        const checked = saved ? saved.on : !already
        const selTime = saved?.time || it.time
        const isPreset = PB_FREQ_OPTS.includes(it.every)
        const selEvery = saved ? saved.every : (isPreset ? String(it.every) : 'custom')
        const customVal = saved?.custom || it.every
        return `<div class="pb-row">
          <label class="pb-check">
            <input type="checkbox" name="on_${i}" ${checked ? 'checked' : ''} onchange="updatePbCount()">
            <span>${esc(it.name)}${already ? ' <span class="tag green" style="margin-left:4px">Active</span>' : ''}</span>
          </label>
          <div class="pb-controls">
            <select name="time_${i}" aria-label="Time of day">
              <option ${selTime === 'Morning' ? 'selected' : ''}>Morning</option>
              <option ${selTime === 'Night' ? 'selected' : ''}>Night</option>
            </select>
            <select name="every_${i}" aria-label="Frequency" onchange="togglePbCustom(${i},this.value)">
              ${PB_FREQ_OPTS.map(d => `<option value="${d}" ${selEvery === String(d) ? 'selected' : ''}>${d === 1 ? 'Daily' : `Every ${d}d`}</option>`).join('')}
              <option value="custom" ${selEvery === 'custom' ? 'selected' : ''}>Custom…</option>
            </select>
            <span id="pbCustom_${i}" style="display:${selEvery === 'custom' ? 'inline-flex' : 'none'};align-items:center;gap:4px">
              <input class="freq-inline-num" name="custom_${i}" type="number" min="1" max="365" step="1" value="${esc(customVal)}" aria-label="Custom days">
              <small style="margin:0">d</small>
            </span>
            <button type="button" class="pb-del" aria-label="Delete ${esc(it.name)}" onclick="removePbTemplateItem('${g.area}','${esc(it.name).replaceAll("'", '&#39;')}')">×</button>
          </div>
          <input type="hidden" name="name_${i}" value="${esc(it.name)}">
          <input type="hidden" name="area_${i}" value="${esc(g.area)}">
        </div>`
      }).join('') : `<div class="empty" style="padding:14px">No items yet. Tap ＋ above to add one.</div>`}
      ${addingHere ? `<div class="pb-add-row">
        <input id="pbNewName" type="text" placeholder="New ${esc(g.area.toLowerCase())} habit…" aria-label="New habit name" onkeydown="if(event.key==='Enter'){event.preventDefault();addPbTemplateItem('${g.area}')}">
        <select id="pbNewTime" aria-label="Time of day"><option>Morning</option><option>Night</option></select>
        <select id="pbNewFreq" aria-label="Frequency" onchange="const c=$('#pbNewCustomWrap');if(c)c.style.display=this.value==='custom'?'inline-flex':'none'">
          ${PB_FREQ_OPTS.map(d => `<option value="${d}">${d === 1 ? 'Daily' : `Every ${d}d`}</option>`).join('')}
          <option value="custom">Custom…</option>
        </select>
        <span id="pbNewCustomWrap" style="display:none;align-items:center;gap:4px">
          <input id="pbNewCustom" class="freq-inline-num" type="number" min="1" max="365" step="1" value="5" aria-label="Custom days">
          <small style="margin:0">d</small>
        </span>
        <button type="button" onclick="addPbTemplateItem('${g.area}')">Add</button>
      </div>` : ''}
    </div>`
  }).join('')

  formView = { title: 'Build care plan', backAction: "navigate('care')" }
  main.innerHTML = `${subTop('Build care plan', '', "navigate('care')")}
    <div class="page-head">
      <h1>Care plan</h1>
      <small>Pick your duration, adjust frequencies, and build your whole self-care routine at once.</small>
    </div>
    <form id="carePlanForm">
      <div class="card dur-card" style="padding:14px 16px">
        <b style="font-size:14px;display:block;margin-bottom:4px">Starts on</b>
        <div class="dur-strip start-strip" style="margin-bottom:12px;align-items:center">
          <button type="button" data-mode="today" class="filter-chip ${getPbStart() === now() ? 'on' : ''}" onclick="setPbStart('${now()}',this)">Today</button>
          <button type="button" data-mode="tomorrow" class="filter-chip ${getPbStart() === add(now(), 1) ? 'on' : ''}" onclick="setPbStart('${add(now(), 1)}',this)">Tomorrow</button>
          <input name="planStart" type="date" value="${getPbStart()}" aria-label="Start date" style="width:auto;margin:0;padding:6px 10px;border-radius:999px;font-size:13px" onchange="onPbStartDate(this.value)">
        </div>
        <b style="font-size:14px;display:block;margin-bottom:4px">Plan duration</b>
        <input type="hidden" name="planDur" value="${pbDur}">
        <div class="dur-strip">
          ${durs.map(o => `<button type="button" class="filter-chip ${pbDur === o.key ? 'on' : ''}" onclick="setPbDur('${o.key}',this)">${o.label}</button>`).join('')}
        </div>
        <div id="pbDurCustom" class="every-wrap" style="display:${pbDur === 'custom' ? 'flex' : 'none'};margin:0 0 8px">
          <span>For next</span>
          <input name="durNum" type="number" min="1" max="365" step="1" value="10" aria-label="Duration number" oninput="updatePbDurPreview()">
          <select name="durUnit" aria-label="Duration unit" style="width:auto;margin:0;padding:8px 10px;background:#fff" onchange="updatePbDurPreview()">
            <option value="days">days</option>
            <option value="weeks">weeks</option>
            <option value="months">months</option>
          </select>
        </div>
        <small id="pbDurPreview">Runs continuously until you stop it.</small>
      </div>
      ${groupsHtml}
      <button type="submit" id="pbSubmitBtn" class="btn-primary" style="margin-bottom:8px">Create plan</button>
      <div style="text-align:center;margin-bottom:14px">${btn('Reset default lists', 'resetCareTemplates()', 'link-btn')}</div>
    </form>`

  updatePbCount()
  updatePbDurPreview()
  main.querySelector('#carePlanForm').onsubmit = e => {
    e.preventDefault()
    const x = Object.fromEntries(new FormData(e.target))
    const startDate = x.planStart || getPbStart()
    let dur = 0
    if (x.planDur === 'custom') {
      const n = Math.max(1, Math.min(365, Math.round(num(x.durNum) || 1)))
      const unit = x.durUnit || 'days'
      dur = unit === 'weeks' ? n * 7 : unit === 'months' ? n * 30 : n
    } else {
      dur = Math.round(num(x.planDur))
    }
    const endDate = dur > 0 ? add(startDate, dur) : ''
    let added = 0
    for (let i = 0; i < idx; i++) {
      if (!x['on_' + i]) continue
      const rawEvery = x['every_' + i] === 'custom' ? x['custom_' + i] : x['every_' + i]
      const every = Math.max(1, Math.min(365, Math.round(num(rawEvery) || 1)))
      S.tasks.push({
        id: uid(),
        name: x['name_' + i],
        category: 'Care',
        subcat: x['area_' + i],
        area: 'Care',
        time: x['time_' + i] || 'Morning',
        freq: every > 1 ? 'every' : 'daily',
        everyDays: every > 1 ? every : '',
        days: '0123456',
        from: startDate,
        end: endDate || undefined
      })
      added++
    }
    if (!added) return toast('Select at least one habit')
    const label = dur > 0 ? `${dur}-day care plan created` : 'Care plan created'
    pbStart = ''
    save(`${label} · Starts ${fmt(startDate)} (${added} habits)`, 'chimes')
    navigate('care')
  }
  window.scrollTo(0, 0)
}

function carePage() {
  return `${subTop('Self-care', btn(ico('plus'), 'carePlanBuilder()', 'top-add'))}
    <div class="page-head"><h1>Self-care</h1><small>Skin, hair, oral, body &amp; grooming — all in one place.</small></div>
    ${careSection()}`
}

function exampleWorkout() {
  const names = ['50 pseudo push-ups', '50 squats', '2 km run', 'Evening walk']
  sheet('Workout habits',
    `<p class="subtle-note" style="margin-top:0">Edit any name, time, or repeat days after adding.</p>` +
    names.map((n, i) => checkOpt('ex' + i, n, true)).join(''),
    x => {
      for (const [i, name] of names.entries()) {
        if (x['ex' + i] && !S.tasks.some(t => t.name === name && !t.end)) {
          S.tasks.push({ id: uid(), name, category: 'Workout', area: 'Growth', time: 'Evening', days: '0123456', from: day })
        }
      }
      finish('Workout habits added')
    }, 'Add selected'
  )
}

/* Today's Flexible Workout Plan Builder */
const PLAN_TYPES = [
  { key: 'Running', label: 'Running', icon: 'runner', color: 'coral', placeholder: 'e.g. 2 km run, evening walk', chips: ['2 km run', '5 km run', 'Evening walk', 'Sprints'] },
  { key: 'Home workout', label: 'Home workout', icon: 'body', color: 'green', placeholder: 'e.g. 20 min full body, plank', chips: ['20 min full body', '3 min plank', '50 squats', 'Mobility'] },
  { key: 'Gym', label: 'Gym', icon: 'dumbbell', color: 'purple', placeholder: 'e.g. Bench press 3×10, lat pulldown', chips: ['Push day', 'Pull day', 'Leg day', 'Bench press'] },
  { key: 'Calisthenics', label: 'Calisthenics', icon: 'heartPulse', color: 'teal', placeholder: 'e.g. 50 push-ups, 50 sit-ups', chips: ['50 push-ups', '50 sit-ups', '50 squats', 'Pull-ups'] }
]
const planMeta = key => PLAN_TYPES.find(t => t.key === key) || PLAN_TYPES[0]
const planTypes = (d = day) => Array.isArray(log(d).planTypes) ? log(d).planTypes : []
const planItems = (d = day) => Array.isArray(log(d).planItems) ? log(d).planItems : []

function syncPlanStatus() {
  const itemsList = planItems()
  const manualSessions = log().sessions || []
  if (manualSessions.length) return
  if (!itemsList.length) {
    if (log().planAutoStatus) update({ status: '', planAutoStatus: false })
    return
  }
  const doneCount = itemsList.filter(x => x.done).length
  const nextStatus = doneCount === itemsList.length ? 'Completed' : doneCount > 0 ? 'Partial' : ''
  update({ status: nextStatus, planAutoStatus: true })
}
function togglePlanType(key) {
  const set = new Set(planTypes())
  if (set.has(key)) set.delete(key); else set.add(key)
  update({ planTypes: [...set] })
  save('')
  render()
}
function addPlanText(key, raw) {
  const parts = String(raw || '').split(/,|\n/).map(s => s.trim()).filter(Boolean)
  if (!parts.length) return toast('Type a workout task first')
  const list = planItems().slice()
  for (const text of parts) list.push({ id: uid(), type: key, text, done: false })
  const types = new Set(planTypes())
  types.add(key)
  update({ planTypes: [...types], planItems: list })
  syncPlanStatus()
  save(parts.length > 1 ? `Added ${parts.length} tasks` : `Added to ${key}`)
  render()
}
function submitPlanInput(e, key) {
  e.preventDefault()
  const input = e.target.querySelector('input')
  if (!input) return
  addPlanText(key, input.value)
}
function togglePlanItem(id) {
  if(day>now())return toast('Future plans can be edited, but not marked complete early')
  const list = planItems().map(x => x.id === id ? { ...x, done: !x.done } : x)
  update({ planItems: list })
  syncPlanStatus()
  const left = list.filter(x => !x.done).length
  const justDone = list.find(x => x.id === id)?.done
  if (justDone && left === 0) save('Today’s plan done!', 'chimes')
  else if (justDone) save(`${left} more task${left === 1 ? '' : 's'} left`, 'ding')
  else save('', 'ding')
  const el = document.querySelector(`[data-plan-id="${id}"]`)
  if (el) el.classList.toggle('done', !!justDone)
  setTimeout(() => { if (!formView) render() }, 180)
}
function removePlanItem(id) {
  const list = planItems().filter(x => x.id !== id)
  update({ planItems: list })
  syncPlanStatus()
  save('Removed')
  render()
}

function saveCurrentPlanAsSplit() {
  const list = planItems()
  if (!list.length) return toast('Add tasks to today’s plan first')
  const name = (list.length === 1 ? list[0].text : [...new Set(list.map(x => x.type))].join(' + '))
  sheet('Save as split',
    field('name', 'Split name', name, 'text', 'required maxlength=60 placeholder="e.g. Morning Run + Push-ups"') +
    `<small>${list.length} task${list.length === 1 ? '' : 's'}: ${esc(list.map(x => x.text).join(', '))}</small>`,
    x => {
      S.items.unshift({
        id: uid(),
        kind: 'WorkoutSplit',
        name: x.name.trim(),
        items: list.map(it => ({ type: it.type, text: it.text })),
        date: day
      })
      finish('Split saved')
    }
  )
}

/* Reusable Workout Split Builder & Scheduler */
let splitDraftItems = []
let splitDraftType = 'Running'
let spDur = '1'
let spStart = ''

function getSpStart() { return spStart || day }
function getWorkoutSplits() { return items('WorkoutSplit') }

function workoutSplitForm(id = '') {
  const existing = byId(id)
  if (!id && !splitDraftItems._editingNew) {
    splitDraftItems = []
    splitDraftItems._editingNew = true
  } else if (id && splitDraftItems._editingId !== id) {
    splitDraftItems = structuredClone(existing?.items || [])
    splitDraftItems._editingId = id
  }
  const renderForm = () => {
    const t = planMeta(splitDraftType)
    formView = { title: id ? 'Edit split' : 'New split', backAction: 'closeSplitEditor()' }
    main.innerHTML = `${subTop(id ? 'Edit split' : 'New split', '', 'closeSplitEditor()')}
      <div class="form-card">
        <form id="wsForm">
          ${field('name', 'Split name', existing?.name || '', 'text', 'required maxlength=60 placeholder="e.g. Push Day, Morning Run + Core"')}
          <label>Add tasks to this split</label>
          <div class="dur-strip" style="margin-top:6px">
            ${PLAN_TYPES.map(pt => `<button type="button" class="filter-chip ${splitDraftType === pt.key ? 'on' : ''}" onclick="setSplitDraftType('${pt.key}')">${esc(pt.label)}</button>`).join('')}
          </div>
          <div class="plan-add-form" style="margin-top:6px">
            <input id="wsTaskInput" type="text" placeholder="${esc(t.placeholder)}" aria-label="Split task" onkeydown="if(event.key==='Enter'){event.preventDefault();addSplitDraftTask()}">
            <button type="button" onclick="addSplitDraftTask()">＋ Add</button>
          </div>
          <div class="plan-suggestions">
            ${t.chips.map(ch => btn('+ ' + ch, `addSplitDraftTask('${ch}')`, 'plan-chip')).join('')}
          </div>
          <div class="list-card" style="box-shadow:none;background:var(--surface-2);margin-top:14px">
            ${splitDraftItems.length
              ? splitDraftItems.map((it, i) => {
                  const m = planMeta(it.type)
                  return `<div class="plan-task-row" style="padding-left:14px">
                    <span class="habit-text" style="flex:1;padding:11px 0"><b>${esc(it.text)}</b><small>${esc(it.type)}</small></span>
                    <span class="tag ${m.color}">${esc(m.key === 'Home workout' ? 'Home' : m.key)}</span>
                    ${btn('×', `removeSplitDraftTask(${i})`, 'plan-del')}
                  </div>`
                }).join('')
              : `<div class="empty" style="padding:14px">Add exercises or tasks above.</div>`}
          </div>
          <button type="submit" class="btn-primary">${id ? 'Save split' : 'Create split'}</button>
          ${id ? `<div class="btn-row" style="justify-content:center;margin-top:8px">${btn('Delete split', `deleteWorkoutSplit('${id}')`, 'btn-soft danger')}</div>` : ''}
        </form>
      </div>`
    main.querySelector('#wsForm').onsubmit = e => {
      e.preventDefault()
      const name = e.target.name.value.trim()
      if (!name) return toast('Enter a split name')
      if (!splitDraftItems.length) return toast('Add at least one task')
      const cleanItems = splitDraftItems.map(({ type, text }) => ({ type, text }))
      if (id && existing) {
        existing.name = name
        existing.items = cleanItems
      } else {
        S.items.unshift({ id: uid(), kind: 'WorkoutSplit', name, items: cleanItems, date: day })
      }
      splitDraftItems = []
      save(id ? 'Split updated' : 'Split created', 'chimes')
      backToTraining()
    }
    window.scrollTo(0, 0)
  }
  window._renderSplitEditor = renderForm
  window._currentSplitId = id
  renderForm()
}
function closeSplitEditor() {
  splitDraftItems = []
  backToTraining()
}
function backToTraining() {
  formView = null
  if (route === 'workouts') navigate('workouts')
  else { route = ''; page = 1; panel = 0; render(); window.scrollTo(0, 0) }
}
function setSplitDraftType(key) {
  splitDraftType = key
  const savedName = main.querySelector('#wsForm [name=name]')?.value || ''
  window._renderSplitEditor?.()
  const input = main.querySelector('#wsForm [name=name]')
  if (input && savedName) input.value = savedName
}
function addSplitDraftTask(preset) {
  const savedName = main.querySelector('#wsForm [name=name]')?.value || ''
  const raw = preset ?? $('#wsTaskInput')?.value ?? ''
  const parts = String(raw).split(/,|\n/).map(s => s.trim()).filter(Boolean)
  if (!parts.length) return toast('Type a task first')
  for (const text of parts) splitDraftItems.push({ type: splitDraftType, text })
  window._renderSplitEditor?.()
  const input = main.querySelector('#wsForm [name=name]')
  if (input && savedName) input.value = savedName
}
function removeSplitDraftTask(i) {
  const savedName = main.querySelector('#wsForm [name=name]')?.value || ''
  splitDraftItems.splice(i, 1)
  window._renderSplitEditor?.()
  const input = main.querySelector('#wsForm [name=name]')
  if (input && savedName) input.value = savedName
}
function deleteWorkoutSplit(id) {
  if (!confirm('Delete this split?')) return
  S.items = S.items.filter(x => x.id !== id)
  splitDraftItems = []
  save('Split deleted')
  backToTraining()
}

let spOngoing = false

function updateSpPreview() {
  const box = $('#spDurPreview')
  if (!box) return
  const start = main.querySelector('[name=spStart]')?.value || getSpStart()
  const endEl = main.querySelector('[name=spEnd]')
  const end = endEl?.value || start
  const freqWrap = $('#spFreqWrap')
  if (endEl) {
    endEl.disabled = spOngoing
    endEl.style.opacity = spOngoing ? '.45' : '1'
  }
  if (spOngoing) {
    if (freqWrap) freqWrap.style.display = 'block'
    box.textContent = `Starts ${fmt(start)} · Runs until you change or stop it.`
    return
  }
  const isSingle = end <= start
  if (freqWrap) freqWrap.style.display = isSingle ? 'none' : 'block'
  if (isSingle) {
    box.textContent = `Adds tasks to ${fmt(start)}’s plan.`
    return
  }
  const days = spanDays(start, end) + 1
  box.textContent = `${fmt(start)} – ${fmt(end)} (${days} days)`
}
function setSpPreset(mode, el) {
  const today = now()
  let start = today, end = today
  spOngoing = false
  if (mode === 'tomorrow') { start = add(today, 1); end = start }
  else if (mode === 'week') { start = today; end = add(today, 6) }
  else if (mode === 'ongoing') {
    spOngoing = true
    start = main.querySelector('[name=spStart]')?.value || today
    end = ''
  } else if (mode === 'custom') {
    start = main.querySelector('[name=spStart]')?.value || today
    end = main.querySelector('[name=spEnd]')?.value || add(start, 6)
    if (end <= start) end = add(start, 6)
  }
  spStart = start
  const sEl = main.querySelector('[name=spStart]')
  const eEl = main.querySelector('[name=spEnd]')
  if (sEl) sEl.value = start
  if (eEl) eEl.value = end
  main.querySelectorAll('.sp-preset-strip .filter-chip').forEach(b => b.classList.toggle('on', b === el))
  updateSpPreview()
}
function onSpRangeChange() {
  const sEl = main.querySelector('[name=spStart]')
  const eEl = main.querySelector('[name=spEnd]')
  if (!sEl?.value) return
  if (spOngoing) {
    spStart = sEl.value
    updateSpPreview()
    return
  }
  if (eEl && (!eEl.value || eEl.value < sEl.value)) eEl.value = sEl.value
  spStart = sEl.value
  const today = now(), tmr = add(today, 1), wk = add(today, 6)
  main.querySelectorAll('.sp-preset-strip .filter-chip').forEach(b => {
    const m = b.dataset.mode
    b.classList.toggle('on',
      (m === 'today' && sEl.value === today && eEl.value === today) ||
      (m === 'tomorrow' && sEl.value === tmr && eEl.value === tmr) ||
      (m === 'week' && sEl.value === today && eEl.value === wk) ||
      (m === 'custom' && !(sEl.value === today && (eEl.value === today || eEl.value === wk)) && !(sEl.value === tmr && eEl.value === tmr))
    )
  })
  updateSpPreview()
}

function legacyApplySplitSheet(id) {
  const sp = byId(id)
  if (!sp) return
  spOngoing = false
  const start = getSpStart()
  const end = start

  formView = { title: sp.name, backAction: 'backToTraining()' }
  main.innerHTML = `${subTop('Use template', btn('Edit', `workoutSplitForm('${sp.id}')`, 'link-btn'), 'backToTraining()')}
    <div class="page-head">
      <h1>${esc(sp.name)}</h1>
      <small>${sp.items.length} task${sp.items.length === 1 ? '' : 's'} · ${esc(sp.items.map(x => x.text).join(', '))}</small>
    </div>
    <div class="form-card">
      <form id="applySplitForm">
        <b style="font-size:14px;display:block;margin-bottom:4px">Quick pick</b>
        <div class="dur-strip sp-preset-strip" style="margin-bottom:14px">
          <button type="button" data-mode="today" class="filter-chip ${start === now() ? 'on' : ''}" onclick="setSpPreset('today',this)">Today</button>
          <button type="button" data-mode="tomorrow" class="filter-chip ${start === add(now(), 1) ? 'on' : ''}" onclick="setSpPreset('tomorrow',this)">Tomorrow</button>
          <button type="button" data-mode="week" class="filter-chip" onclick="setSpPreset('week',this)">Next 1 week</button>
          <button type="button" data-mode="ongoing" class="filter-chip" onclick="setSpPreset('ongoing',this)">Until I change it</button>
          <button type="button" data-mode="custom" class="filter-chip" onclick="setSpPreset('custom',this)">Custom dates</button>
        </div>
        <div class="compare-grid" style="margin-bottom:12px">
          <label style="margin:0">Start date<input name="spStart" type="date" value="${start}" onchange="onSpRangeChange()"></label>
          <label style="margin:0">End date<input name="spEnd" type="date" value="${end}" onchange="onSpRangeChange()"></label>
        </div>
        <div id="spFreqWrap" style="margin:12px 0;display:none">
          <b style="font-size:14px;display:block;margin-bottom:4px">Frequency</b>
          <select name="spEvery" onchange="const c=$('#spCustomEvery');if(c)c.style.display=this.value==='custom'?'flex':'none'">
            <option value="1">Daily</option>
            <option value="2">Every 2 days</option>
            <option value="3">Every 3 days</option>
            <option value="4">Every 4 days</option>
            <option value="7">Weekly</option>
            <option value="custom">Custom…</option>
          </select>
          <div id="spCustomEvery" class="every-wrap" style="display:none">
            <span>Repeat every</span>
            <input name="spCustomDays" type="number" min="1" max="365" step="1" value="5">
            <span>days</span>
          </div>
        </div>
        <small id="spDurPreview" style="display:block;margin:8px 0 4px"></small>
        <button type="submit" class="btn-primary">Apply template</button>
      </form>
    </div>`

  updateSpPreview()
  main.querySelector('#applySplitForm').onsubmit = e => {
    e.preventDefault()
    const x = Object.fromEntries(new FormData(e.target))
    const startDate = x.spStart || now()
    if (!spOngoing) {
      const endDate = x.spEnd && x.spEnd >= startDate ? x.spEnd : startDate
      if (endDate === startDate) {
        const existingLog = S.days[startDate] || {}
        const nextItems = Array.isArray(existingLog.planItems) ? existingLog.planItems.slice() : []
        const nextTypes = new Set(Array.isArray(existingLog.planTypes) ? existingLog.planTypes : [])
        for (const it of sp.items) {
          nextItems.push({ id: uid(), type: it.type, text: it.text, done: false })
          nextTypes.add(it.type)
        }
        S.days[startDate] = { ...existingLog, planTypes: [...nextTypes], planItems: nextItems }
        day = startDate
        syncPlanStatus()
        spStart = ''
        save(`Added "${sp.name}" to ${fmt(startDate)}`, 'chimes')
        backToTraining()
        return
      }
      const rawEvery = x.spEvery === 'custom' ? x.spCustomDays : x.spEvery
      const every = Math.max(1, Math.min(365, Math.round(num(rawEvery) || 1)))
      const exclusiveEnd = add(endDate, 1)
      for (const it of sp.items) {
        S.tasks.push({
          id: uid(),
          name: it.text,
          category: 'Workout',
          planType: it.type,
          area: 'Growth',
          time: 'Evening',
          freq: every > 1 ? 'every' : 'daily',
          everyDays: every > 1 ? every : '',
          days: '0123456',
          from: startDate,
          end: exclusiveEnd
        })
      }
      spStart = ''
      save(`Scheduled "${sp.name}" (${fmt(startDate)} – ${fmt(endDate)})`, 'chimes')
      backToTraining()
      return
    }
    const rawEvery = x.spEvery === 'custom' ? x.spCustomDays : x.spEvery
    const every = Math.max(1, Math.min(365, Math.round(num(rawEvery) || 1)))
    for (const it of sp.items) {
      S.tasks.push({
        id: uid(),
        name: it.text,
        category: 'Workout',
        planType: it.type,
        area: 'Growth',
        time: 'Evening',
        freq: every > 1 ? 'every' : 'daily',
        everyDays: every > 1 ? every : '',
        days: '0123456',
        from: startDate
      })
    }
    spStart = ''
    spOngoing = false
    save(`Scheduled "${sp.name}" from ${fmt(startDate)} (ongoing)`, 'chimes')
    backToTraining()
  }
  window.scrollTo(0, 0)
}

function workoutPlanner() {
  const selected = planTypes()
  const list = planItems()
  const doneCount = list.filter(x => x.done).length
  const left = list.length - doneCount
  const pct = list.length ? Math.round(doneCount / list.length * 100) : 0

  const selector = `<div class="sec-head first"><h2>Pick today’s training</h2><small style="color:var(--ink-3)">Select 1 or more</small></div>
    <div class="plan-types">
      ${PLAN_TYPES.map(t => btn(`
        <span class="pill-badge ${t.color}">${ico(t.icon)}</span>
        <b>${esc(t.label)}</b>
        <span class="type-check">${ico('check')}</span>
      `, `togglePlanType('${t.key}')`, 'type-card ' + (selected.includes(t.key) ? 'on' : ''))).join('')}
    </div>`

  const inputs = selected.map(key => {
    const t = planMeta(key)
    return `<div class="plan-add-card">
      <div class="plan-add-head">
        <span class="pill-badge ${t.color}" style="width:28px;height:28px">${ico(t.icon)}</span>
        <b>${esc(t.label)}</b>
      </div>
      <form class="plan-add-form" onsubmit="submitPlanInput(event,'${t.key}')">
        <input type="text" placeholder="${esc(t.placeholder)}" aria-label="${esc(t.label)} task">
        <button type="submit">＋ Add</button>
      </form>
      <div class="plan-suggestions">
        ${t.chips.map(ch => btn('+ ' + ch, `addPlanText('${t.key}','${ch}')`, 'plan-chip')).join('')}
      </div>
    </div>`
  }).join('')

  const banner = list.length && left === 0
    ? `<div class="plan-done-banner">
        <span class="pill-badge">${ico('check')}</span>
        <div><b>Today’s plan done!</b><small>All ${list.length} workout task${list.length === 1 ? '' : 's'} completed.</small></div>
      </div>`
    : ''

  const planList = `<div class="sec-head">
      <h2>Today’s plan</h2>
      <div class="row" style="gap:8px">
        ${list.length ? btn('Save split', 'saveCurrentPlanAsSplit()', 'link-btn') : ''}
        ${list.length
          ? `<span class="tag ${left === 0 ? 'green' : 'teal'}">${left === 0 ? 'All done' : `${left} left`}</span>`
          : ''}
      </div>
    </div>
    ${banner}
    <div class="list-card">
      ${list.length
        ? list.map(item => {
            const m = planMeta(item.type)
            return `<div class="plan-task-row ${item.done ? 'done' : ''}" data-plan-id="${item.id}">
              ${btn(`<span class="habit-circle">${ico('check')}</span><span class="habit-text"><b>${esc(item.text)}</b><small>${esc(item.type)}</small></span>`, `togglePlanItem('${item.id}')`, 'habit-toggle')}
              <span class="tag ${m.color}" style="flex-shrink:0">${esc(m.key === 'Home workout' ? 'Home' : m.key)}</span>
              ${btn('×', `removePlanItem('${item.id}')`, 'plan-del')}
            </div>`
          }).join('') +
          `<div class="progress-foot">
            <span>${doneCount} of ${list.length} done</span>
            <span>${pct}%</span>
            <div class="progress-bar green"><i style="width:${pct}%"></i></div>
          </div>`
        : `<div class="empty">${selected.length ? 'Add your tasks above (e.g. 2 km run, 50 push-ups).' : 'Pick Running, Home workout, Gym, or Calisthenics above to build today’s plan.'}</div>`}
    </div>`

  const splits = getWorkoutSplits()
  const splitsCard = `<div class="sec-head"><h2>Templates</h2>${btn('＋ New template', 'workoutSplitForm()', 'link-btn')}</div>
    <div class="list-card">
      ${splits.length
        ? splits.map(sp => {
            const types = [...new Set(sp.items.map(x => x.type))]
            const m = planMeta(types[0] || 'Calisthenics')
            return `<div class="product-item" style="padding:12px 14px">
              <div class="row">
                <span class="pill-badge ${m.color}" style="width:38px;height:38px">${ico(m.icon)}</span>
                <button type="button" class="row-body" style="flex:1" onclick="applySplitSheet('${sp.id}')">
                  <b>${esc(sp.name)}</b>
                  <small>${esc(sp.items.map(x => x.text).join(' · '))}</small>
                </button>
                ${btn('Use', `applySplitSheet('${sp.id}')`, 'btn-soft')}
                ${btn(ico('more'), `workoutSplitForm('${sp.id}')`, 'habit-more')}
              </div>
            </div>`
          }).join('')
        : `<div class="empty">Create a workout template (e.g. Saitama’s Workout, Push Day) to use on any day or date range.</div>`}
    </div>`

  return `${workoutSchedulesCard()}${selector}${inputs}${planList}${splitsCard}`
}

function workoutPage() {
  return `${subTop('Workout', btn(ico('plus'), 'workoutSplitForm()', 'top-add'))}
    <div class="page-head"><h1>Workout</h1><small>${fmtLong(day)} · Pick your focus and check off today’s plan.</small></div>
    ${workoutPlanner()}`
}

function beforeLifecycleHabitsPage() {
  const list = S.tasks.filter(t => !t.end || t.end > day)
  return `${subTop('Habits', btn(ico('plus'), 'newHabit()', 'top-add'))}
    <div class="page-head"><h1>Habits</h1><small>Name, section, time, and repeat days.</small></div>
    <div class="list-card">
      ${list.length
        ? list.map(t => listRow(
            esc(t.name),
            esc(`${sectionLabel(category(t))} · ${t.at || t.time} · ${freqLabel(t)}`),
            `habitForm('${t.id}')`,
            `<span class="pill-badge ${category(t) === 'Care' ? 'green' : category(t) === 'Workout' ? 'coral' : category(t) === 'Focus' ? 'purple' : category(t) === 'Speak' ? 'orange' : 'teal'}">${ico(category(t) === 'Care' ? 'leaf' : category(t) === 'Workout' ? 'heartPulse' : category(t) === 'Focus' ? 'headphones' : category(t) === 'Speak' ? 'mic' : 'check')}</span>`
          )).join('')
        : `<div class="empty">No habits added yet.</div>`}
    </div>`
}

/* Tab Views: Body, Growth, Vision, Progress */
/* Health — daily records, personal targets and real trends */
const hVal=(k,d=day)=>log(d)[k]!==undefined&&log(d)[k]!==''?num(log(d)[k]):null
const hNum=(v,unit='')=>v===null?'—':v.toLocaleString(undefined,{maximumFractionDigits:1})+(unit?' '+unit:'')
const hTarget=k=>num(S.healthTargets?.[k])
function hHeading(iconName,title,action){return '<div class="h-heading"><span class="h-symbol">'+ico(iconName)+'</span><h2>'+title+'</h2>'+btn('Edit',action,'link-btn')+'</div>'}
function hMeter(value,target,color){
 const pct=target?Math.min(100,Math.max(0,num(value)/target*100)):0
 return '<div class="h-track '+color+'" role=progressbar aria-label="Progress toward personal target" aria-valuemin=0 aria-valuemax=100 aria-valuenow="'+Math.round(pct)+'"><i style="width:'+pct+'%"></i></div><small class=h-target>'+ (target?hNum(value||0)+' / '+hNum(target)+' · Your target':'No target set · '+btn('Set your own','healthTargets()','link-btn'))+'</small>'
}
function hLatest(key){let d=Object.keys(S.days).filter(d=>d<=day&&hVal(key,d)!==null).sort().at(-1);return d?{d,value:hVal(key,d)}:null}
function healthView(){
 let l=log(),water=waterConsumed(),sleep=hVal('sleep hours'),weight=hVal('weight kg'),latest=hLatest('weight kg')
 return '<section class=health-intro><div><span class=eyebrow>DAILY CHECK-IN</span><h2>Take care of the basics.</h2><p>Water, rest and changes worth keeping.</p></div>'+btn(ico('target')+' Targets','healthTargets()','btn-soft neutral')+'</section><div class="desktop-grid health-grid"><div>'+
 waterTrackerCard()+

 '<article class="h-card sleep">'+hHeading('moon','Sleep',"healthEdit('Sleep')")+'<div class=h-number>'+hNum(sleep)+'<span>hours last night</span></div><div class=h-two>'+statBox('Bedtime',l.bedtime||'—')+statBox('Wake-up',l['wake-up']||'—')+'</div>'+hMeter(sleep,hTarget('sleep'),'sleep')+'<div class=h-section>'+hTrend('sleep hours','h','Last 7 nights')+'</div></article></div><div>'+
 '<article class="h-card body-metrics">'+hHeading('measure','Body measurements',"healthEdit('Body')")+'<div class=h-number>'+hNum(weight??latest?.value??null)+'<span>kg '+(weight===null&&latest?'· last logged '+fmt(latest.d):'')+'</span></div><div class=h-two>'+statBox('Waist',hNum(hVal('waist cm'),'cm'))+statBox('Chest',hNum(hVal('chest cm'),'cm'))+'</div>'+
 (l.measurements?'<p class=h-legacy>'+esc(l.measurements)+'</p>':'')+'<div class=h-section>'+hTrend('weight kg','kg','Weight · last 7 days')+'</div></article>'+
 '<article class="h-card photos"><div class=h-heading><span class=h-symbol>'+ico('camera')+'</span><h2>Progress photos</h2>'+btn('＋ Add',"edit('Photo')",'link-btn')+'</div><p class=h-empty>A private record of how you change over time.</p><div class=h-photo-grid>'+sorted('Photo').filter(t=>t.photo).slice(0,4).map(t=>btn('<img loading=lazy src="'+t.photo+'" alt="'+esc(t.name)+'"><small>'+esc(t.date)+'</small>',"edit('Photo','"+t.id+"')")).join('')+'</div>'+btn(ico('camera')+' Compare before & after','comparePhotos()','btn-secondary')+'</article></div></div>'
}
function hTrend(key,unit,title){
 let ds=range(7).map(i=>add(day,i-6)),vs=ds.map(d=>hVal(key,d)),valid=vs.filter(v=>v!==null),max=Math.max(...valid,1)
 return '<div class="row h-chart-title"><small>'+title+'</small><small>'+ (valid.length?valid.length+' logged':'No entries yet')+'</small></div><div class=h-chart>'+ds.map((d,i)=>btn('<span class=h-chart-num>'+hNum(vs[i])+'</span><span class=h-column><i style="height:'+(vs[i]===null?0:Math.max(3,vs[i]/max*100))+'%"></i></span><small>'+date(d).toLocaleDateString('en-US',{weekday:'narrow'})+'</small>',"day='"+d+"';render()",'h-chart-day '+(d===day?'selected':''))).join('')+'</div>'
}
function legacyHealthTargets(){
 sheet('Your health targets','<p class=subtle-note>Optional personal targets. Leave blank to track without a target.</p>'+field('water','Water · ml',S.healthTargets?.water,'number','step=1')+field('sleep','Sleep · hours',S.healthTargets?.sleep,'number','max=24'),x=>{
 S.healthTargets=Object.fromEntries(Object.entries(x).map(([k,v])=>[k,v===''?'':num(v)]));finish('Targets saved')
 })
}
function addWater(amount){
 const l=log()
 update({'water ml':waterConsumed()+amount,waterAdds:[...(l.waterAdds||[]),{amount,date:Date.now()}]})
 save('Added '+amount+' ml');render()
}
function undoWater(){
 const l=log(),a=[...(l.waterAdds||[])]
 if(!a.length)return toast('No addition to undo. Use Edit to correct the total.')
 const entry=a.pop();update({'water ml':Math.max(0,waterConsumed()-entry.amount),waterAdds:a});save('Last addition undone');render()
}
function healthEdit(section){
 if(section==='Water')return waterIntakeForm()
 if(section==='Sleep')return sleepEntryForm()
 let names={Water:['water ml'],Nutrition:['calories','protein g','meals'],Sleep:['bedtime','wake-up','sleep hours','energy'],Body:['weight kg','waist cm','chest cm','measurements']}[section]
 sheet(section+' · '+fmt(day),names.map(k=>field(k,{'water ml':'Water total · ml','protein g':'Protein total · g',calories:'Energy total · kcal',bedtime:'Bedtime · previous evening','wake-up':'Wake-up · selected day','sleep hours':'Sleep hours · optional override','weight kg':'Body weight · kg','waist cm':'Waist · cm','chest cm':'Chest · cm',meals:'Food notes',measurements:'Measurement notes',energy:'How is your energy?'}[k],log()[k],['bedtime','wake-up'].includes(k)?'time':['meals','measurements'].includes(k)?'area':k==='energy'?'text':'number',k==='sleep hours'?'max=24':'')).join('')+(section==='Sleep'?'<small>Hours are calculated overnight when both times are supplied. Enter hours to account for time awake.</small>':'')+(section==='Nutrition'&&log().foodEntries?.length?'<small>Totals include your meal entries. You can edit the remaining amount here.</small>':''),x=>{
 if(section==='Sleep'&&x.bedtime&&x['wake-up']&&x['sleep hours']===''){
 const mins=s=>num(s.slice(0,2))*60+num(s.slice(3))
 x['sleep hours']=Math.round(((mins(x['wake-up'])-mins(x.bedtime)+1440)%1440)/60*100)/100
 }
 if(section==='Water')x.waterAdds=[]
 if(section==='Nutrition'){
 let meals=log().foodEntries||[],cal=sum(meals,m=>m.calories),protein=sum(meals,m=>m.protein)
 if(num(x.calories)<cal||num(x['protein g'])<protein)return toast('Total is below meal entries. Edit those meals first.')
 x.foodBase={calories:x.calories===''?'':num(x.calories)-cal,protein:x['protein g']===''?'':num(x['protein g'])-protein}
 }
 update(x);finish(section+' saved')
 })
}
function bodyTab() {
  const l = log()
  const c = collection
  const bodyMenus = ['Training', 'Self-care', 'Health']
  let content = ''

  if (panel === 0) {
    const scheduled = dayTasks(day, 'Workout')
    content = `<div class="desktop-grid">
      <div>${workoutPlanner()}</div>
      <div>
        ${heatCard('Workout', true)}
        ${scheduled.length ? `<div class="sec-head"><h2>Scheduled workouts</h2></div><div class="list-card">${taskRows(scheduled)}</div>` : ''}
      </div>
    </div>`
  } else if (panel === 1) {
    content = `<div class="desktop-grid">
      <div>${careSection()}</div>
      <div>
        ${c('Photo')}
        <div class="list-card">${listRow('Before & after', 'Compare dated progress photos side-by-side', 'comparePhotos()', `<span class="pill-badge purple">${ico('camera')}</span>`)}</div>
      </div>
    </div>`
  } else {
    content = healthView()
  }

  return `${topBrand()}${pageHead('Body', panel === 2)}${segmented(bodyMenus, panel, i => `panel=${i};render()`)}${content}`
}

function legacyGrowthProgress() {
  const c = counts(day)
  return '<div class="growth-progress" role="group" aria-label="Daily habit progress"><div class="row"><span>'+c.v+' of '+c.n+' habits complete</span><span>'+c.p+'%</span></div><div class="progress-bar" role="progressbar" aria-label="Habits complete" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+c.p+'"><i style="width:'+c.p+'%"></i></div></div>'
}
function legacyGrowthTab() {
  const c = collection
  const menus = ['Practice', 'Career', 'Money', 'Habits', 'More']
  let content = ''

  if (panel === 0) {
    content = `<div class="desktop-grid">
      <div>
        ${pillBtn('Speaking studio', `${speakingMinutes()} min today · Record & compare`, 'voice()', 'mic', 'orange')}
        <div class="list-card">
          ${listRow('Recording archive', `${clips().length} saved clips · Listen side-by-side`, 'listenBack()', `<span class="pill-badge orange">${ico('mic')}</span>`)}
          ${listRow('Confidence challenges', 'Pick or track a daily challenge', 'challenges()', `<span class="pill-badge teal">${ico('flag')}</span>`)}
        </div>
        ${c('Vocabulary')}
      </div>
      <div>
        ${c('Reading')}
        ${c('Social')}
      </div>
    </div>`
  } else if (panel === 1) {
    const t = S.timer
    content = `<div class="desktop-grid">
      <div>
        ${pillBtn(t ? (t.left ? 'Focus paused' : 'Focus running') : 'Deep work timer', t ? `${clockText(t)} · ${t.topic || 'Tap to manage'}` : `${num(log().focus)} min today`, 'timer()', 'headphones', 'purple')}
        ${c('Skill')}
        ${c('Study')}
      </div>
      <div>
        ${c('Project')}
        ${c('Application')}
      </div>
    </div>`
  } else if (panel === 2) {
    const sumTx = k => items('Transaction').filter(t => t.Type === k && t.date?.slice(0, 7) === day.slice(0, 7)).reduce((a, t) => a + num(t.Amount), 0)
    const inc = sumTx('Income'), exp = sumTx('Expense'), net = inc - exp
    content = `<div class="desktop-grid">
      <div>
        <div class="card">
          <h2>This month</h2>
          <div class="stat-grid">
            ${statBox('Earned', moneyFmt(inc))}
            ${statBox('Spent', moneyFmt(exp))}
            ${statBox('Net', (net >= 0 ? '+' : '-') + moneyFmt(Math.abs(net)))}
            ${statBox('Goal', moneyFmt(num(S.income)))}
          </div>
          ${btn('Edit financial targets', 'personal()', 'btn-secondary')}
        </div>
      </div>
      <div>${c('Transaction')}</div>
    </div>`
  } else if (panel === 3) {
    content = `<div class="desktop-grid">
      <div>
        <div class="list-card">
          ${listRow('Manage all habits', `${S.tasks.filter(t => !t.end).length} active habits`, "navigate('habits')", `<span class="pill-badge green">${ico('check')}</span>`)}
          ${listRow('Discipline log', 'Screen time, distractions & notes', "daily('Discipline')", `<span class="pill-badge purple">${ico('clock')}</span>`)}
          ${listRow('Habit suggestions', 'Reading, speaking, desk & care ideas', "library('Growth')", `<span class="pill-badge teal">${ico('plus')}</span>`)}
        </div>
      </div>
      <div>${streaksCard()}</div>
    </div>`
  } else {
    content = `<div class="desktop-grid">
      <div>${c('Wardrobe')}${c('HabitNote')}</div>
      <div>${c('Social')}${c('Reading')}</div>
    </div>`
  }

  return `${topBrand()}${pageHead('Growth')}${growthProgress()}${segmented(menus, panel, i => `panel=${i};render()`)}${content}`
}

function visionTab() {
  return topBrand() + pageHead('Vision')
}

function progressTab() {
  const modes = ['Day', 'Week', 'Month']
  const ds = reportMode === 'Day' ? [day] : reportMode === 'Week' ? week() : monthDays(day)
  const r = report(ds),asOf=r.dates.at(-1)||(day>now()?now():day)
  const comparison=progressComparison(ds,reportMode),prev=report(comparison.previous),matched=report(comparison.current)
  const net = r.income - r.expenses
  const delta = matched.income-matched.expenses-(prev.income-prev.expenses)

  const reportCard = `<div class="card">
    <div class="row">
      <div>
        <h2>${reportMode==='Day'?(day>now()?'Planned day':'Day review'):reportMode+' totals'}</h2>
        <small>${reportMode==='Day'?esc(fmtLong(day)):ds[0]+' – '+ds.at(-1)}</small>
      </div>
      ${btn(ico('download') + 'Export', `download(report(${JSON.stringify(ds)}),'report')`, 'btn-soft')}
    </div>
    <p class="progress-scope-note">${reportMode==='Day'?(day>now()?'This is a future date. Actual activity is not carried over from another day.':'Only records saved for '+esc(fmtLong(day))+'.'):reportMode+' total across '+r.dates.length+' elapsed '+(r.dates.length===1?'day':'days')+(r.dates.length?' · through '+esc(fmt(r.dates.at(-1))):'')+'. Tap a date above to see that day only.'}</p>
    <h3 class="progress-review-group">Habits & practice</h3><div class="stat-grid">
      ${statBox(reportMode==='Day'?'Scheduled habits':reportMode+' habit total', reportMode==='Day'&&day>now()?progressCounts(day).n+' planned':r.habits?`${r.done}/${r.habits}`:'None scheduled')}
      ${statBox('Focus', `${r.focus} min`)}
      ${statBox('Study logged', `${r.study} min`)}
      ${statBox('Reading entries', r.readingEntries)}
      ${statBox('Speaking', `${r.speaking} min`)}
    </div><h3 class="progress-review-group">Training</h3><div class="stat-grid">
      ${statBox('Workout days', r.workoutDays)}
      ${statBox('Sessions completed', r.workouts)}
      ${statBox('Routines completed', r.workoutRoutines)}
      ${statBox('Partial sessions', r.partial)}
      ${statBox('Skipped sessions', r.skipped)}
      ${statBox('Rest days', r.rest)}
    </div><h3 class="progress-review-group">Health & screen</h3><div class="stat-grid">
      ${statBox('Sleep avg · '+r.sleepLoggedDays+' logged', r.sleep === '—' ? 'Not logged' : r.sleep + ' h')}
      ${statBox('Water avg · '+r.waterLoggedDays+' logged', r.water === '—' ? 'Not logged' : r.water + ' ml')}
      ${screenSummaryStat(ds)}
    </div><h3 class="progress-review-group">Money recorded</h3><div class="stat-grid">
      ${statBox('Recorded income', moneyFmt(r.income))}
      ${statBox('Recorded spending', moneyFmt(r.expenses))}
      ${statBox('Net', (net >= 0 ? '+' : '-') + moneyFmt(Math.abs(net)))}
    </div>
    ${comparison.current.length?'<small>Recorded net change vs previous '+reportMode.toLowerCase()+' · first '+comparison.current.length+' matching '+(comparison.current.length===1?'day':'days')+': '+(delta>=0?'+':'-')+moneyFmt(Math.abs(delta),true)+'</small>':'<small>Future dates are plans. They are excluded from actual totals.</small>'}
    <p class="subtle-note">Workout days count dates with recorded training. Sessions and routine checklists are separate. Health and screen averages use logged days only. Saved timers stay with the app day they started.</p>
    <small style="margin-top:6px">Missed by time: ${r.routines.map(x => `${x.time} ${x.missed}`).join(' · ')}</small>
    ${r.skills.length ? `<div style="margin-top:10px">${r.skills.map(t => `<small>${esc(t.name)} · ${(t.minutes / 60).toFixed(1)} h</small>`).join('')}</div>` : ''}
  </div>`

  return `${topBrand()}${pageHead('Progress', true)}
    ${segmented(modes, modes.indexOf(reportMode), i => `reportMode='${modes[i]}';render()`)}
    ${weekStrip()}
    <div class="desktop-grid">
      <div>${reportCard}${streaksCard(asOf)}${personalRecordsCard(asOf)}</div>
      <div>${heatCard('All', true)}${timelineCard(ds)}</div>
    </div>`
}

function week() { return range(7).map(i => add(day, i - (date(day).getDay() + 6) % 7)) }
function weekStrip() {
  return '<div class="progress-date-hint">Tap a date · Swipe for another week</div><div class="week-strip" onpointerdown="beginProgressSwipe(event)">'+week().map(d=>{const a=progressCounts(d),future=d>now(),text=future?(a.n?'Plan':'—'):a.n?a.v+'/'+a.n:'—';return '<button type="button" class="'+(reportMode==='Day'&&d===day?'active':'')+'" aria-label="'+esc(fmtLong(d)+' · '+(future?a.n+' habits planned':a.n?a.v+' of '+a.n+' habits complete':'No habits scheduled'))+'" onclick="selectProgressDay(\''+d+'\')">'+fmt(d)[0]+'<b>'+date(d).getDate()+'</b><small class="progress-date-count">'+text+'</small><em><i style="width:'+(future?0:a.p)+'%"></i></em></button>'}).join('')+'</div>'
}
function selectProgressDay(d){if(!validDateKey(d))return;day=d;reportMode='Day';render()}

function streaksCard(asOf=day) {
  const end=asOf>now()?now():asOf,list=habitStreakRecords(end)
  return `<div class="sec-head"><h2>Habit streaks</h2><small>Through ${esc(fmt(end))}</small></div>
    <div class="list-card">
      ${list.length
        ? list.map(({task:t,streak:n,status}) => {
            return listRow(esc(t.name), `${n} consecutive scheduled days · ${esc(status)}`, `habitLibraryDetail('${t.id}')`)
          }).join('')
        : `<div class="empty">Add habits to track streaks.</div>`}
    </div>`
}

function personalRecordsCard(asOf=day) {
  const end=asOf>now()?now():asOf,records=personalRecordEntries(end)
  return `<div class="sec-head"><h2>Personal records</h2><small>Through ${esc(fmt(end))}</small></div>
    <div class="list-card">
      ${records.length
        ? records.map(r => listRow(esc(r.name)+' · '+r.value+' '+esc(r.unit), esc(r.date), `openProgressWorkout('${r.date}')`)).join('')
        : `<div class="empty">Log a workout with sets, weight, or distance to set PRs.</div>`}
    </div>`
}

function timelineCard(ds=progressPeriodDays()) {
  const a=progressHistory(ds)
  return `<div class="sec-head"><h2>Recorded days</h2>${btn('＋ Add', "edit('Milestone')", 'link-btn')}</div>
    <div class="list-card">
      ${a.length ? a.slice(0,10).map(t=>listRow(esc(fmtLong(t.date)),esc(t.summary),`openProgressDay('${t.date}')`)).join('') : '<div class="empty">No actual activity recorded in this period. Planned dates are shown in the calendar.</div>'}
      ${a.length>10?'<p class="subtle-note">Showing the latest 10 recorded days. Choose any other date in the calendar.</p>':''}
    </div>`
}

/* Detailed Workouts & Splits */
function sessions(d = day) {
  const l = log(d)
  return l.sessions || (!l.status ? [] : [Object.fromEntries(trainingFields.map(k => [k, l[k]]))])
}
function storeSessions(a) {
  const status = ['Completed', 'Partial', 'Skipped', 'Rest', 'Planned'].find(k => a.some(t => t.status === k)) || ''
  update({
    sessions: a,
    status,
    moves: a.filter(t => ['Completed', 'Partial'].includes(t.status)).flatMap(t => t.moves || []),
    duration: sum(a, t => ['Completed', 'Partial'].includes(t.status) ? t.duration : 0),
    exerciseNote: ''
  })
}
function workout() {
  const a = sessions()
  if (!a.length) return sessionForm()
  sheet('Workout · ' + fmt(day),
    `<div class="list-card" style="box-shadow:none;background:var(--surface-2)">${a.map((s, i) => listRow(
      esc(s.name || s.moves?.[0]?.name || 'Workout'),
      esc([s.status, s.duration && s.duration + ' min', s.moves?.map(m => m.name).join(', ')].filter(Boolean).join(' · ')),
      `sessionForm(${i})`
    )).join('')}</div>
    <div class="btn-row">${btn('＋ New session', 'sessionForm()', 'btn-soft')}${btn('My splits', 'templates()', 'btn-soft neutral')}</div>`
  )
}
function readMoves() {
  return [...main.querySelectorAll('fieldset')].map(el => Object.fromEntries([...el.querySelectorAll('input')].map(i => [i.dataset.key, i.value])))
}
function move(n) {
  draft = readMoves()
  draft.push({ name: n === 'Custom' ? '' : n })
  paintMoves()
  $('#moves')?.lastChild?.scrollIntoView({ block: 'center' })
}
function removeMove(i) {
  draft = readMoves()
  draft.splice(i, 1)
  paintMoves()
}
function paintMoves() {
  const el = $('#moves')
  if (!el) return
  el.innerHTML = draft.map((m, i) => `<fieldset>
    <div class="row">
      <input required aria-label="Exercise" placeholder="Exercise" data-key="name" value="${esc(m.name)}" style="margin:0;background:#fff">
      ${btn('×', `removeMove(${i})`, 'btn-soft danger')}
    </div>
    <div class="metrics-row">${['Sets', 'Reps', 'kg', 'km', 'min'].map(k => `<label>${k}<input type="number" min="0" step="any" data-key="${k}" value="${esc(m[k])}"></label>`).join('')}</div>
  </fieldset>`).join('')
}
function sessionForm(i = -1, template) {
  sessionIndex = i
  const t = template ? { moves: template.moves, name: template.name } : sessions()[i] || {}
  draft = structuredClone(t.moves || [])
  sheet('Workout · ' + fmt(day),
    field('name', 'Session or split name', t.name) +
    field('status', 'Status', t.status || 'Completed', ['Completed', 'Partial', 'Rest', 'Skipped', 'Planned']) +
    `<div id="moves"></div>` +
    `<div class="btn-row">${['Run', 'Push-ups', 'Pull-ups', 'Squats', 'Bench press', 'Custom'].map(n => btn('＋ ' + n, `move('${n}')`, 'btn-soft neutral')).join('')}</div>` +
    `<div class="btn-row">${btn('Exercise library', 'exerciseLibrary()', 'btn-soft')}${btn('Load split', 'templates()', 'btn-soft neutral')}</div>` +
    `<div id="library"></div>` +
    field('duration', 'Duration (minutes)', t.duration, 'number') +
    field('exerciseNote', 'Notes', t.exerciseNote) +
    checkOpt('template', 'Save as reusable split', false) +
    (i >= 0 ? `<div class="btn-row">${btn('Delete session', 'deleteSession()', 'btn-soft danger')}</div>` : ''),
    x => {
      const moves = readMoves()
      if(day>now()&&x.status!=='Planned')return toast('Future workouts must stay Planned until the actual day')
      if (['Completed', 'Partial'].includes(x.status) && !moves.length) return toast('Add at least one exercise')
      if (x.template && moves.length) S.items.push({ id: uid(), kind: 'Template', name: x.name || moves[0].name, moves })
      delete x.template
      const a = sessions().slice()
      a[i < 0 ? a.length : i] = { ...x, moves }
      storeSessions(a)
      finish('Session saved', 'chimes')
    }
  )
  paintMoves()
}
function deleteSession() {
  if (!confirm('Remove this session?')) return
  const a = sessions().slice()
  a.splice(sessionIndex, 1)
  storeSessions(a)
  finish('Session removed')
}
function exerciseLibrary() {
  const groups = {
    Gym: ['Deadlift', 'Incline press', 'Cable row', 'Lat pulldown', 'Leg press', 'Overhead press', 'Barbell curl', 'Triceps extension', 'Lateral raise', 'Calf raise'],
    Home: ['Squats', 'Push-ups', 'Pseudo push-ups', 'Pull-ups', 'Chin-ups', 'Dips', 'Lunges', 'Plank', 'Burpees', 'Sit-ups', 'Jump rope', 'Mobility'],
    Cardio: ['Run', 'Walk', 'Bike', 'Swim', 'Row', 'Intervals'],
    Recent: [...new Set(Object.values(S.days).flatMap(l => (l.moves || []).map(m => m.name)))]
  }
  const el = $('#library')
  if (!el) return
  el.innerHTML = Object.entries(groups).map(([g, v]) => v.length
    ? `<h3>${g}</h3><div class="btn-row">${v.map(n => btn(esc(n), `move(this.textContent)`, 'btn-soft neutral')).join('')}</div>`
    : ''
  ).join('')
}
function templates() {
  const a = items('Template')
  sheet('Workout splits',
    (a.map(t => `<div class="product-item"><div class="row">
      <button type="button" class="row-body" style="flex:1" onclick="sessionForm(-1,byId('${t.id}'))"><b>${esc(t.name)}</b><small>${esc(t.moves.map(m => m.name).join(', '))}</small></button>
      ${btn('Delete', `drop('${t.id}')`, 'btn-soft danger')}
    </div></div>`).join('') || `<div class="empty">No splits saved yet.</div>`) +
    btn('＋ Create split', 'splitForm()', 'btn-primary')
  )
}
function splitForm() {
  draft = []
  sheet('New split',
    field('name', 'Split name', '', 'text', 'required') +
    `<div id="moves"></div>` +
    `<div class="btn-row">${btn('＋ Custom', "move('Custom')", 'btn-soft neutral')}</div>` +
    `<div id="library"></div>`,
    x => {
      const moves = readMoves()
      if (!moves.length) return toast('Add exercises first')
      S.items.unshift({ ...x, id: uid(), kind: 'Template', moves })
      finish('Split saved')
    }
  )
  exerciseLibrary()
}

/* Focus Timer */
function remaining(t) { return Math.max(0, t.left ?? t.end - Date.now()) }
function clockText(t) { const s = Math.ceil(remaining(t) / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') }
function focusElapsedMs(t=S.timer) {
  if(!t)return 0
  const total=safeAmount(t.min)*60000
  return Math.max(0,Math.min(total,total-remaining(t)))
}
function focusTotalText(d=day) {
  const t=S.timer?.day===d?S.timer:null
  const seconds=Math.floor((deepWorkMinutes(d)*60000+focusElapsedMs(t))/1000)
  return t?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):roundMetric(deepWorkMinutes(d))+' min'
}
function pauseFocus() {
  const t = S.timer
  if (!t) return
  if (t.left) { t.end = Date.now() + t.left; delete t.left }
  else { t.left = remaining(t); if (!t.left) return tick() }
  save('')
  timer()
}
function startTimer() {
  if(day>now())return toast('Choose Today to start a live focus session')
  const n = +main.querySelector('[name=length]').value
  if (!(n > 0 && n <= 600)) return toast('Choose up to 600 minutes')
  const topic = main.querySelector('[name=topic]').value
  S.timer = { day:now(), min: n, end: Date.now() + n * 60000, topic }
  save('Focus started')
  timer()
}
function legacyTimer() {
  const t = S.timer
  sheet('Deep work',
    (t
      ? `<div class="timer-face" id="count">${clockText(t)}</div>
         <div class="btn-row" style="justify-content:center;margin-bottom:14px">
           ${btn(t.left ? 'Resume' : 'Pause', 'pauseFocus()', 'btn-soft purple')}
           ${btn('Cancel timer', 'delete S.timer;save("Cancelled");timer()', 'btn-soft danger')}
         </div>`
      : '') +
    field('topic', 'Working on', t?.topic || log().topic) +
    (!t ? field('length', 'Timer minutes', 25, 'number') + btn('Start focus session', 'startTimer()', 'btn-soft purple') : '') +
    field('focus', `Total minutes on ${day}`, log().focus || 0, 'number'),
    x => {
      if (S.timer) S.timer.topic = x.topic
      update({ focus: +x.focus, topic: x.topic })
      finish('Focus saved')
    }
  )
}

/* Speaking Practice & Voice Recorder */
const drills = ['English conversation', 'Explain a new idea', 'Use five new words', 'Tell a story', 'Start a conversation', 'Practice without fillers', 'Mock interview', 'Body language', 'Public speaking', 'Custom']
function legacyVoice() {
  const l = log()
  sheet('Speaking practice',
    field('drill', 'Exercise', l.drill || drills[0], drills) +
    field('prompt', 'Topic', l.prompt) +
    `<div class="live-wave">${[18, 30, 42, 24, 46, 32, 20, 38, 28, 16].map((h, i) => `<i style="height:${h}px;animation-delay:-${i * 0.14}s"></i>`).join('')}</div>` +
    `<div class="btn-row" style="justify-content:center;margin-bottom:10px">
      ${btn('Start recording', 'recordVoice(this)', 'btn-soft orange')}
      ${btn('Compare recordings', 'listenBack()', 'btn-soft neutral')}
    </div>` +
    (l.recordings?.length || l.clip ? `<audio controls src="${l.recordings?.[0]?.src || l.clip}"></audio>` : '') +
    field('voice', 'Total minutes today', l.voice || 0, 'number') +
    field('feedback', 'Notes / what to improve', l.feedback, 'area'),
    x => { if (!recording) { update({ ...x, voice: +x.voice }); finish('Practice saved') } }
  )
}
async function recordVoice(b) {
  let stream
  const drill = main.querySelector('[name=drill]').value
  const prompt = main.querySelector('[name=prompt]').value
  try {
    recording = true
    b.disabled = true
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const rec = new MediaRecorder(stream), chunks = [], start = Date.now()
    rec.ondataavailable = e => chunks.push(e.data)
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop())
      const clip = await fileData(new Blob(chunks, { type: rec.mimeType }))
      update({
        recordings: [{ id:uid(), src: clip, title: prompt || drill, created:new Date().toISOString() }, ...(log().recordings || [])],
        drill, prompt,
        voice: Math.round((num(main.querySelector('[name=voice]').value) + (Date.now() - start) / 60000) * 100) / 100,
        feedback: main.querySelector('[name=feedback]').value
      })
      recording = false
      save('Recording saved')
      voice()
    }
    rec.start()
    if (window.AudioContext) {
      const ctx = new AudioContext(), an = ctx.createAnalyser()
      ctx.createMediaStreamSource(stream).connect(an)
      an.fftSize = 256
      const data = new Uint8Array(an.frequencyBinCount), bars = main.querySelectorAll('.live-wave i')
      const animate = () => {
        if (rec.state !== 'recording') { ctx.close(); return }
        an.getByteFrequencyData(data)
        bars.forEach((el, i) => { el.style.animation = 'none'; el.style.height = (8 + data[i * 2] * 0.16) + 'px' })
        requestAnimationFrame(animate)
      }
      animate()
    }
    b.disabled = false
    b.textContent = 'Stop & save'
    b.onclick = () => { rec.stop(); b.disabled = true }
    setTimeout(() => { if (rec.state === 'recording') rec.stop() }, 300000)
  } catch {
    stream?.getTracks().forEach(t => t.stop())
    recording = false
    b.disabled = false
    toast('Microphone unavailable. Log minutes manually.')
  }
}
function clips() {
  return Object.keys(S.days).sort().reverse().flatMap(d => [...(log(d).recordings || []), ...(log(d).clip ? [{ src: log(d).clip, title: 'Practice' }] : [])].map((x, i) => ({ ...x, d, i })))
}
function listenBack() {
  const a = clips()
  if (!a.length) return sheet('Recording archive', `<div class="empty">Save a voice recording to compare sessions.</div>${btn('Open Speaking Studio', 'voice()', 'btn-primary')}`)
  const side = i => `<div style="margin-bottom:16px">${field('take' + i, 'Recording ' + (i + 1), i ? a.length - 1 : 0, a.map((x, j) => `${j + 1} · ${x.d} · ${x.title || 'Practice'}`))}<audio controls></audio></div>`
  sheet('Compare recordings', side(0) + side(1))
  main.querySelectorAll('select').forEach((s, i) => {
    s.selectedIndex = i ? a.length - 1 : 0
    s.onchange = () => { s.parentElement.nextElementSibling.src = a[s.selectedIndex].src }
    s.onchange()
  })
}

/* Products, Shelf, Ratings & Reviews */
const PRODUCT_TYPES = ['Moisturizer', 'Cleanser', 'Sunscreen', 'Toner', 'Serum', 'Soap', 'Face wash', 'Shampoo', 'Conditioner', 'Body lotion', 'Lip balm', 'Deodorant', 'Perfume', 'Hair oil', 'Other']
const PRODUCT_UNITS = ['ml', 'L', 'g', 'kg', 'pcs', 'pack']
let shelfFilter = 'All'
let selectedRating = 0

function productType(t) {
  return (t.ProductType || t.Category || 'Other').trim() || 'Other'
}
function formatQty(t) {
  const q = t.Quantity ? String(t.Quantity).trim() : ''
  const u = t.Unit || ''
  const p = num(t.Pack)
  if (u === 'pack' && q) return `Pack of ${q}`
  const base = q ? (u ? `${q} ${u}` : q) : ''
  if (p > 1) return base ? `${base} (Pack of ${p})` : `Pack of ${p}`
  return base
}
function starText(r) {
  const n = Math.max(0, Math.min(5, Math.round(num(r))))
  return n ? '★'.repeat(n) + '☆'.repeat(5 - n) : ''
}
function productThumb(t, cls = 'product-thumb') {
  if (t.photo) return `<span class="${cls}"><img src="${t.photo}" alt="${esc(t.name)}"></span>`
  const meta = productMeta(t)
  return `<span class="pill-badge ${meta.color}" style="width:${cls === 'product-hero-frame' ? 68 : 54}px;height:${cls === 'product-hero-frame' ? 68 : 54}px">${ico(meta.icon)}</span>`
}

/* Clean, non-destructive aspect-preserving resize (no pixel alteration) */
async function resizeProductImage(file) {
  try {
    const rawUrl = await fileData(file)
    if (typeof Image === 'undefined' || typeof document === 'undefined' || !document.createElement) return rawUrl
    const img = await new Promise((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = rej
      i.src = rawUrl
    })
    const maxDim = 800
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height))
    if (scale === 1 && file.size < 450000) return rawUrl
    const w = Math.max(1, Math.round(img.width * scale))
    const h = Math.max(1, Math.round(img.height * scale))
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0, w, h)
    return c.toDataURL('image/webp', 0.92)
  } catch {
    return fileData(file)
  }
}

function removeProductPhoto(id) {
  const t = byId(id)
  if (!t) return
  delete t.photo
  delete t.framed
  delete t.bgTone
  save('Photo removed')
  productForm(id)
}

function repairDamagedPhotos() {
  if (!S?.items || typeof fetch === 'undefined') return
  const target = S.items.find(i => i.kind === 'Product' && i.framed === 2 && /cetaphil/i.test(i.name || ''))
  if (!target) return
  fetch('cetaphil.png')
    .then(r => r.blob())
    .then(blob => fileData(blob))
    .then(dataUrl => {
      target.photo = dataUrl
      delete target.framed
      delete target.bgTone
      save('')
      if (!formView) render()
      else if (formView.title === target.name) productDetail(target.id)
    })
    .catch(() => {})
}

function previewSelectedPhoto(input) {
  const f = input?.files?.[0]
  if (!f) return
  if (!f.type.startsWith('image/') || f.size > 8000000) return toast('Choose an image under 8 MB')
  resizeProductImage(f).then(url => {
    const wrap = $('#prodPhotoPreview')
    if (wrap) wrap.innerHTML = `<div class="product-form-preview"><img src="${url}" alt="Preview"></div>`
  })
}

function productMeta(t) {
  const type = productType(t).toLowerCase()
  if (/sun/.test(type)) return { icon: 'vision', color: 'orange' }
  if (/cleans|wash|toner|soap|shampoo|condition/.test(type)) return { icon: 'drop', color: 'blue' }
  if (/moistur|lotion|balm/.test(type)) return { icon: 'leaf', color: 'green' }
  if (/serum|oil|perfume|deo/.test(type)) return { icon: 'drop', color: 'purple' }
  return { icon: 'leaf', color: 'teal' }
}
function productDays(t) {
  return Object.keys(S.days).filter(d => log(d).uses?.includes(t.id) || tasks(d).some(r => r.product === t.id && done(r, d))).sort()
}
function useProduct(id, from = 'detail') {
  const used = new Set(log().uses || [])
  if (used.has(id)) used.delete(id); else used.add(id)
  update({ uses: [...used] })
  save(used.has(id) ? 'Logged use today' : 'Removed today’s use')
  if (from === 'detail') productDetail(id); else products()
}
function toggleProductLock(id, from = 'detail') {
  const t = byId(id)
  if (!t) return
  t.locked = !t.locked
  save(t.locked ? 'Marked as currently using' : 'Removed from current')
  if (from === 'detail') productDetail(id); else products()
}
function pickProductType(val, el) {
  const hidden = main.querySelector('[name=ProductType]')
  const custom = $('#customTypeWrap')
  if (hidden) hidden.value = val
  main.querySelectorAll('.type-chip').forEach(b => b.classList.toggle('on', b === el))
  if (custom) custom.style.display = val === 'Other' ? 'block' : 'none'
}
function setRatingStar(n) {
  selectedRating = selectedRating === n ? 0 : n
  const input = main.querySelector('[name=Rating]')
  if (input) input.value = selectedRating || ''
  main.querySelectorAll('.star-btn').forEach((b, i) => b.classList.toggle('on', i < selectedRating))
  const label = $('#ratingLabel')
  if (label) label.textContent = selectedRating ? `${selectedRating} / 5` : 'Tap a star to rate'
}

function safeUrl(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  const withProto = /^https?:\/\//i.test(s) ? s : (/^[a-z][a-z0-9+.-]*:/i.test(s) ? '' : 'https://' + s)
  if (!withProto) return ''
  try {
    const u = new URL(withProto)
    return /^https?:$/.test(u.protocol) ? u.href : ''
  } catch {
    return ''
  }
}
function urlHost(raw) {
  try { return new URL(raw).hostname.replace(/^www\./, '') } catch { return raw }
}

function productForm(id = '', returnTo = 'shelf') {
  const t = byId(id) || {}
  const currentType = id ? productType(t) : 'Moisturizer'
  const isPreset = PRODUCT_TYPES.includes(currentType)
  const backAction = id ? `productDetail('${id}','${returnTo}')` : (returnTo === 'care' ? "navigate('care')" : 'products()')

  formView = { title: id ? 'Edit product' : 'Add product', backAction }
  main.innerHTML = `${subTop(id ? 'Edit product' : 'Add product', '', backAction)}
    <div class="form-card">
      <form id="prodForm">
        ${field('name', 'Product name', t.name || '', 'text', 'required placeholder="e.g. Gentle Cleanser"')}
        <label>Quantity &amp; pack</label>
        <div class="qty-row">
          <input name="Quantity" type="number" min="0" step="any" placeholder="e.g. 300" aria-label="Quantity" value="${esc(t.Quantity || '')}">
          <select name="Unit" aria-label="Unit">
            ${PRODUCT_UNITS.map(u => `<option ${(t.Unit || 'ml') === u ? 'selected' : ''}>${u}</option>`).join('')}
          </select>
          <input name="Pack" type="number" min="1" step="1" placeholder="Pack of" aria-label="Pack of (optional)" value="${esc(t.Pack || '')}">
        </div>
        <label>What is it?</label>
        <input type="hidden" name="ProductType" value="${esc(isPreset ? currentType : 'Other')}">
        <div class="type-chips">
          ${PRODUCT_TYPES.map(tp => `<button type="button" class="type-chip ${(isPreset ? currentType : 'Other') === tp ? 'on' : ''}" onclick="pickProductType('${tp}',this)">${tp}</button>`).join('')}
        </div>
        <div id="customTypeWrap" style="display:${!isPreset || currentType === 'Other' ? 'block' : 'none'}">
          ${field('CustomType', 'Custom type (optional)', isPreset ? '' : currentType, 'text', 'placeholder="e.g. Clay mask, Eye cream"')}
        </div>
        <p class="subtle-note">Keep one shelf entry per product. Record purchases and repurchases in Money using Buy again.</p>
        ${field('Link', 'Product link (optional)', t.Link || '', 'url', 'placeholder="https://..."')}
        <details class="more-fields">
          <summary>Optional details (date, expiry, photo)</summary>
          <div class="more-fields-body">
            ${field('date', 'Purchase date', t.date || day, 'date')}
            ${field('Expiry', 'Expiry date', t.Expiry || '', 'date')}
            ${field('Routine', 'When do you use it?', t.Routine || '', 'text', 'placeholder="Morning, Night, or Both"')}
            ${checkOpt('locked', 'Mark as currently using', !!t.locked)}
            <div id="prodPhotoPreview">${t.photo ? `<div class="product-form-preview"><img src="${t.photo}" alt="Preview"></div>` : ''}</div>
            <label>Photo (auto-resized, original colors)<input type="file" accept="image/*" id="photo" onchange="previewSelectedPhoto(this)"></label>
            ${id && t.photo ? `<div class="btn-row" style="margin-top:8px">${btn('Remove photo', `removeProductPhoto('${id}')`, 'btn-soft danger')}</div>` : ''}
          </div>
        </details>
        <button type="submit" class="btn-primary">${id ? 'Save changes' : 'Add to shelf'}</button>
        ${id ? `<div class="btn-row" style="justify-content:center;margin-top:8px">${btn('Delete product', `deleteProduct('${id}')`, 'btn-soft danger')}</div>` : ''}
      </form>
    </div>`

  main.querySelector('#prodForm').onsubmit = async e => {
    e.preventDefault()
    const x = Object.fromEntries(new FormData(e.target))
    if(!id){const duplicate=items('Product').find(p=>p.name.trim().toLowerCase()===x.name.trim().toLowerCase()&&String(p.Quantity||'')===String(x.Quantity||'')&&(p.Unit||'ml')===(x.Unit||'ml'));if(duplicate){productDetail(duplicate.id,returnTo);return toast('Already on your shelf. Use Buy again to record a new purchase.')}}
    const f = $('#photo')?.files[0]
    if (f && (!f.type.startsWith('image/') || f.size > 8000000)) return toast('Choose an image under 8 MB')
    const chosenType = x.ProductType === 'Other' && x.CustomType?.trim() ? x.CustomType.trim() : (x.ProductType || 'Other')
    if (x.Expiry && x.date && x.Expiry < x.date) return toast('Expiry date precedes purchase date')
    const rawLink = (x.Link || '').trim()
    const cleanLink = rawLink ? safeUrl(rawLink) : ''
    if (rawLink && !cleanLink) return toast('Enter a valid http(s) product link')
    const data = {
      ...t,
      id: id || uid(),
      kind: 'Product',
      name: x.name.trim(),
      Quantity: x.Quantity,
      Unit: x.Unit,
      Pack: x.Pack && num(x.Pack) > 1 ? Math.round(num(x.Pack)) : '',
      ProductType: chosenType,
      Category: chosenType,
      Price: t.Price,
      Link: cleanLink,
      date: x.date || day,
      Expiry: x.Expiry || '',
      Routine: x.Routine || '',
      locked: !!x.locked,
      photo: f ? await resizeProductImage(f) : t.photo,
      framed: f ? 0 : t.framed
    }
    if (id) Object.assign(t, data)
    else S.items.unshift(data)
    save(id ? 'Product updated' : 'Added to shelf')
    if (id) productDetail(id, returnTo)
    else if (returnTo === 'care') navigate('care')
    else products()
  }
  window.scrollTo(0, 0)
}

function deleteProduct(id) {
  if (!confirm('Delete this product from your shelf?')) return
  S.items = S.items.filter(t => t.id !== id)
  save('Product deleted')
  products()
}

function productDetail(id, returnTo = 'shelf') {
  const t = byId(id)
  if (!t) return products()
  const meta = productMeta(t)
  const type = productType(t)
  const qty = formatQty(t)
  const dates = productDays(t)
  const usedToday = !!log().uses?.includes(t.id)
  const left = t.Expiry ? spanDays(now(), t.Expiry) : null
  selectedRating = Math.max(0, Math.min(5, Math.round(num(t.Rating))))
  const backAction = returnTo === 'care' ? "navigate('care')" : 'products()'

  const linkUrl = safeUrl(t.Link)
  formView = { title: t.name, backAction }
  main.innerHTML = `${subTop('Product', btn('Edit', `productForm('${t.id}','${returnTo}')`, 'link-btn'), backAction)}
    <div class="product-hero">
      ${t.photo
        ? `<div class="product-hero-frame"><img src="${t.photo}" alt="${esc(t.name)}"></div>`
        : `<span class="pill-badge ${meta.color}">${ico(meta.icon)}</span>`}
      <h2>${esc(t.name)}</h2>
      <div class="product-hero-meta">
        <span class="tag teal">${esc(type)}</span>
        ${qty ? `<span class="tag">${esc(qty)}</span>` : ''}
        ${t.locked ? `<span class="tag green">Currently using</span>` : ''}
      </div>
      <div class="btn-row" style="justify-content:center;margin-top:14px">
        ${btn('Buy again', `productBuyAgain('${t.id}')`, 'btn-primary')}
        ${btn(t.locked ? '✓ Currently using' : 'Set as current', `toggleProductLock('${t.id}','detail')`, 'btn-soft ' + (t.locked ? 'on' : 'neutral'))}
        ${btn(usedToday ? '✓ Used today' : 'Log use today', `useProduct('${t.id}','detail')`, 'btn-soft ' + (usedToday ? 'on' : ''))}
        ${linkUrl ? `<a class="btn-soft" style="text-decoration:none" href="${esc(linkUrl)}" target="_blank" rel="noopener noreferrer">Open link ↗</a>` : ''}
      </div>
    </div>

    <div class="form-card">
      <form id="reviewForm">
        <div class="row">
          <h2 style="font-size:18px">Your rating</h2>
          <small id="ratingLabel" style="font-weight:600;color:var(--ink-2)">${selectedRating ? selectedRating + ' / 5' : 'Tap a star to rate'}</small>
        </div>
        <input type="hidden" name="Rating" value="${selectedRating || ''}">
        <div class="star-picker">
          ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="star-btn ${n <= selectedRating ? 'on' : ''}" aria-label="Rate ${n} out of 5" onclick="setRatingStar(${n})">★</button>`).join('')}
        </div>
        ${field('Review', 'Experience & review note', t.Review ?? t.notes ?? '', 'area', 'placeholder="How did it feel? Did it work for you? Would you buy it again?"')}
        <button type="submit" class="btn-primary">Save rating & review</button>
      </form>
    </div>

    <div class="list-card">
      ${linkUrl ? `<a class="list-row" style="text-decoration:none;color:inherit" href="${esc(linkUrl)}" target="_blank" rel="noopener noreferrer"><span class="pill-badge teal">${ico('progress')}</span><span class="row-body"><b>Product link</b><small>${esc(urlHost(linkUrl))}</small></span><span class="chev">${ico('chevRight')}</span></a>` : ''}
      ${listRow('Usage history', `${dates.length} day${dates.length === 1 ? '' : 's'} used${dates.length ? ' · Last ' + dates.at(-1) : ''}`, `usageHistory('${t.id}')`, `<span class="pill-badge blue">${ico('clock')}</span>`)}
      ${t.Expiry ? listRow('Expiry date', `${t.Expiry} · ${left < 0 ? 'Expired' : left + ' days left'}`, `productForm('${t.id}','${returnTo}')`, `<span class="pill-badge orange">${ico('today')}</span>`) : ''}
      ${listRow('Purchase history', 'Dated purchases linked to Money', `productPurchaseHistory('${t.id}')`, `<span class="pill-badge teal">${ico('wallet')}</span>`)}
    </div>`

  main.querySelector('#reviewForm').onsubmit = e => {
    e.preventDefault()
    const x = Object.fromEntries(new FormData(e.target))
    t.Rating = x.Rating ? num(x.Rating) : ''
    t.Review = (x.Review || '').trim()
    t.notes = t.Review
    save('Review saved', 'chimes')
    productDetail(t.id, returnTo)
  }
  window.scrollTo(0, 0)
}

function products() {
  const all = items('Product')
  const types = [...new Set(all.map(t => productType(t)))]
  if (shelfFilter !== 'All' && !types.includes(shelfFilter)) shelfFilter = 'All'
  const shown = shelfFilter === 'All' ? all : all.filter(t => productType(t) === shelfFilter)
  const grouped = new Map()
  for (const t of shown) {
    const k = productType(t)
    if (!grouped.has(k)) grouped.set(k, [])
    grouped.get(k).push(t)
  }
  const purchases = shelfPurchases()
  const monthSpent = sum(purchases.filter(t => t.date?.slice(0, 7) === day.slice(0, 7)&&t.date<=now()), t => t.Amount)
  const totalSpent = sum(purchases.filter(t=>t.date<=now()), t => t.Amount)

  formView = { title: 'Product shelf', backAction: 'closeSheet()' }
  main.innerHTML = `${subTop('Product shelf', btn(ico('plus'), "productForm('','shelf')", 'top-add'), 'closeSheet()')}
    <div class="product-summary-grid">
      <button type="button" class="product-summary-card" onclick="productPurchaseHistory()">
        <small>Total spent</small>
        <b>${moneyFmt(totalSpent)}</b>
      </button>
      <button type="button" class="product-summary-card" onclick="productPurchaseHistory('',true)">
        <small>This month</small>
        <b>${moneyFmt(monthSpent)}</b>
      </button>
    </div>
    ${types.length > 1
      ? `<div class="filter-strip">${['All', ...types].map(tp => btn(esc(tp === 'All' ? `All (${all.length})` : tp), `shelfFilter='${attr(tp)}';products()`, 'filter-chip ' + (shelfFilter === tp ? 'on' : ''))).join('')}</div>`
      : ''}
    ${all.length
      ? [...grouped].map(([type, list]) => `
          <div class="shelf-head"><span>${esc(type)}</span><em>${list.length} item${list.length === 1 ? '' : 's'}</em></div>
          <div class="shelf-card">
            ${list.map(t => {
              const meta = productMeta(t)
              const qty = formatQty(t)
              const stars = starText(t.Rating)
              const rev = (t.Review || t.notes || '').trim()
              return `<button type="button" class="shelf-row" onclick="productDetail('${t.id}','shelf')">
                ${productThumb(t)}
                <span class="shelf-meta">
                  <span class="shelf-name">${esc(t.name)}${t.locked ? `<span class="tag green">Using</span>` : ''}</span>
                  <span class="shelf-sub">${esc([qty, type].filter(Boolean).join(' · '))}</span>
                  ${rev ? `<span class="shelf-review">${esc(rev)}</span>` : ''}
                </span>
                <span class="shelf-right">
                  <div class="shelf-price">${shelfPurchases(t.id).length} purchases</div>
                  <div class="shelf-stars ${stars ? '' : 'empty'}">${stars || 'Rate'}</div>
                </span>
              </button>`
            }).join('')}
          </div>`).join('')
      : `<div class="card" style="text-align:center;padding:34px 20px">
          <span class="pill-badge green" style="width:56px;height:56px;margin:0 auto 14px">${ico('leaf')}</span>
          <h2>Your shelf is empty</h2>
          <small style="margin:6px 0 18px">Add your moisturizers, cleansers, sunscreens, soaps, or any product you use.</small>
          ${btn('＋ Add your first product', "productForm('','shelf')", 'btn-primary')}
        </div>`}`
  window.scrollTo(0, 0)
}
function usageHistory(id) {
  const p = byId(id)
  sheet(p.name, productDays(p).reverse().map(d => listRow(d, 'Usage recorded', `day='${d}';products()`)).join('') || `<div class="empty">No usage recorded yet.</div>`)
}
function comparePhotos() {
  const a = sorted('Photo').filter(t => t.photo)
  if (a.length < 2) return sheet('Before & after', `<div class="empty">Add at least two dated progress photos first.</div>${btn('Add photo', "edit('Photo')", 'btn-primary')}`)
  const side = i => `<div>${choose('side' + i, 'Photo ' + (i + 1), a.map(t => ({ ...t, name: t.date + ' · ' + t.name })), a[i ? 0 : a.length - 1].id)}<img alt="Progress photo"></div>`
  sheet('Before & after', `<div class="compare-grid">${side(0)}${side(1)}</div>`)
  main.querySelectorAll('select').forEach(s => {
    s.onchange = () => { s.closest('div').querySelector('img').src = byId(s.value)?.photo || '' }
    s.onchange()
  })
}
function water() {
  daily('Health')
}
function daily(k) {
  if(k === 'Health'){ page=1; panel=2; route=''; render(); scrollTo(0,0); return }
  const names = {
    Journal: ['mood', 'energy', 'stress', 'gratitude', 'win', 'mistakes', 'lesson', 'tomorrow', 'journal'],
    Health: ['bedtime', 'wake-up', 'sleep hours', 'water ml', 'weight kg', 'measurements', 'waist cm', 'chest cm', 'meals', 'calories', 'protein g', 'energy'],
    Discipline: ['screen minutes', 'distractions', 'procrastination', 'what helped']
  }[k]
  sheet(k, names.map(n => field(n, n[0].toUpperCase() + n.slice(1), log()[n], /hours| kg| ml| g$|calories|minutes| cm/.test(n) ? 'number' : ['bedtime', 'wake-up'].includes(n) ? 'time' : ['journal', 'meals', 'tomorrow'].includes(n) ? 'area' : 'text')).join(''), x => {
    if (x.bedtime && x['wake-up'] && !x['sleep hours']) {
      const mins = s => +s.slice(0, 2) * 60 + +s.slice(3)
      x['sleep hours'] = +(((mins(x['wake-up']) - mins(x.bedtime) + 1440) % 1440) / 60).toFixed(2)
    }
    update(x)
    finish(k + ' saved')
  })
}

/* Suggestions Library */
const careList = { 'Morning skincare': 'Morning', 'Brush teeth': 'Morning', 'Take a bath': 'Morning', 'Hair wash': 'Morning', 'Conditioner': 'Morning', 'Body lotion': 'Morning', 'Shave or trim': 'Morning', 'Haircut': 'Afternoon', 'Trim nails': 'Afternoon', 'Hair care': 'Evening', 'Night skincare': 'Night', 'Brush before sleep': 'Night', 'Floss': 'Night' }
const practiceList = { 'English practice': 'Morning', 'Read for 15 minutes': 'Morning', 'Learn five words': 'Morning', 'Start a conversation': 'Afternoon', 'Practice posture': 'Afternoon', 'Study session': 'Afternoon', 'Tidy my desk': 'Evening', 'Laundry': 'Evening', 'Limit social media': 'Night' }
function library(area) {
  const a = area === 'Care' ? careList : practiceList
  sheet('Suggestions',
    `<div class="btn-row" style="margin-bottom:10px">${btn('Personal care', "library('Care')", 'btn-soft ' + (area === 'Care' ? 'on' : 'neutral'))}${btn('Growth', "library('Growth')", 'btn-soft ' + (area !== 'Care' ? 'on' : 'neutral'))}</div>` +
    Object.entries(a).map(([n, t], i) => checkOpt('r' + i, `${n} · ${t}`, false)).join(''),
    x => {
      for (const [i, [name, time]] of Object.entries(a).entries()) {
        if (x['r' + i] && !S.tasks.some(t => t.name === name && !t.end)) {
          S.tasks.push({ id: uid(), name, category: area === 'Care' ? 'Care' : (/english|conversation/i.test(name) ? 'Speak' : /read|study/i.test(name) ? 'Focus' : 'Other'), area, time, days: '0123456', from: day })
        }
      }
      finish('Habits added')
    }, 'Add selected'
  )
}

/* Challenges */
const presets = ['25-day holiday transformation', '30-day fitness', '30-day fluent English', '7-day confidence', 'Custom']
const challengeDates = t => datesBetween(t.date, t.Deadline || add(t.date, 29))
function challenges() {
  sheet('Challenges', btn('＋ Start a challenge', 'challengeForm()', 'btn-primary') + (items('Challenge').map(t => challengeCard(t)).join('') || `<div class="empty">No challenges yet.</div>`))
}
function challengeForm(id) {
  const t = byId(id) || {}
  sheet('Challenge',
    field('preset', 'Template', t.preset || 'Custom', presets) +
    field('name', 'Name', t.name) +
    field('date', 'First day', t.date || day, 'date', 'required') +
    field('length', 'Days', t.length || (t.Deadline ? spanDays(t.date, t.Deadline) + 1 : 25), 'number', 'required max=365') +
    field('notes', 'Daily action', t.notes, 'area') +
    (id ? `<div class="btn-row">${btn('Delete', `drop('${id}')`, 'btn-soft danger')}</div>` : ''),
    x => {
      if (!Number.isInteger(+x.length) || +x.length < 1) return toast('Use 1–365 days')
      x.name = x.name.trim() || (x.preset === 'Custom' ? '' : x.preset)
      if (!x.name) return toast('Name your challenge')
      const v = { ...t, ...x, Deadline: add(x.date, +x.length - 1), kind: 'Challenge', id: id || uid() }
      if (id) Object.assign(t, v); else S.items.unshift(v)
      finish('Challenge saved')
    }
  )
  main.querySelector('[name=preset]').onchange = e => {
    const v = e.target.value
    main.querySelector('[name=length]').value = parseInt(v) || 30
    main.querySelector('[name=name]').value = v === 'Custom' ? '' : v
  }
}
function challengeCard(t) {
  const ds = challengeDates(t), n = ds.filter(d => log(d).checks?.includes(t.id)).length
  const left = ds.at(-1) ? spanDays(now(), ds.at(-1)) + 1 : 0
  const pct = Math.round(n / (ds.length || 1) * 100)
  return `<div class="card">
    <div class="row">
      <button type="button" class="row-body" style="flex:1" onclick="challengeForm('${t.id}')"><b>${esc(t.name)}</b>${t.notes ? `<small>${esc(t.notes)}</small>` : ''}</button>
      <span class="tag teal">${n}/${ds.length}</span>
    </div>
    <div class="progress-bar" style="margin:12px 0 8px"><i style="width:${pct}%"></i></div>
    <div class="row">
      <small>${left > 0 ? left + ' days left' : 'Finished'}</small>
      <div class="btn-row" style="margin:0">
        ${ds.includes(day) ? btn(log().checks?.includes(t.id) ? '✓ Done' : 'Check in', `checkIn('${t.id}')`, 'btn-soft ' + (log().checks?.includes(t.id) ? 'on' : '')) : ''}
        ${btn('History', `challengeHistory('${t.id}')`, 'btn-soft neutral')}
      </div>
    </div>
  </div>`
}
function activeChallenges() {
  return items('Challenge').filter(t => challengeDates(t).includes(day)).map(challengeCard).join('')
}
function challengeHistory(id) {
  const t = byId(id)
  sheet(t.name, `<div class="heat">${challengeDates(t).map((d, i) => btn(i + 1, `day='${d}';closeSheet();challenges()`, log(d).checks?.includes(id) ? 'hit' : d < now() ? 'miss' : '')).join('')}</div><p class="subtle-note">Teal = complete, Coral = missed. Tap any day to log it.</p>`)
}
function checkIn(id) {
  const a = new Set(log().checks || [])
  if (a.has(id)) a.delete(id); else a.add(id)
  update({ checks: [...a] })
  save('Progress updated')
  if (formView?.title === 'Challenges') challenges(); else render()
}

/* Generic Collections (Skills, Projects, Goals, Photos, Money, etc.) */
const topics = {
  Product: ['Category', 'Price', 'Opened', 'Expiry', 'Routine', 'Frequency', 'Remaining', 'Rating'],
  Goal: ['Category', 'Horizon', 'Deadline', 'Progress %', 'Next step'],
  Skill: ['Progress %', 'Next step', 'Resources', 'Roadmap'],
  Study: ['Minutes', 'Produced', 'Learned'],
  Application: ['Type', 'Company', 'Status', 'Follow-up'],
  Project: ['Deadline', 'Status', 'Link'],
  Transaction: ['Type', 'Amount', 'Category'],
  Vocabulary: ['Meaning', 'Example'],
  Reading: ['Type', 'Pages', 'Minutes', 'Learned'],
  Social: ['Action', 'Outcome'],
  Wardrobe: ['Category'],
  Photo: ['Category'],
  Milestone: ['Category'],
  HabitNote: ['Value', 'Unit']
}
const titles = { Product: 'Products', Skill: 'Skills', Photo: 'Progress photos', 'Vision photo': 'Vision board', Vocabulary: 'Vocabulary', Transaction: 'Transactions', Reading: 'Reading & notes', Study: 'Study sessions', Social: 'Social practice', Wardrobe: 'Wardrobe & outfits', HabitNote: 'Personal logs', Milestone: 'Milestones' }
const options = { Horizon: ['Custom', '30 days', '90 days', '1 year'], Product: ['Skincare', 'Hair', 'Oral care', 'Body', 'Grooming', 'Other'], Photo: ['Physique', 'Skin', 'Hair', 'Other'], Goal: ['Career', 'Finance', 'Physique', 'Lifestyle', 'Confidence', 'Other'], Application: ['Job', 'Internship', 'Freelance'], Transaction: ['Income', 'Expense'], Reading: ['Book', 'Article', 'Course', 'Note'], Wardrobe: ['Clothing', 'Outfit', 'Inspiration'] }

function itemField(t, k, f) {
  const type = (f === 'Horizon' ? options.Horizon : ['Category', 'Type'].includes(f) ? options[k] : null) ||
    (['Deadline', 'Opened', 'Expiry', 'Follow-up'].includes(f) ? 'date' : ['Rating', 'Price', 'Progress %', 'Amount', 'Minutes', 'Pages'].includes(f) ? 'number' : ['Produced', 'Learned', 'Resources', 'Roadmap'].includes(f) ? 'area' : 'text')
  return field(f, f === 'Roadmap' ? 'Roadmap (one step per line)' : f === 'Rating' ? 'Rating (out of 5)' : f, t[f], type, f === 'Rating' ? 'max=5' : f === 'Progress %' ? 'max=100' : f === 'Amount' ? 'required' : '')
}
function edit(k, id) {
  if (k === 'Challenge') return challengeForm(id)
  if (k === 'Product') return id ? productDetail(id) : productForm()
  const t = byId(id) || {}
  const media = ['Wardrobe', 'Product', 'Photo', 'Vision photo'].includes(k)
  sheet(k,
    field('name', k === 'Vocabulary' ? 'Word' : 'Name', t.name, 'text', 'required') +
    field('date', k === 'Product' ? 'Purchase date' : 'Date', t.date || day, 'date', 'required') +
    (topics[k] || []).map(f => itemField(t, k, f)).join('') +
    (['Project', 'Study', 'Milestone'].includes(k) ? choose('skill', 'Related skill', items('Skill'), t.skill) : '') +
    field('notes', 'Notes', t.notes, 'area') +
    (media ? (t.photo ? `<img class="preview-img" src="${t.photo}" alt="">` : '') + `<label>Image (optional, under 8 MB)<input type="file" accept="image/*" id="photo"></label>` : '') +
    (id ? `<div class="btn-row">${btn('Delete', `drop('${id}')`, 'btn-soft danger')}</div>` : ''),
    async x => {
      const f = $('#photo')?.files[0]
      if (f && (!f.type.startsWith('image/') || f.size > 8000000)) return toast('Choose an image under 8 MB')
      if (['Photo', 'Vision photo'].includes(k) && !t.photo && !f) return toast('Choose a photo')
      if (x.Expiry && x.Expiry < x.date) return toast('Expiry date precedes purchase date')
      if (x.Horizon && x.Horizon !== 'Custom') x.Deadline = add(x.date, x.Horizon === '1 year' ? 365 : parseInt(x.Horizon))
      const v = { ...t, ...x, kind: k, id: id || uid(), photo: f ? await fileData(f) : t.photo }
      if (id) Object.assign(t, v); else S.items.unshift(v)
      finish(k + ' saved')
    }
  )
}
function drop(id) {
  if (!confirm('Delete this entry?')) return
  S.items = S.items.filter(t => t.id !== id)
  finish('Deleted')
}
function stepToggle(id, i) {
  const t = byId(id), completed = new Set(t.completed || [])
  const steps = t.Roadmap.split('\n').filter(Boolean), key = steps[i]
  if (completed.has(key)) completed.delete(key); else completed.add(key)
  t.completed = [...completed]
  t['Progress %'] = Math.round(100 * steps.filter(s => completed.has(s)).length / steps.length)
  save('Step updated')
  render()
}
function collection(k) {
  const a = sorted(k)
  const lines = a.map(t => {
    const detail = [t.date, byId(t.skill)?.name, ...(topics[k] || []).filter(f => t[f] && f !== 'Roadmap').map(f => `${f} ${t[f]}`), t.notes].filter(Boolean)
    if (k === 'Skill') detail.push(sum(items('Study').filter(x => x.skill === t.id), x => x.Minutes) + ' min logged')
    if (t.Deadline && t.Deadline < now() && +t['Progress %'] !== 100 && !/done|complete/i.test(t.Status || '')) detail.push('Overdue')
    const lead = t.photo ? `<img class="row-thumb" loading="lazy" src="${t.photo}" alt="">` : ''
    const prog = t['Progress %'] ? `<div style="padding:0 16px 12px"><div class="progress-bar purple"><i style="width:${Math.min(100, num(t['Progress %']))}%"></i></div></div>` : ''
    const steps = t.Roadmap ? t.Roadmap.split('\n').filter(Boolean).map((s, i) => btn(`<span class="habit-circle">${ico('check')}</span><span>${esc(s)}</span>`, `stepToggle('${t.id}',${i})`, 'skill-step ' + (t.completed?.includes(s) ? 'on' : ''))).join('') : ''
    return listRow(esc(t.name), esc(detail.join(' · ')), `edit('${k}','${t.id}')`, lead) + prog + steps
  })
  return `<div class="sec-head"><h2>${esc(titles[k] || k + 's')}</h2>${btn('＋ Add', `edit('${k}')`, 'link-btn')}</div>
    <div class="list-card">
      ${lines.length ? lines.slice(0, 4).join('') + (a.length > 4 ? `<details><summary>View ${a.length - 4} more</summary>${lines.slice(4).join('')}</details>` : '') : `<div class="empty">Nothing added yet.</div>`}
    </div>`
}

/* Vision & Settings */
function personal() {
  sheet('My vision & targets',
    field('affirmation', 'Daily affirmation', S.affirmation, 'area') +
    field('manifesto', 'Personal manifesto', S.manifesto, 'area') +
    field('future', 'The person I’m becoming', S.future, 'area') +
    field('lifestyle', 'Ideal lifestyle', S.lifestyle, 'area') +
    field('physique', 'Physical goals', S.physique, 'area') +
    field('letter', 'A letter from my future self', S.letter, 'area') +
    field('income', `Monthly income target (${curSym()})`, S.income, 'number') +
    field('savings', `Monthly savings target (${curSym()})`, S.savings, 'number') +
    checkOpt('xp', 'Show levels and XP in Timeline', S.xp),
    x => { Object.assign(S, x, { xp: !!x.xp }); finish('Vision saved') }
  )
}

function preferences() {
  sheet('Profile',
    (S.avatar ? `<img class="preview-img" src="${S.avatar}" style="width:92px;height:92px;border-radius:50%;object-fit:cover;margin:0 auto 12px" alt="Avatar">` : '') +
    field('name', 'Your name', S.name ?? '', 'text', 'maxlength=24') +
    `<label>Profile photo (optional, under 2 MB)<input type="file" accept="image/*" id="avatarFile"></label>` +
    (S.avatar ? `<div class="btn-row">${btn('Remove photo', 'delete S.avatar;save("Photo removed");preferences()', 'btn-soft danger')}</div>` : ''),
    async x => {
      const f = $('#avatarFile')?.files[0]
      if (f) {
        if (!f.type.startsWith('image/') || f.size > 2000000) return toast('Choose an image under 2 MB')
        S.avatar = await fileData(f)
      }
      S.name = x.name.trim()
      finish('Profile saved')
    }
  )
}

function currencyForm() {
  sheet('Currency',
    `<div class="list-card" style="box-shadow:none;background:var(--surface-2)">
      ${CURRENCIES.map(c => listRow(
        `${c.symbol} · ${c.label.split(' · ')[0]}`,
        c.label.split(' · ')[1],
        `S.currency='${c.symbol}';save('Currency set to ${c.symbol}');settings()`,
        `<span class="pill-badge ${curSym() === c.symbol ? 'green' : 'neutral'}" style="font-weight:700;font-size:16px">${c.symbol}</span>`,
        curSym() === c.symbol ? `<span class="tag green">Active</span>` : `<span class="chev">${ico('chevRight')}</span>`
      )).join('')}
    </div>`
  )
}

function settings() {
  sheet('Settings',
    `<div class="list-card" style="box-shadow:none;background:var(--surface-2)">
      ${listRow('Profile & avatar', esc(S.name || 'You'), 'preferences()', `<span class="pill-badge teal">${ico('gear')}</span>`)}
      ${listRow('Currency', `${curSym()} · ${CURRENCIES.find(c => c.symbol === curSym())?.label || 'Custom'}`, 'currencyForm()', `<span class="pill-badge green">${ico('wallet')}</span>`)}
      ${listRow('Pinned cards', 'Customize your 2×2 Summary grid', 'pinForm()', `<span class="pill-badge purple">${ico('growth')}</span>`)}
      ${listRow('Sounds', S.sound ? 'On' : 'Off', 'S.sound=!S.sound;save("Updated");settings()', `<span class="pill-badge orange">${ico('mic')}</span>`)}
      ${listRow('Reminders', window.Android?(S.androidReminders?'Android reminders on':'Android reminders off'):'Notifications while app is open', 'notifications()', `<span class="pill-badge blue">${ico('clock')}</span>`)}
      ${listRow('Export week', 'Download activity JSON for review', 'exportWeek()', `<span class="pill-badge green">${ico('download')}</span>`)}
      ${listRow('Tracking start',fmtLong(trackingStart()),'trackingStartForm()',`<span class="pill-badge teal">${ico('today')}</span>`)}
      ${listRow('Day starts at',dayStartLabel(),'dayBoundaryForm()',`<span class="pill-badge purple">${ico('clock')}</span>`)}
      ${listRow('Full backup', 'Includes photos, journals & recordings', "download(S,'backup')", `<span class="pill-badge teal">${ico('download')}</span>`)}
      ${listRow('Export routines', 'Editable habits JSON', "download({tasks:S.tasks.filter(t=>!t.end)},'routines')", `<span class="pill-badge neutral">${ico('check')}</span>`)}
      ${listRow('App updates', window.Android?'Android 1.2 · feature release 15':'Feature release 15', 'checkUpdate()', `<span class="pill-badge coral">${ico('progress')}</span>`)}
    </div>
    <label>Restore backup or import routines<input type="file" accept=".json" onchange="restore(this)"></label>
    <p class="subtle-note">Your data stays on this device. Save a full backup before uninstalling or switching devices. Android reminder times can be delayed by battery saving; open the app regularly to refresh the next 7 days.</p>`
  )
}

/* Reports, Export, Backup, Reminders */
function legacyReport(ds) {
  const logs = ds.map(d => log(d))
  const all = ds.flatMap(d => sessions(d))
  const tr = items('Transaction').filter(t => ds.includes(t.date))
  const money = k => sum(tr.filter(t => t.Type === k), t => t.Amount)
  const routines = ds.filter(d => d <= now()).flatMap(d => tasks(d).map(t => ({ time: t.time, done: done(t, d) })))
  return {
    habits: routines.length,
    done: routines.filter(t => t.done).length,
    focus: sum(logs, l => l.focus),
    speaking: sum(logs, l => l.voice),
    workouts: all.filter(t => t.status === 'Completed').length,
    partial: all.filter(t => t.status === 'Partial').length,
    skipped: all.filter(t => t.status === 'Skipped').length,
    rest: all.filter(t => t.status === 'Rest').length,
    income: money('Income'),
    expenses: money('Expense'),
    sleep: avg(logs, 'sleep hours'),
    screen: avg(logs, 'screen minutes'),
    water: avg(logs, 'water ml'),
    skills: items('Skill').map(t => ({ name: t.name, minutes: sum(items('Study').filter(x => x.skill === t.id && ds.includes(x.date)), x => x.Minutes) })),
    routines: periods.map(time => ({ time, missed: routines.filter(t => !t.done && t.time === time).length }))
  }
}
function download(obj, name) {
  if(window.Android){Android.saveJson(JSON.stringify(obj,null,2),`Not There Yet-${name}-${day}.json`);return}
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }))
  a.download = `Not There Yet-${name}-${day}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
function exportWeek() {
  const ds = week()
  const days = ds.map(d => {
    const { clip, recordings, journal, win, mood, lesson, tomorrow, gratitude, stress, mistakes, ...data } = log(d)
    return {
      date: d, ...data, score: score(d),
      habits: tasks(d).map(t => ({ name: t.name, done: done(t, d) })),
      products: items('Product').filter(t => productDays(t).includes(d)).map(t => t.name),
      challenges: items('Challenge').filter(t => log(d).checks?.includes(t.id)).map(t => t.name)
    }
  })
  download({ days, summary: report(ds), entries: S.items.filter(t => ds.includes(t.date) && !['Photo', 'Vision photo', 'Wardrobe', 'Social', 'HabitNote'].includes(t.kind)).map(({ photo, ...t }) => t) }, 'week')
  toast('Exported · Review before sharing')
}
async function restore(input) {
  try {
    const v = JSON.parse(await input.files[0].text())
    if (!Array.isArray(v.tasks) || !v.tasks.every(t => typeof t.name === 'string' && typeof t.days === 'string' && /^[a-z0-9-]+$/i.test(t.id) && periods.includes(t.time))) throw Error()
    if (v.version === 1 && Array.isArray(v.items) && v.days) {
      if (!Object.keys(v.days).every(d => /^\d{4}-\d\d-\d\d$/.test(d))) throw Error()
      if (!v.items.every(t => /^[a-z0-9-]+$/i.test(t.id) && (!t.photo || /^data:image\/[\w.+-]+;base64,[\w+/=]+$/.test(t.photo)))) throw Error()
      if (!confirm('Replace all local data with this backup?')) return
      download(S, 'before-restore')
      S = v
      applySavedDayBoundary()
    } else if (!v.version) {
      if (!confirm(`Import ${v.tasks.length} routines? Matching IDs update existing habits.`)) return
      for (const t of v.tasks) {
        const old = S.tasks.find(x => x.id === t.id)
        if (old) Object.assign(old, t)
        else S.tasks.push({ ...t, from: t.from || day })
      }
    } else throw Error()
    finish('Imported')
  } catch { toast('Invalid Not There Yet file') }
}
async function checkUpdate() {
  try {
    if(window.Android)return toast('Install a newer APK to update. Keep this app installed to retain your data.')
    await reg.update()
    if (reg.waiting) { reg.waiting.postMessage('apply'); return }
    toast('Already up to date')
  } catch { toast('Open Start Not There Yet to check for updates') }
}
function reminders() {
  const tm = new Date().toTimeString().slice(0, 5)
  for (const t of tasks(now())) {
    const rt = t.at || t.remind
    if (rt === tm && !done(t, now()) && !alerted.has(now() + t.id)) {
      alerted.add(now() + t.id)
      toast(t.name)
      cue('notify')
      if (window.Notification?.permission === 'granted') reg?.showNotification('Not There Yet', { body: t.name, tag: t.id })
    }
  }
}
async function notifications() {
  if(window.Android){S.androidReminders=!S.androidReminders;save('');Android.enableReminders(S.androidReminders);syncAndroidReminders();return toast(S.androidReminders?'Android reminders enabled':'Android reminders off')}
  if (!window.Notification) return toast('In-app alerts only on this device')
  const p = await Notification.requestPermission()
  toast(p === 'granted' ? 'Notifications enabled' : 'In-app reminders only')
}

/* Main Render Loop & Live Tick */
function renderNav() {
  const keys = ['today', 'body', 'growth', 'vision', 'progress']
  nav.innerHTML = `<div class="nav-inner">${tabs.map((t, i) => btn(ico(keys[i]) + `<span>${t}</span>`, `go(${i})`, page === i && !route ? 'selected' : '')).join('')}</div>`
}
function render() {
  if (!S) return
  ensureSimple()
  formView = null
  if (route) {
    main.innerHTML = route === 'care' ? carePage() : route === 'workouts' ? workoutPage() : route === 'habits' ? habitsPage() : heatPage()
  } else {
    main.innerHTML = [summaryView, bodyTab, growthTab, visionTab, progressTab][page]()
  }
  renderNav()
}
function tick() {
  if (!S) return
  reminders()
  if (!formView && now() !== lastDate) {
    if (day === lastDate){day=now();if(route==='heat'&&consistencyMonth===lastDate.slice(0,8)+'01')consistencyMonth=day.slice(0,8)+'01'}
    lastDate = now()
    syncAndroidReminders()
    if(typeof checkpointAfterSave==='function')checkpointAfterSave()
    render()
  }
  const t = S.timer
  if (!t) return
  if (!remaining(t)) {
    const l = log(t.day)
    S.days[t.day] = { ...l, topic: t.topic || l.topic, focus: num(l.focus) + num(t.min) }
    gRecordFocus(t,num(t.min))
    delete S.timer
    save('Focus complete', 'chimes')
    if (formView?.title === 'Deep work') timer()
    else if (!recording) render()
  } else {
    document.querySelectorAll('#count,.digits').forEach(e => { e.textContent = clockText(t) })
    document.querySelectorAll('[data-focus-total]').forEach(e => { e.textContent = focusTotalText(e.dataset.focusTotal) })
  }
}
setInterval(tick, 1000)

/* Growth 6.0 — practice, focus, day-wise logs and personal money */
const gTopics = ['Articulation', 'Storytelling', 'Confidence', 'Conversation', 'Interviews', 'Vocabulary', 'Other']
const gPresets = [
  ['Read a book', 'Focus'], ['Learn new vocabulary', 'Speak'],
  ['Practice articulation', 'Speak'], ['Practice storytelling', 'Speak'],
  ['Speak English for 10 minutes', 'Speak'], ['Revise my notes', 'Focus']
]
let gQuery = '', gTopic = 'All', gSearchKind = 'GrowthNote'
let gReviewIds = [], gReviewIndex = 0, gReviewShown = false, gReviewAgain = []
let gMoneyMode = 'Month', gMoneyFrom = '', gMoneyTo = ''
const gTasks = (d = day) => tasks(d).filter(t => !['Care', 'Workout'].includes(category(t)))
const gItems = k => sorted(k)
const gEmpty = text => '<div class="g-empty">'+esc(text)+'</div>'
const gBtn = (label, action, icon = 'plus', cls = '') => btn(ico(icon)+esc(label), action, 'g-button '+cls)
const gHead = (title, action = '', label = '＋ Add') => '<div class="sec-head"><h2>'+esc(title)+'</h2>'+(action ? btn(esc(label),action,'link-btn') : '')+'</div>'
const gCard = html => '<section class="g-card">'+html+'</section>'
const gMetric = (label, value) => '<div class="g-metric"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div>'
function gPut(kind, data, id) {
  const old = byId(id)
  if (old) Object.assign(old, data)
  else S.items.unshift({...data, id:uid(), kind})
}
function gDelete(id) {
  if (!confirm('Delete this entry?')) return
  S.items = S.items.filter(t=>t.id!==id)
  finish('Entry deleted')
}
function growthProgress() {
  const all=gTasks(),v=all.filter(t=>done(t)).length,p=all.length?Math.round(v/all.length*100):0
  return '<div class="growth-progress"><div class="row"><span>'+v+' of '+all.length+' Growth habits complete</span><span>'+p+'%</span></div><div class="progress-bar" role="progressbar" aria-label="Growth habits complete" aria-valuenow="'+p+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+p+'%"></i></div></div>'
}
function growthTab() {
  const views=[gPractice,gFocus,gDaily,gMoney]
  const content=(views[panel]||views[0])()
  return topBrand()+pageHead('Growth',true)+growthProgress()+segmented(['Practice','Focus','Daily logs','Money'],panel,i=>'panel='+i+';render()')+content+
    '<div class="g-footer">'+btn('Earlier Growth records','gLegacy()','link-btn')+'</div>'
}
function gLegacy() {
  sheet('Earlier Growth records','<p class="subtle-note">Your earlier records remain available here.</p>'+['Skill','Study','Project','Application','Wardrobe','Reading'].map(collection).join(''))
}
function gPractice() {
  const habits=gTasks().filter(t=>category(t)==='Speak')
  const words=items('Vocabulary'),notes=items('GrowthNote')
  return '<div class="desktop-grid"><div>'+
    '<section class="g-feature speech"><span class="g-feature-icon">'+ico('mic')+'</span><span class="g-eyebrow">PRACTICE YOUR VOICE</span><h2>Sound more like yourself.</h2><p>Record, listen back, and try again.</p>'+gBtn('Start speaking','voice()','mic','primary')+
    '<div class="g-feature-foot"><span>'+speakingMinutes()+' min today</span>'+btn('Recordings · '+clips().length,'listenBack()','link-btn')+'</div></section>'+
    gHead('Your practice habits','gHabit()')+'<div class="list-card">'+(habits.length?taskRows(habits):gEmpty('Choose the habits that help you become a better speaker.'))+'</div>'+
    '<div class="btn-row">'+gBtn('Choose starter habits','gHabitPresets()','plus')+gBtn('Saved habits',"openHabitLibrary('saved')",'book')+'</div>'+
    gHead('Vocabulary','gWordForm()')+gCard('<div class="g-statline">'+gMetric('Words saved',words.length)+gMetric('Need revision',words.filter(w=>w.reviewState!=='remembered').length)+'</div><p class="subtle-note">Recall the meaning before revealing it.</p><div class="btn-row">'+gBtn('Revise words','gReviewStart()','book','primary')+gBtn('Word library',"gLibrary('Vocabulary')",'book')+'</div>')+
    '</div><div>'+
    gHead('Learning notebook',"gNoteForm()")+gCard('<span class="g-section-icon purple">'+ico('book')+'</span><h2>Keep what you want to use.</h2><p>Save a tip, a video link, or your own explanation. Find it when you need it.</p><div class="btn-row">'+gBtn('Open notebook',"gLibrary('GrowthNote')",'book')+gBtn('Revise pinned notes','gReviseNotes()','check')+'</div>'+
    notes.slice(0,2).map(n=>listRow(esc(n.name),esc(n.Topic||'Other'),"gNoteDetail('"+n.id+"')")).join(''))+
    gBookshelf()+
    '</div></div>'
}
function gHabitPresets() {
  sheet('Choose practice habits',gPresets.map(([name],i)=>checkOpt('p'+i,name,false)).join('')+'<p class="subtle-note">Selected habits repeat daily. Edit their time and weekdays at any point.</p>',x=>{
    let added=0
    gPresets.forEach(([name,category],i)=>{
      if(x['p'+i]&&!S.tasks.some(t=>t.name===name&&!t.end)){
        S.tasks.push({id:uid(),name,category,area:'Growth',days:'0123456',from:day,time:'Morning',freq:'daily'});added++
      }
    })
    finish(added+' habits added')
  },'Add selected')
}
function setGHabitTime(val, el) {
  const input = main.querySelector('[name=time]')
  if (input) input.value = val
  main.querySelectorAll('.gh-time .freq-chip').forEach(b => b.classList.toggle('on', b === el))
}
function setGHabitFreq(val, el) {
  const modeInput = main.querySelector('[name=freqMode]')
  const everyBox = $('#ghEveryWrap')
  const daysBox = $('#ghDaysWrap')
  if (modeInput) modeInput.value = val
  if (everyBox) everyBox.style.display = val === 'every' ? 'flex' : 'none'
  if (daysBox) daysBox.style.display = val === 'days' ? 'grid' : 'none'
  main.querySelectorAll('.gh-freq .freq-chip').forEach(b => b.classList.toggle('on', b === el))
  if (val === 'every') everyBox?.querySelector('input')?.focus()
}

function legacyGrowthHabitEditor(id='',cat='Speak',bookId='') {
  const t=S.tasks.find(t=>t.id===id)||{days:'0123456',time:bookId?'Night':'Morning',category:cat,readingBookId:bookId,name:bookId?'Read '+(byId(bookId)?.name||'a book'):'',freq:'daily'}
  const curTime=periods.includes(t.time)?t.time:(bookId?'Night':'Morning')
  const curCat=['Speak','Focus','Other'].includes(category(t))?category(t):cat
  const curFreq=t.freq==='every'&&num(t.everyDays)>1?'every':(t.days==='0123456'?'daily':'days')
  const curEvery=num(t.everyDays)>1?Math.round(num(t.everyDays)):2
  sheet(id?'Edit habit':'New habit',
    field('name','Habit name',t.name,'text','required maxlength=100 placeholder="e.g. Wake up at 8 AM, Read 10 pages"')+
    '<label>When</label>'+
    '<input type="hidden" name="time" value="'+curTime+'">'+
    '<div class="care-freq-row gh-time">'+periods.map(p=>'<button type="button" class="freq-chip '+(curTime===p?'on':'')+'" onclick="setGHabitTime(\''+p+'\',this)">'+p+'</button>').join('')+'</div>'+
    '<label>How often?</label>'+
    '<input type="hidden" name="freqMode" value="'+curFreq+'">'+
    '<div class="care-freq-row gh-freq">'+
      [['daily','Daily'],['every','Every few days'],['days','Pick weekdays']].map(([v,l])=>'<button type="button" class="freq-chip '+(curFreq===v?'on':'')+'" onclick="setGHabitFreq(\''+v+'\',this)">'+l+'</button>').join('')+
    '</div>'+
    '<div id="ghEveryWrap" class="every-wrap" style="display:'+(curFreq==='every'?'flex':'none')+'">'+
      '<span>Every</span><input name="everyDays" type="number" min="2" max="365" step="1" value="'+curEvery+'" aria-label="Repeat every N days"><span>days</span>'+
    '</div>'+
    '<div id="ghDaysWrap" class="g-weekdays" style="margin-top:8px;display:'+(curFreq==='days'?'grid':'none')+'">'+
      [1,2,3,4,5,6,0].map(i=>checkOpt('d'+i,['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i],t.days.includes(String(i)))).join('')+
    '</div>'+
    '<details class="more-fields">'+
      '<summary>More options (area, book, cue, reminder)</summary>'+
      '<div class="more-fields-body">'+
        field('category','Area',curCat,['Speak','Focus','Other'])+
        choose('readingBookId','Linked book (optional)',items('Book'),t.readingBookId)+
        '<p class="subtle-note">Tap this habit in Today to open the book, update your page and save what you learned. Saving a reading entry can complete the linked habit for that date.</p>'+
        habitCueOptions(t)+
        field('at','Reminder time (optional)',t.at||t.remind,'time')+
      '</div>'+
    '</details>'+
    (id?'<div class="btn-row" style="justify-content:center;margin-top:12px">'+btn('Stop tracking',"stopHabit('"+id+"')",'btn-soft danger')+'</div>':''),
    x=>{
      const name=x.name.trim()
      if(!name)return toast('Enter a habit name')
      const mode=x.freqMode||'daily'
      let days='0123456',everyDays='',freq='daily',startFrom=id?(t.from||day):day
      if(mode==='days'){
        days=range(7).filter(i=>x['d'+i]).join('')
        if(!days)return toast('Choose at least one day')
        freq=days==='0123456'?'daily':'days'
      }else if(mode==='every'){
        everyDays=Math.max(2,Math.min(365,Math.round(num(x.everyDays)||2)))
        freq='every'
        startFrom=day
      }
      if(id)t.end=day
      const key=uid()
      S.tasks.push({
        ...x,
        name,
        id:key,
        chain:t.chain||id||key,
        category:x.category||curCat,
        area:'Growth',
        time:x.time||curTime,
        at:x.at||'',
        remind:x.at||'',
        days,
        from:startFrom,
        freq,
        everyDays,
        readingBookName:byId(x.readingBookId)?.name||''
      })
      if(id)for(const d of Object.keys(S.days))if(d>=day&&log(d)[id])log(d)[key]=true
      finish(freq==='every'?'Every '+everyDays+' days':'Habit saved')
    })
}
function gWordForm(id='') {
  const t=byId(id)||{}
  sheet(id?'Edit word':'New word',field('name','Word',t.name,'text','required maxlength=100')+field('Meaning','Meaning',t.Meaning,'area','required')+field('Example','Use it in a sentence',t.Example,'area')+
    field('notes','Memory hint (optional)',t.notes,'area')+(id?gBtn('Delete word',"gDelete('"+id+"')",'more'):''),
    x=>{if(!x.name.trim()||!x.Meaning.trim())return toast('Enter a word and meaning');gPut('Vocabulary',{...x,name:x.name.trim(),date:t.date||day},id);finish('Word saved')})
}
function gReviewStart() {
  gReviewIds=[...items('Vocabulary')].sort((a,b)=>Number(a.reviewState==='remembered')-Number(b.reviewState==='remembered')||(a.lastReviewed||'').localeCompare(b.lastReviewed||'')).map(w=>w.id)
  gReviewIndex=0;gReviewAgain=[];gReviewShown=false;gReviewCard()
}
function gReviewCard() {
  const w=byId(gReviewIds[gReviewIndex])
  if(!w)return sheet('Revision complete','<div class="g-review"><span class="pill-badge green">'+ico('check')+'</span><h2>Good practice.</h2><p>'+gReviewIds.length+' words reviewed · '+gReviewAgain.length+' to revisit.</p>'+
    (gReviewAgain.length?gBtn('Try those again','gReviewIds=[...gReviewAgain];gReviewAgain=[];gReviewIndex=0;gReviewShown=false;gReviewCard()','book','primary'):'')+gBtn('Back to Practice','closeSheet()','chevLeft')+'</div>')
  sheet('Vocabulary revision','<div class="g-review"><small>WORD '+(gReviewIndex+1)+' OF '+gReviewIds.length+'</small><h1>'+esc(w.name)+'</h1>'+
    (gReviewShown?'<p class="g-meaning">'+esc(w.Meaning||'No meaning saved. Edit this word to add one.')+'</p><blockquote>'+esc(w.Example||'Try using this word in your own sentence.')+'</blockquote><small>'+esc(w.notes||'')+'</small><div class="btn-row">'+gBtn('Review again','gReviewMark(false)','book')+gBtn('Remembered','gReviewMark(true)','check','primary')+'</div>':
    '<p>Can you explain it and use it in a sentence?</p>'+gBtn('Reveal meaning','gReviewShown=true;gReviewCard()','book','primary'))+
    btn('Edit word',"gWordForm('"+w.id+"')",'link-btn')+'</div>')
}
function gReviewMark(ok) {
  if(day>now())return toast('Choose Today before recording vocabulary practice')
  const w=byId(gReviewIds[gReviewIndex]);if(!w)return
  w.reviewState=ok?'remembered':'again';w.lastReviewed=new Date().toISOString();w.lastReviewedDay=day
  update({vocabularyReviews:[...new Set([...(log().vocabularyReviews||[]),w.id])]})
  if(!ok)gReviewAgain.push(w.id)
  save('');gReviewIndex++;gReviewShown=false;gReviewCard()
}

function gNoteForm(id='') {
  const t=byId(id)||{}
  sheet(id?'Edit learning note':'New learning note',
    field('name','Title',t.name,'text','required maxlength=150')+
    field('Topic','Topic',t.Topic,gTopics)+field('Link','Video or article link (optional)',t.Link,'url')+
    field('notes','What matters? Write it in your own words.',t.notes,'area','required')+
    checkOpt('pinned','Pin for revision',t.pinned)+(id?gBtn('Delete note',"gDelete('"+id+"')",'more'):''),
    x=>{
      const url=x.Link.trim()?safeUrl(x.Link.trim()):''
      if(x.Link.trim()&&!url)return toast('Use a valid http or https link')
      if(!x.name.trim()||!x.notes.trim())return toast('Add a title and note')
      gPut('GrowthNote',{...x,name:x.name.trim(),Link:url,pinned:!!x.pinned,date:t.date||day},id)
      finish('Note saved')
    })
}
function gNoteDetail(id) {
  const t=byId(id);if(!t)return gLibrary('GrowthNote')
  const url=safeUrl(t.Link||'')
  sheet(t.name,'<span class="tag purple">'+esc(t.Topic||'Other')+'</span><div class="g-note-body">'+esc(t.notes||'')+'</div>'+
    (url?'<a class="g-source" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+ico('progress')+'Open source · '+esc(urlHost(url))+'</a>':'')+
    '<div class="btn-row">'+gBtn(t.pinned?'Unpin':'Pin for revision',"byId('"+id+"').pinned=!byId('"+id+"').pinned;save('');gNoteDetail('"+id+"')",'flag')+
    gBtn('Mark revised',"byId('"+id+"').revised=now();save('Note revised');gNoteDetail('"+id+"')",'check')+
    gBtn('Edit',"gNoteForm('"+id+"')",'pen')+'</div><small class="subtle-note">'+(t.revised?'Last revised '+esc(t.revised):'Not revised yet')+'</small>')
}
function gReviseNotes() {
  const a=items('GrowthNote').filter(n=>n.pinned).sort((a,b)=>(a.revised||'').localeCompare(b.revised||''))
  sheet('Pinned for revision',a.length?a.map(t=>listRow(esc(t.name),esc([t.Topic,t.revised?'Revised '+t.revised:'Not revised yet'].join(' · ')),"gNoteDetail('"+t.id+"')")).join(''):
    gEmpty('Pin notes in your notebook to find them here.'))
}
function gLibrary(kind) {
  gSearchKind=kind;gQuery='';gTopic='All'
  const title={Vocabulary:'Word library',GrowthNote:'Learning notebook',Book:'Books & notes'}[kind]
  sheet(title,'<div class="g-library-tools"><input type=search aria-label="Search library" placeholder="Search your saved entries…" oninput="gQuery=this.value;gLibraryResults()">'+
    (kind==='GrowthNote'?'<select aria-label="Filter topic" onchange="gTopic=this.value;gLibraryResults()">'+['All',...gTopics].map(t=>'<option>'+t+'</option>').join('')+'</select>':'')+
    '</div>'+gBtn('Add new',kind==='Vocabulary'?'gWordForm()':kind==='Book'?'gBookForm()':'gNoteForm()','plus')+'<div id=gLibraryResults></div>')
  gLibraryResults()
}
function gLibraryResults() {
  const target=$('#gLibraryResults');if(!target)return
  const query=gQuery.trim().toLowerCase()
  const a=gItems(gSearchKind).filter(t=>(gTopic==='All'||t.Topic===gTopic)&&[t.name,t.notes,t.Meaning,t.Example,t.author].join(' ').toLowerCase().includes(query))
  target.innerHTML=a.length?a.map(t=>listRow(esc(t.name),esc(gSearchKind==='Vocabulary'?(t.Meaning||'Add a meaning'):gSearchKind==='Book'?(t.status||'Reading'):(t.Topic||'Other')+(t.pinned?' · Pinned':'')),
    (gSearchKind==='Vocabulary'?'gWordForm':gSearchKind==='Book'?'gBookPage':'gNoteDetail')+"('"+t.id+"')")).join(''):gEmpty('No entries found.')
}
function gDaily() {
  const personal=gItems('HabitNote').filter(t=>t.date===day),social=gItems('Social').filter(t=>t.date===day)
  return '<div class="g-intro"><h2>A little evidence of your day.</h2><p>Write when something matters. Come back to any date.</p></div><div class="desktop-grid"><div>'+
    screenTimeCard()+gHead('Personal logs',"gLogForm('HabitNote')")+gCard(personal.length?personal.map(gDailyRow).join(''):gEmpty('A thought, a win, something difficult, or anything you want to remember.'))+
    gBtn('Search past logs','gLogHistory()','book')+
    '</div><div>'+gHead('Social practice & challenges',"gLogForm('Social')")+
    gCard(social.length?social.map(gDailyRow).join(''):gEmpty('Choose a small real-world challenge. Record how it went if you want.'))+
    '<div class="g-suggestions"><small>TRY SOMETHING SMALL</small>'+['Start a conversation','Tell a short story','Speak up in a group','Practice an introduction'].map((n,i)=>btn(esc(n),'gSocialSuggestion('+i+')','g-chip')).join('')+'</div></div></div>'
}
function gDailyRow(t) {
  return listRow(esc(t.name),esc(t.kind==='Social'?([t.Status||'Planned',t.Outcome].filter(Boolean).join(' · ')):(t.notes||t.Value||'Open entry')),
    "gLogForm('"+t.kind+"','"+t.id+"')",'<span class="pill-badge '+(t.kind==='Social'?'orange':'purple')+'">'+ico(t.kind==='Social'?'flag':'pen')+'</span>')
}
function gSocialSuggestion(i) {
  const name=['Start a conversation','Tell a short story','Speak up in a group','Practice an introduction'][i]
  gLogForm('Social','',name)
}
function gLogForm(kind,id='',suggestion='') {
  const t=byId(id)||{},social=kind==='Social'
  sheet(id?'Edit entry':social?'Social practice':'Personal log',
    field('name',social?'Your challenge':'Title',t.name||suggestion,'text','required maxlength=160')+
    field('date','Date',t.date||day,'date','required')+
    (social?field('Status','Status',t.Status,['Planned','Done','Skipped','Not attempted'])+field('Outcome','How did it go?',t.Outcome,'area'):'')+
    field('notes',social?'What will you try next?':'Write whatever matters',t.notes,'area')+
    (!social&&(t.Value||t.Unit)?'<small>Previous value · '+esc([t.Value,t.Unit].filter(Boolean).join(' '))+'</small>':'')+
    (id?gBtn('Delete entry',"gDelete('"+id+"')",'more'):''),
    x=>{if(!x.name.trim())return toast('Enter a title');gPut(kind,{...x,name:x.name.trim()},id);finish('Entry saved')})
}
let gLogQuery=''
function gLogHistory() {
  gLogQuery=''
  sheet('Personal & social history','<input type=search aria-label="Search logs" placeholder="Search titles, notes or a date…" oninput="gLogQuery=this.value;gLogResults()"><div id=gLogResults></div>')
  gLogResults()
}
function gLogResults() {
  const target=$('#gLogResults');if(!target)return
  const a=S.items.filter(t=>['HabitNote','Social'].includes(t.kind)&&[t.name,t.date,t.notes,t.Outcome].join(' ').toLowerCase().includes(gLogQuery.toLowerCase())).sort((a,b)=>(b.date||'').localeCompare(a.date||''))
  target.innerHTML=a.length?a.map(t=>'<small class="g-history-date">'+esc(t.date)+'</small>'+gDailyRow(t)).join(''):gEmpty('No matching entries.')
}
function gFocus() {
  const t=S.timer
  const completed=gItems('FocusSession')
  const todays=completed.filter(x=>x.date===day)
  return '<div class="desktop-grid"><div><section class="g-feature focus"><span class="g-feature-icon">'+ico('headphones')+'</span><span class="g-eyebrow">MAKE ROOM TO DO THE WORK</span><h2>'+(t?esc(t.topic||'Your focus session'):'One thing at a time.')+'</h2><p>'+(t?(t.left?'Paused':'In progress')+' · <span class="digits">'+clockText(t)+'</span>':'Study, build something, or prepare for an opportunity.')+'</p>'+
    gBtn(t?'Open session':'Start focusing','timer()','headphones','primary')+
    '<div class="g-feature-foot"><span>'+deepWorkMinutes()+' min today</span>'+btn('Correct logged time','gManualFocus()','link-btn')+'</div></section>'+
    gHead('Learning habits',"gHabit('','Focus')")+'<div class="list-card">'+(gTasks().filter(t=>category(t)==='Focus').length?taskRows(gTasks().filter(t=>category(t)==='Focus')):gEmpty('Add a study or learning habit if you want one.'))+'</div>'+
    '</div><div>'+gHead('Learning links','gResourceForm()')+gCard(gItems('LearningLink').map(t=>{
      const url=safeUrl(t.Link||'')
      return '<div class="g-resource">'+(url?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer"><b>'+esc(t.name)+'</b><small>'+esc(urlHost(url))+'</small></a>':'<b>'+esc(t.name)+'</b>')+
      btn('Edit',"gResourceForm('"+t.id+"')",'link-btn')+'</div>'
    }).join('')||gEmpty('Keep the course, tutorial or practice site you actually use.'))+
    gHead('Recent sessions')+gCard(completed.slice(0,5).map(t=>listRow(esc(t.name),esc(t.date+' · '+t.Minutes+' min'+(t.notes?' · '+t.notes:'')),"gSessionNote('"+t.id+"')")).join('')||gEmpty('Finished sessions save automatically. A takeaway is optional.'))+'</div></div>'
}
function gResourceForm(id='') {
  const t=byId(id)||{}
  sheet('Learning link',field('name','Title',t.name,'text','required')+field('Link','URL',t.Link,'url','required')+(id?gBtn('Delete',"gDelete('"+id+"')",'more'):''),
    x=>{const url=safeUrl(x.Link);if(!url||!x.name.trim())return toast('Enter a title and a valid http(s) link');gPut('LearningLink',{...x,name:x.name.trim(),Link:url,date:t.date||day},id);finish('Link saved')})
}
function gSessionNote(id) {
  const t=byId(id);if(!t)return
  sheet('Session takeaway','<small>'+esc(t.date)+' · '+t.Minutes+' min</small><h2>'+esc(t.name)+'</h2>'+field('notes','What did you learn or finish? (optional)',t.notes,'area'),
    x=>{t.notes=x.notes;finish('Takeaway saved')})
}
function gManualFocus() {
  sheet('Correct focus time',field('focus','Total minutes on '+fmt(day),log().focus||0,'number'),
    x=>{update({focus:num(x.focus)});finish('Time updated')})
}

const gMinor = x => Math.round(num(x)*100)
const gTxAmount = t => (t.Type==='Income'?1:t.Type==='Expense'?-1:0)*gMinor(t.Amount)
function gMoneyDates() {
  if(gMoneyMode==='Week')return week()
  if(gMoneyMode==='Year')return datesBetween(day.slice(0,4)+'-01-01',day.slice(0,4)+'-12-31')
  if(gMoneyMode==='Custom')return datesBetween(gMoneyFrom||day,gMoneyTo||day)
  return monthDays(day)
}
function gBalance(at=day) {
  const a=S.bankAccount
  if(!a||at<a.date)return null
  return (gMinor(a.balance)+sum(items('Transaction').filter(t=>t.date>=a.date&&t.date<=at),gTxAmount))/100
}
function gMoney() {
  const ds=gMoneyDates(),from=ds[0],to=ds.at(-1)
  const list=gItems('Transaction').filter(t=>t.date>=from&&t.date<=to)
  const income=sum(list.filter(t=>t.Type==='Income'),t=>gMinor(t.Amount))/100
  const spent=sum(list.filter(t=>t.Type==='Expense'),t=>gMinor(t.Amount))/100
  const balance=gBalance()
  const cats=new Map()
  list.filter(t=>t.Type==='Expense').forEach(t=>{const key=t.Category||'Other';cats.set(key,(cats.get(key)||0)+gMinor(t.Amount))})
  return '<div class="desktop-grid"><div><section class="g-bank"><div class="row"><span>'+ico('wallet')+' '+esc(S.bankAccount?.name||'My bank account')+'</span>'+btn('Edit','gAccountForm()','link-btn')+'</div><small>Balance on '+fmt(day)+'</small><strong>'+(balance===null?'Set your balance':moneyFmt(balance,true))+'</strong>'+
    '<p>'+(S.bankAccount?'Starting balance '+moneyFmt(num(S.bankAccount.balance),true)+' · '+esc(S.bankAccount.date):'Enter a starting balance, then add your transactions.')+'</p>'+
    '<div class="btn-row">'+gBtn('Add expense',"gTransactionForm('','Expense')",'plus','primary')+gBtn('Add income',"gTransactionForm('','Income')",'plus')+'</div></section>'+
    gHead('Spending overview')+segmented(['Week','Month','Year','Custom'],['Week','Month','Year','Custom'].indexOf(gMoneyMode),i=>"gMoneyMode='"+['Week','Month','Year','Custom'][i]+"';render()")+
    (gMoneyMode==='Custom'?'<div class="g-date-range"><label>From<input type=date aria-label="From date" value="'+(gMoneyFrom||day)+'" onchange="gMoneyFrom=this.value;render()"></label><label>To<input type=date aria-label="To date" value="'+(gMoneyTo||day)+'" onchange="gMoneyTo=this.value;render()"></label></div>':'')+
    gCard('<small>'+esc(from||'Choose dates')+' – '+esc(to||'')+'</small><div class="g-statline money">'+gMetric('Income',moneyFmt(income))+gMetric('Expenses',moneyFmt(spent))+gMetric('Net',moneyFmt(income-spent))+'</div>'+
    ([...cats].sort((a,b)=>b[1]-a[1]).map(([key,value])=>'<div class="g-expense-cat"><div class="row"><b>'+esc(key)+'</b><span>'+moneyFmt(value/100)+'</span></div><div class="progress-bar"><i style="width:'+(spent?value/(spent*100)*100:0)+'%"></i></div></div>').join('')||gEmpty('No expenses in this period.'))+
    '<small class="subtle-note">Starting balance is not counted as income. Reports use the transaction dates you enter.</small>')+
    '</div><div>'+gHead('Transactions','gTransactionForm()')+gCard('<div class="g-scroll-list">'+(list.map(t=>listRow(esc(t.name),esc(t.date+' · '+(t.Category||'Other')),"gTransactionForm('"+t.id+"')",
      '<span class="g-tx-icon '+(t.Type==='Income'?'income':'expense')+'">'+ico(t.Type==='Income'?'plus':'wallet')+'</span>',
      '<b class="g-tx-value '+(t.Type==='Income'?'income':'expense')+'">'+(t.Type==='Income'?'+':'−')+moneyFmt(num(t.Amount),true)+'</b>')).join('')||gEmpty('No transactions in this period.'))+'</div>')+
    gHead('Money-making experiments','gMethodForm()')+gCard(gItems('MoneyMethod').map(gMethodRow).join('')||gEmpty('Try an idea for a defined period, then record whether it worked.'))+
    '<small class="subtle-note">Manual tracker. The app does not connect to your bank.</small></div></div>'
}
function gAccountForm() {
  const t=S.bankAccount||{}
  sheet('Starting bank balance',field('name','Account label',t.name||'My bank account','text','required')+field('balance','Starting balance ('+curSym()+')',t.balance,'number','required step=0.01')+
    field('date','Starting date',t.date||day,'date','required')+
    '<p class="subtle-note">Enter the balance before the transactions on this date. Transactions from this date onward update it. Older transactions stay in reports but do not change this balance.</p>',
    x=>{if(!x.name.trim())return toast('Enter an account label');S.bankAccount={name:x.name.trim(),balance:num(x.balance),date:x.date};finish('Starting balance saved')})
}
function gTransactionForm(id='',type='Expense') {
  const t=byId(id)||{}
  sheet(id?'Edit transaction':'New transaction',field('name','What was it for?',t.name,'text','required maxlength=150')+
    field('Type','Type',t.Type||type,['Expense','Income'])+field('Amount','Amount ('+curSym()+')',t.Amount,'number','required step=0.01')+
    field('date','Date',t.date||day,'date','required')+field('Category','Category',t.Category||'Other',[...new Set(['Food','Transport','Shopping','Personal care','Learning','Bills','Work','Gift','Other',...(t.Category?[t.Category]:[])])])+
    field('notes','Notes (optional)',t.notes,'area')+(id?gBtn('Delete transaction',"gDelete('"+id+"')",'more'):''),
    x=>{if(gMinor(x.Amount)<=0||!x.name.trim())return toast('Enter a description and an amount above zero');gPut('Transaction',{...x,name:x.name.trim(),Amount:gMinor(x.Amount)/100},id);finish('Transaction saved')})
}
function gMethodRow(t) {
  const end=t.Deadline||add(t.date,Math.max(0,num(t.duration)-1))
  const left=spanDays(now(),end)+1
  return listRow(esc(t.name),esc((t.Status||'Exploring')+' · '+(left>0?left+' days left':'Time to review')+' · '+t.date+' → '+end),
    "gMethodForm('"+t.id+"')",'<span class="pill-badge orange">'+ico('target')+'</span>')
}
function gMethodForm(id='') {
  const t=byId(id)||{}
  sheet(id?'Review experiment':'New money-making experiment',
    field('name','Method or idea',t.name,'text','required maxlength=150')+
    field('approach','What will you try?',t.approach,'area')+field('date','Start date',t.date||day,'date','required')+
    field('duration','Trial duration · days',t.duration||14,'number','required max=365 step=1')+
    field('Status','Status',t.Status,['Exploring','Trying','Worked','Did not work','Stopped'])+
    field('Link','Useful link (optional)',t.Link,'url')+
    field('result','What happened?',t.result,'area')+field('notes','Lessons & next decision',t.notes,'area')+
    '<small class="subtle-note">Results do not change your balance. Add any earnings or costs as transactions.</small>'+
    (id?gBtn('Delete experiment',"gDelete('"+id+"')",'more'):''),
    x=>{
      if(!x.name.trim()||!Number.isInteger(+x.duration)||+x.duration<1)return toast('Enter a name and 1–365 days')
      const url=x.Link.trim()?safeUrl(x.Link):''
      if(x.Link.trim()&&!url)return toast('Enter a valid http(s) link')
      gPut('MoneyMethod',{...x,name:x.name.trim(),Link:url,Deadline:add(x.date,+x.duration-1)},id);finish('Experiment saved')
    })
}

const gPrompts={
 'English conversation':'Explain something you did today as if you were talking to a friend.',
 'Explain a new idea':'Explain one thing you learned to someone completely new to it.',
 'Use five new words':'Choose words from your library and use them in a short conversation.',
 'Tell a story':'Set the scene, describe a challenge, say what changed, and finish with why it mattered.',
 'Start a conversation':'Practice a greeting, an open question, and a thoughtful follow-up.',
 'Practice without fillers':'Explain a familiar topic slowly. Pause silently when you need to think.',
 'Mock interview':'Tell me about yourself, then describe one thing you have built or learned.',
 'Body language':'Practice an introduction while standing comfortably and speaking at a steady pace.',
 'Public speaking':'Make one clear point, support it with an example, and finish with a takeaway.',
 Custom:'Pick your own topic or use something from your notebook.'
}
function legacyGrowthVoice() {
  const l=log()
  sheet('Speaking studio',
    '<p class="g-studio-intro">Choose an exercise. Speak naturally. Listen back.</p>'+
    field('drill','Practice',l.drill||drills[0],drills)+
    '<div id=gPromptHint class="g-prompt">'+esc(gPrompts[l.drill||drills[0]])+'</div>'+
    field('prompt','Your topic (optional)',l.prompt)+
    '<div class="live-wave">'+[18,30,42,24,46,32,20,38,28,16].map(h=>'<i style="height:'+h+'px"></i>').join('')+'</div>'+
    '<div class="btn-row">'+gBtn('Start recording','recordVoice(this)','mic','primary')+gBtn('Compare recordings','listenBack()','headphones')+'</div>'+
    '<small class="subtle-note">Microphone access is optional. Recordings stop after 5 minutes.</small>'+
    (l.recordings?.length||l.clip?'<audio controls src="'+(l.recordings?.[0]?.src||l.clip)+'"></audio>':'')+
    '<details class="more-fields"><summary>Practice notes & time</summary><div class="more-fields-body">'+
    field('voice','Minutes today',l.voice||0,'number')+field('feedback','One thing to improve',l.feedback,'area')+'</div></details>',
    x=>{if(!recording){update({...x,voice:num(x.voice)});finish('Practice saved')}})
  main.querySelector('[name=drill]').onchange=e=>$('#gPromptHint').textContent=gPrompts[e.target.value]||''
}
function gRecordFocus(t,minutes) {
  const id=uid()
  S.items.unshift({id,kind:'FocusSession',name:t.topic||'Focused work',date:t.day,Minutes:minutes,notes:''})
  S.lastFocusId=id;S.pendingFocusReview=id
}
function timer() {
  const t=S.timer,finished=byId(S.pendingFocusReview)
  if(!t&&finished){
    return sheet('Session finished','<div class="g-review"><span class="pill-badge purple">'+ico('check')+'</span><h2>'+finished.Minutes+' minutes invested.</h2><p>'+esc(finished.name)+'</p></div>'+
      field('notes','What did you learn or finish? (optional)',finished.notes,'area')+
      gBtn('Skip note',"delete S.pendingFocusReview;save('');closeSheet()",'chevRight'),
      x=>{finished.notes=x.notes;delete S.pendingFocusReview;finish('Session saved')},'Save takeaway')
  }
  sheet('Deep work',t?
    '<div class="g-review"><small>'+esc(t.topic||'Focused work')+'</small><div class="timer-face" id=count>'+clockText(t)+'</div><p>'+(t.left?'Paused':'Stay with this one thing.')+'</p></div>'+
      '<div class="btn-row">'+gBtn(t.left?'Resume':'Pause','pauseFocus()','clock','primary')+gBtn('Finish early','gFinishFocus()','check')+
      gBtn('Cancel session','gCancelFocus()','more')+'</div>':
    '<p class="g-studio-intro">What deserves your attention?</p>'+field('topic','One thing to work on',log().topic,'text','maxlength=150 placeholder="e.g. Learn JavaScript, prepare an interview"')+
    '<div class="btn-row">'+[25,45,60].map(n=>btn(n+' min',"main.querySelector('[name=length]').value="+n,'btn-soft purple')).join('')+'</div>'+
    field('length','Session length · minutes',25,'number','max=600')+gBtn('Start focus session','startTimer()','headphones','primary'))
}
function gFinishFocus() {
  const t=S.timer;if(!t)return
  const minutes=Math.round(focusElapsedMs(t)/60000*100)/100
  if(minutes<=0)return toast('No time elapsed yet. Cancel to discard the session.')
  const l=log(t.day);S.days[t.day]={...l,focus:num(l.focus)+minutes,topic:t.topic||l.topic}
  gRecordFocus(t,minutes);delete S.timer;save('Focus saved','chimes');timer()
}
function gCancelFocus() {
  if(!confirm('Discard this session without logging time?'))return
  delete S.timer;save('Session cancelled');timer()
}

function legacyHabitRouter(id='',cat='Other',subcat=''){
 const t=S.tasks.find(t=>t.id===id)
 if(t && (t.workoutSchedule || category(t)==='Workout'))return workoutHabitForm(id)
 if(!id&&cat==='Workout')return workoutHabitForm()
 if(t&&!['Care','Workout'].includes(category(t)))return gHabit(id)
 if(!id&&page===2)return gHabit('',cat==='Focus'?'Focus':'Speak')
 return originalHabitForm(id,cat,subcat)
}

function legacyNewHabit(){if(page===2)return gHabit();originalNewHabit()}
function gLastRead(bookId,asOf=day) {
  return items('BookEntry').filter(e=>e.bookId===bookId&&e.date<=asOf&&Number.isInteger(+e.page)&&+e.page>0)
    .sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt||'').localeCompare(a.createdAt||''))[0]||null
}
function gBookshelf() {
  const books=gItems('Book')
  return gHead('Books & reading','gBookForm()')+gCard(
    books.length?books.map(b=>{
      const entries=items('BookEntry').filter(e=>e.bookId===b.id)
      return listRow(esc(b.name),esc([b.author,gLastRead(b.id)&&'Last read · page '+gLastRead(b.id).page,entries.length+' reading '+(entries.length===1?'entry':'entries')].filter(Boolean).join(' · ')),
        "gBookPage('"+b.id+"')",'<span class="pill-badge teal">'+ico('book')+'</span>')
    }).join(''):gEmpty('Add a book. Tap it whenever you have something to remember.')
  )
}
function gBookForm(id='') {
  const t=byId(id)||{}
  sheet(id?'Edit book':'Add a book',
    field('name','Book name',t.name,'text','required maxlength=200')+
    field('author','Author',t.author,'text','maxlength=150'),
    x=>{
      if(!x.name.trim())return toast('Enter a book name')
      let key=id||uid()
      if(id)Object.assign(t,{name:x.name.trim(),author:x.author.trim()})
      else S.items.unshift({id:key,kind:'Book',name:x.name.trim(),author:x.author.trim(),date:day})
      save(id?'Book updated':'Book added')
      gBookPage(key)
    },id?'Save book':'Add book')
}
function gBookPage(id,entryId='',habitId='') {
  const book=byId(id)
  if(!book||book.kind!=='Book')return closeSheet()
  const entry=byId(entryId)
  const entries=gItems('BookEntry').filter(e=>e.bookId===id)
  const when=entry?.date||day
  const last=gLastRead(id)
  const sourceHabit=S.tasks.find(t=>t.id===habitId)
  sheet(book.name,
    '<div class="book-heading"><span class="pill-badge teal">'+ico('book')+'</span><div><h2>'+esc(book.name)+'</h2><small>'+esc(book.author||'')+'</small></div>'+btn('Edit book',"gBookForm('"+id+"')",'link-btn')+'</div>'+
    '<div class="btn-row">'+btn('Set reading habit',"gHabit('','Focus','"+id+"')",'btn-soft')+'</div>'+
    (sourceHabit?'<p class="subtle-note">'+esc(sourceHabit.name)+' · '+esc(linkedHabitCue(sourceHabit))+'<br>Save your page or takeaway to complete this habit for the reading date.</p>':'')+
    (last?'<div class="book-bookmark">'+ico('book')+'<span>Last read <b>Page '+num(last.page)+'</b></span><small>'+esc(fmt(last.date))+'</small></div>':'')+
    '<div class="book-entry-title"><h2>'+(entry?'Edit your entry':'What did you learn today?')+'</h2><p>Capture an idea, a quote, or how you’ll use what you read.</p></div>'+
    field('date','Reading date',when,'date','required')+
    field('page','Read up to page',entry?.page??'','number','step=1 placeholder="'+(last?'Previously page '+num(last.page):'Page number')+'"')+
    field('notes','Your takeaway (optional)',entry?.notes||'','area')+
    '<button type="submit" class="btn-primary">'+(entry?'Save changes':'Save reading entry')+'</button>'+
    (entry?'<div class="btn-row">'+gBtn('New entry',"gBookPage('"+id+"')",'plus')+
    gBtn('Delete entry',"gDeleteBookEntry('"+id+"','"+entryId+"')",'more')+'</div>':'')+
    '<section class="book-history"><div class="sec-head"><h2>Reading entries</h2><small>'+entries.length+'</small></div>'+
    (entries.length?entries.map(e=>btn('<small>'+esc(fmtLong(e.date))+(e.page?' · Page '+num(e.page):'')+'</small><p>'+esc(e.notes)+'</p><span>Edit entry '+ico('chevRight')+'</span>',
      "gBookPage('"+id+"','"+e.id+"','"+habitId+"')",'book-note')).join(''):gEmpty('Your saved entries will appear here, organized by date.'))+
    (book.notes?'<details class="book-original"><summary>Previously saved book notes</summary><p>'+esc(book.notes)+'</p></details>':'')+
    '</section>',
    x=>{
      if(x.page!==''&&(!Number.isInteger(+x.page)||+x.page<1))return toast('Use a whole page number above zero')
      if(!x.notes.trim()&&x.page==='')return toast('Add a page number or a takeaway')
      if(!validLogDate(x.date))return toast('Choose today or an earlier reading date')
      const previousDate=entry?.date,key=entry?.id||uid(),sourceId=habitId||entry?.habitId||''
      const data={bookId:id,name:book.name,date:x.date,notes:x.notes.trim(),page:x.page===''?'':+x.page,habitId:sourceId,createdAt:entry?.createdAt||new Date().toISOString()}
      if(entry)Object.assign(entry,data)
      else S.items.unshift({...data,id:key,kind:'BookEntry'})
      const completed=completeReadingHabit(id,x.date,sourceId,key)
      if(previousDate)syncReadingCompletions(id,previousDate)
      save(completed?'Reading saved · Habit completed':'Reading entry saved')
      gBookPage(id,'',habitId)
    },'')
  // This view keeps its save action next to the editor, above the history.
  const duplicate=main.querySelector('form > button[type=submit]:last-child')
  if(duplicate&&duplicate.textContent==='')duplicate.remove()
  main.querySelector('[name=notes]').placeholder='Today I learned…'
}
function gDeleteBookEntry(bookId,entryId) {
  if(!confirm('Delete this reading entry?'))return
  const d=byId(entryId)?.date
  S.items=S.items.filter(e=>e.id!==entryId)
  if(d)syncReadingCompletions(bookId,d)
  save('Entry deleted');gBookPage(bookId)
}

/* Boot IndexedDB & Service Worker */
const req = indexedDB.open('becoming', 1)
req.onupgradeneeded = () => req.result.createObjectStore('orbit')
req.onsuccess = () => {
  db = req.result
  const r = db.transaction('orbit').objectStore('orbit').get('state')
  r.onsuccess = async () => {
    S = r.result || seed()
    applySavedDayBoundary()
    if(!S.trackingStart){S.trackingStart=now();save('')}
    if (!r.result) save('')
    render()
    tick()
    repairDamagedPhotos()
    syncAndroidReminders()
    if(typeof checkpointAfterSave==='function')checkpointAfterSave()
    if(window.Android?.confirmUpdateReady) Android.confirmUpdateReady()
  }
}
req.onerror = () => { main.innerHTML = '<div class="card"><p>Allow browser storage to open Not There Yet.</p></div>' }

if ('serviceWorker' in navigator && !window.Android) {
  navigator.serviceWorker.register('sw.js').then(r => {
    reg = r
    r.onupdatefound = () => {
      const s = r.installing
      s.onstatechange = () => {
        if (s.state === 'installed' && navigator.serviceWorker.controller) toast('Update ready · Open Settings')
      }
    }
  })
  navigator.serviceWorker.oncontrollerchange = () => location.reload()
}


function applySplitSheet(id) { workoutHabitForm('', id) }

/* Template-linked workout habits. Dates use the existing exclusive end convention. */
function legacyWorkoutHabitEditor(id = '', templateId = '') {
  window.workoutEditingId = id
  const old = S.tasks.find(t => t.id === id)
  const templates = getWorkoutSplits().concat(items('Template'))
  const selected = templateId || old?.workoutTemplateId || ''
  const start = old ? (old.from > now() ? old.from : now()) : add(now(), 1)
  const end = old?.end ? add(old.end, -1) : add(start, 6)
  const selectedDays = old?.days || '0123456'
  const options = templates.map(t => `<option value="${esc(t.id)}" ${t.id === selected ? 'selected' : ''}>${esc(t.name)}</option>`).join('')
  sheet(old ? 'Edit workout schedule' : 'Schedule a workout',
    `<p class="subtle-note">One workout habit, with your saved exercises inside. It appears in Today’s activity on the days you choose.</p>` +
    field('name', 'Habit name', old?.name || 'Daily workout', 'text', 'required maxlength="100"') +
    `<label>Saved workout template<select name="workoutTemplateId" onchange="workoutSchedulePreview()"><option value="">${old?.workoutMoves?.length ? 'Keep saved exercises' : 'Choose a template (optional)'}</option>${options}</select></label>
    <div id="workoutTemplatePreview" class="schedule-preview"></div>
    ${!templates.length ? '<p class="subtle-note">No templates saved yet. Create one in Body → Training → Templates, then link it here. You can also schedule a simple workout habit without one.</p>' : ''}
    <div class="schedule-grid">${field('at', 'Workout time', old?.at || '17:00', 'time', 'required')}${field('from', 'Start date', start, 'date', 'required onchange="workoutScheduleStartChanged()"')}</div>
    <div class="dur-strip">${btn('Today', "workoutScheduleStart(0)", 'filter-chip')}${btn('Tomorrow', "workoutScheduleStart(1)", 'filter-chip')}</div>
    <label>Repeat</label><div class="schedule-week">${[1,2,3,4,5,6,0].map(d => `<label><input type="checkbox" name="wd${d}" ${selectedDays.includes(String(d)) ? 'checked' : ''}><span>${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d]}</span></label>`).join('')}</div>
    <label>Duration<select name="duration" onchange="workoutScheduleDuration()"><option value="1">One day</option><option value="7" ${!old ? 'selected' : ''}>1 week</option><option value="14">2 weeks</option><option value="30">30 days</option><option value="custom" ${old?.end ? 'selected' : ''}>Custom end date</option><option value="ongoing" ${old && !old.end ? 'selected' : ''}>Until I stop it</option></select></label>
    <div id="workoutEndWrap">${field('until', 'Last day (included)', end, 'date', 'required onchange="workoutSchedulePreview()"')}</div>
    <p id="workoutScheduleSummary" class="schedule-preview" aria-live="polite"></p>
    <p class="subtle-note">5 PM is your workout time. Notifications use this time only while the app is open and reminders are enabled.</p>` +
    (old ? btn('Stop this schedule', `stopWorkoutSchedule('${old.id}')`, 'btn-soft danger') : ''),
    x => {
      const days = [0,1,2,3,4,5,6].filter(d => x['wd'+d]).join('')
      if (!x.name.trim()) return toast('Enter a habit name')
      if (!days) return toast('Choose at least one repeat day')
      if (!x.from || !x.at) return toast('Choose a start date and time')
      if (old && x.from < now()) return toast('Edit schedules from today onward to keep your history')
      const until = x.duration === 'ongoing' ? '' : x.until
      if (until && until < x.from) return toast('Last day must be on or after the start date')
      if (until && spanDays(x.from, until) > 3659) return toast('Choose a range shorter than 10 years')
      const template = templates.find(t => t.id === x.workoutTemplateId)
      const moves = template ? workoutTemplateMoves(template) : structuredClone(old?.workoutMoves || [])
      if (until && !datesBetween(x.from,until).some(d => days.includes(String(date(d).getDay())))) return toast('No selected weekdays fall in this date range')
      const candidate = { name:x.name.trim(), category:'Workout', area:'Growth', time:'Evening', at:x.at, remind:x.at, days, freq:'weekly', from:x.from, end:until ? add(until,1) : undefined, workoutSchedule:true, workoutTemplateId:template?.id || '', workoutTemplateName:template?.name || old?.workoutTemplateName || '', workoutMoves:moves }
      if (S.tasks.some(t => t.id !== id && t.workoutSchedule && t.name === candidate.name && t.from === candidate.from && t.end === candidate.end && t.at === candidate.at && t.days === days && JSON.stringify(t.workoutMoves) === JSON.stringify(moves))) return toast('This workout is already scheduled')
      const key = uid()
      if (old) {
        old.end = old.from > now() ? old.from : now()
        for (const d of Object.keys(S.days)) if (d >= candidate.from) {
          if (log(d)[id]) log(d)[key] = true
          if (JSON.stringify(moves) === JSON.stringify(old.workoutMoves) && log(d).workoutChecks?.[id]) log(d).workoutChecks[key] = {...log(d).workoutChecks[id]}
        }
      }
      S.tasks.push({...candidate,id:key,chain:old?.chain || id || key})
      finish('Workout scheduled','chimes')
    }, old ? 'Save schedule' : 'Schedule workout')
  main.querySelectorAll('.schedule-week input').forEach(input => input.onchange = workoutSchedulePreview)
  main.querySelector('[name=at]').onchange = workoutSchedulePreview
  workoutScheduleDuration()
}
function workoutTemplateMoves(t) {
  return t.kind === 'Template' ? (t.moves || []).map(m => ({type:'Gym',text:[m.name,m.sets && m.sets+' sets',m.reps && m.reps+' reps',m.weight && m.weight+' kg'].filter(Boolean).join(' · ')})) : structuredClone(t.items || [])
}
function workoutScheduleStart(offset) {
  main.querySelector('[name=from]').value = add(now(),offset)
  workoutScheduleStartChanged()
}
function workoutScheduleStartChanged() {
  const f = main.querySelector('form')
  if (f.duration.value === 'custom' && f.until.value < f.from.value) f.until.value = f.from.value
  workoutScheduleDuration()
}
function workoutScheduleDuration() {
  const f = main.querySelector('form'), duration = f.duration.value
  $('#workoutEndWrap').hidden = duration === 'ongoing'
  f.until.disabled = duration === 'ongoing'
  f.until.readOnly = !['ongoing','custom'].includes(duration)
  if (!['ongoing','custom'].includes(duration)) f.until.value = add(f.from.value || now(),num(duration)-1)
  workoutSchedulePreview()
}
function workoutSchedulePreview() {
  const f = main.querySelector('form')
  if (!f?.workoutTemplateId) return
  const old = S.tasks.find(t => t.id && t.id === window.workoutEditingId)
  const template = byId(f.workoutTemplateId.value)
  const moves = template ? workoutTemplateMoves(template) : old?.workoutMoves || []
  $('#workoutTemplatePreview').innerHTML = moves.length ? `<b>${moves.length} exercises</b><small>${moves.map(m=>esc(m.text)).join(' · ')}</small>` : '<small>A simple workout habit. Link a template to include an exercise checklist.</small>'
  const days = [...f.querySelectorAll('.schedule-week input:checked')].map(i=>i.name.slice(2))
  const start = f.from.value, until = f.until.value
  const summary = $('#workoutScheduleSummary')
  if (!start || !days.length) { summary.textContent = 'Choose a start date and repeat days.'; return }
  const scheduleDays = f.duration.value === 'ongoing' ? null : datesBetween(start,until).filter(d=>days.includes(String(date(d).getDay())))
  summary.textContent = `${f.at.value || '17:00'} · ${fmt(start)}${scheduleDays ? ' – '+fmt(until)+' · '+scheduleDays.length+' scheduled workouts' : ' · Repeats until you stop it'}`
}
function stopWorkoutSchedule(id) {
  const t = S.tasks.find(t=>t.id===id)
  if (!t || !confirm('Stop this workout from today? Previous completions stay saved.')) return
  t.end = t.from > now() ? t.from : now()
  finish('Workout schedule stopped')
}
function openScheduledWorkout(id) {
  const t = S.tasks.find(t=>t.id===id)
  if (!t) return
  const moves = t.workoutMoves || [], checks = log().workoutChecks?.[id] || {}
  const completed = moves.filter((_,i)=>checks[i]).length
  const due = isDue(t)
  sheet(t.name,
    `<p class="subtle-note">${esc(fmtLong(day))} · ${esc(t.at || '17:00')}<br>${esc(t.workoutTemplateName || 'Workout')}</p>` +
    (!due ? '<p class="subtle-note">This workout is not scheduled on this date.</p>' : '') +
    `<div class="progress-foot"><span>${completed} of ${moves.length} exercises complete</span><span>${moves.length ? Math.round(completed/moves.length*100) : done(t)?100:0}%</span><div class="progress-bar"><i style="width:${moves.length ? completed/moves.length*100 : done(t)?100:0}%"></i></div></div>` +
    (moves.length ? moves.map((m,i)=>`<div class="habit-row ${checks[i]?'done':''}">${btn(`<span class="habit-circle">${ico('check')}</span><span class="habit-text"><b>${esc(m.text)}</b><small>${esc(m.type)}</small></span>`,`toggleScheduledExercise('${id}',${i})`,'habit-toggle')}</div>`).join('') : '<p class="subtle-note">Mark the workout complete when you finish.</p>') +
    (due ? btn(done(t)?'Mark workout incomplete':'Mark entire workout complete',`toggleScheduledWorkout('${id}');openScheduledWorkout('${id}')`,'btn-primary') : '') +
    `<div class="btn-row">${btn('Edit schedule',`workoutHabitForm('${id}')`,'btn-soft')}</div><p class="subtle-note">Exercises are saved with this schedule. Editing or deleting the original template won’t change this checklist.</p>`)
}
function toggleScheduledWorkout(id) {
  if(day>now())return toast('Future workouts are planned; record them on the actual day')
  const t = S.tasks.find(t=>t.id===id)
  if (!t || !isDue(t)) return
  const value = !done(t), checks = Object.fromEntries((t.workoutMoves||[]).map((_,i)=>[i,value]))
  update({[id]:value,workoutChecks:{...(log().workoutChecks||{}),[id]:checks}})
  save(value?'Workout completed':'Workout marked incomplete',value?'chimes':'ding')
}
function toggleScheduledExercise(id,index) {
  if(day>now())return toast('Future workouts are planned; record them on the actual day')
  const t = S.tasks.find(t=>t.id===id)
  if (!t || !isDue(t)) return
  const checks = {...log().workoutChecks?.[id]}
  checks[index] = !checks[index]
  const complete = t.workoutMoves.every((_,i)=>checks[i])
  update({[id]:complete,workoutChecks:{...(log().workoutChecks||{}),[id]:checks}})
  save(complete?'Workout completed':'',complete?'chimes':'ding');openScheduledWorkout(id)
}
function workoutSchedulesCard() {
  const scheduled = S.tasks.filter(t=>t.workoutSchedule && (!t.end || t.end > now())).sort((a,b)=>a.from.localeCompare(b.from))
  return `<div class="sec-head"><h2>Workout schedules</h2>${btn('＋ Schedule','workoutHabitForm()','link-btn')}</div><div class="list-card">${scheduled.length ? scheduled.map(t=>listRow(esc(t.name),esc(`${t.at} · ${freqLabel(t)} · ${fmt(t.from)}${t.end?' – '+fmt(add(t.end,-1)):' · Ongoing'}`),`workoutHabitForm('${t.id}')`)).join('') : '<div class="empty">Choose a template and set when you want to train.</div>'}</div>`
}

function habitCueOptions(t) {
  const seen = new Set(), available = S.tasks.filter(h => {
    const key = h.chain || h.id
    if (key === (t.chain || t.id) || seen.has(key) || (h.end && h.end <= day)) return false
    seen.add(key); return true
  })
  return `<label>After another habit (optional)<select name="afterHabitChain"><option value="">No linked habit</option>${available.map(h=>`<option value="${esc(h.chain||h.id)}" ${t.afterHabitChain===(h.chain||h.id)?'selected':''}>After ${esc(h.name)}</option>`).join('')}</select></label><p class="subtle-note">A cue, not a restriction. You can still read whenever you want.</p>`
}
function linkedHabitCue(t,d=day) {
  if (!t.afterHabitChain) return ''
  const linked = S.tasks.find(h=>(h.chain||h.id)===t.afterHabitChain && isDue(h,d)) || S.tasks.find(h=>(h.chain||h.id)===t.afterHabitChain)
  return linked ? 'After '+linked.name : ''
}
function openReadingHabit(id) {
  const t = S.tasks.find(h=>h.id===id), book = byId(t?.readingBookId)
  if (!book || book.kind!=='Book') { toast('Choose a saved book for this habit');gHabit(id);return }
  gBookPage(book.id,'',id)
}
function completeReadingHabit(bookId,d,sourceId='',entryId='') {
  if(!validLogDate(d))return false
  const linked = dayTasks(d).filter(h=>h.readingBookId===bookId && h.type!=='Avoid')
  const source=S.tasks.find(t=>t.id===sourceId)
  const targets = sourceId ? linked.filter(h=>h.id===sourceId||source&&habitChain(h)===habitChain(source)) : linked.length===1 ? linked : []
  if (!targets.length) return false
  const l={...log(d)},sources={...(l.habitCompletionSources||{})}
  for(const t of targets){if(entryId&&(!l[t.id]||sources[t.id]?.kind==='reading'))sources[t.id]={kind:'reading',bookId,entryIds:[...new Set([...(sources[t.id]?.entryIds||[]),entryId])]};l[t.id]=true}
  l.habitCompletionSources=sources;S.days[d]=l
  return true
}

/* One editor for new and existing habits, independent of their creation screen. */
let habitReordering = false
const habitOrderKey = t => t.chain || t.id
function compareHabitOrder(a,b) {
  const order = S.habitOrder || [], ai = order.indexOf(habitOrderKey(a)), bi = order.indexOf(habitOrderKey(b))
  return (ai < 0 ? Number.MAX_SAFE_INTEGER : ai) - (bi < 0 ? Number.MAX_SAFE_INTEGER : bi)
}
function habitForm(id='',cat='Other',subcat='',preset={}) {
  const old=S.tasks.find(t=>t.id===id)
  if(old&&(latestHabit(old).id!==old.id||isSavedHabit(old)))return habitLibraryDetail(old.id)
  const t=old || preset.template || {name:preset.bookId?'Read '+(byId(preset.bookId)?.name || 'a book'):cat==='Workout'?'Daily workout':'',category:cat,subcat,days:'0123456',time:cat==='Workout'?'Evening':'Morning',at:cat==='Workout'?'17:00':'',readingBookId:preset.bookId||'',workoutTemplateId:preset.templateId||''}
  const kind=old||preset.template?category(t):cat
  const start=old?.from>now()?old.from:(!old&&!preset.mode&&cat==='Workout'?add(now(),1):now())
  const repeat=t.freq==='every'&&num(t.everyDays)>1?'interval':(t.days||'0123456')==='0123456'?'daily':'weekdays'
  const duration=old?(t.end?'custom':'ongoing'):(!preset.mode&&cat==='Workout'?'7':'ongoing')
  const templates=getWorkoutSplits().concat(items('Template'))
  const templateOptions=templates.map(x=>`<option value="${esc(x.id)}" ${x.id===t.workoutTemplateId?'selected':''}>${esc(x.name)}</option>`).join('')
  sheet(preset.mode==='resume'?'Resume habit':preset.mode==='replace'?(kind==='Speak'?'Switch practice':'Replace habit'):old?'Edit habit':'New habit',
    (preset.mode?'<p class="hl-form-note">'+(preset.mode==='resume'?'Resume this saved habit with its original links. Paused days stay unscheduled.':'The old habit stays saved. Choose your new practice below; it starts with its own progress.')+'</p>':'')+
    field('name','Habit name',t.name,'text','required maxlength="100" placeholder="e.g. Read after brushing"')+
    field('category','Section',kind,categories)+'<p id="habitSectionHint" class="section-help"></p>'+
    `<section class="habit-link-panel"><label>Open this habit in<select name="linkedAction"><option value="none">No link · check off only</option><option value="book">Book &amp; reading</option><option value="workout">Workout template</option><option value="speaking">Speaking studio</option></select></label><p class="subtle-note">Choose what opens when you tap the habit’s name in Today.</p><div data-habit-link="book">${choose('readingBookId','Linked book',items('Book'),t.readingBookId)}<p class="subtle-note">Open your book, update your last page and save what you learned. A saved reading entry completes this habit.</p>${!items('Book').length?'<p class="subtle-note">Add a book under Growth → Practice → Books &amp; reading first.</p>':''}</div></section>
    <div data-habit-section="Care">${field('subcat','Care area',t.subcat||'Skincare',CARE_AREAS.map(a=>a.key))}</div>
    <div data-habit-link="workout"><label>Workout template<select name="workoutTemplateId"><option value="">${t.workoutMoves?.length?'Keep saved exercises':'No template'}</option>${templateOptions}</select></label><div id="habitTemplatePreview" class="uh-link-preview"></div></div>
    <div data-habit-link="speaking"><input name="speakingLink" type="hidden" value="none"><div class="uh-grid">${field('speakingTarget','Daily speaking target (minutes)',speakingTarget(t),'number','min="1" max="60" step="1"')}${field('speakingDrill','Speaking exercise',t.speakingDrill||drills[0],drills)}</div><p class="subtle-note">Open this habit to practice. Saved sessions add up toward its target and complete it for that date. Choose “No link” above for vocabulary or other check-off habits.</p></div>
    <div class="uh-grid">${field('time','Time of day',t.time||'Morning',periods)}${field('at','Exact time (optional)',t.at||t.remind||'','time')}</div>
    ${field('repeat','Repeat',repeat,['daily','weekdays','interval'])}
    <div id="habitWeekdays"><label>On these days</label><div class="uh-week">${[1,2,3,4,5,6,0].map(d=>`<label><input name="wd${d}" type="checkbox" ${(t.days||'0123456').includes(String(d))?'checked':''}><span>${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d]}</span></label>`).join('')}</div></div>
    <div id="habitInterval">${field('everyDays','Repeat every (days)',num(t.everyDays)||2,'number','min="2" max="365" step="1"')}</div>
    <div class="uh-grid">${field('from','Start date',start,'date','required min="'+now()+'"')}${field('duration','Keep active',duration,['ongoing','1','7','14','30','custom'])}</div>
    ${old?checkOpt('removeCurrent','If starting later, remove today’s uncompleted occurrence',old.from===now()&&!done(old,now())):''}
    <div id="habitEndWrap">${field('until','Last day (included)',old?.end?add(old.end,-1):add(start,6),'date','required')}</div>
    <details class="more-fields" ${old?.readingBookId||old?.afterHabitChain||preset.bookId?'open':''}><summary>More options</summary><div class="more-fields-body">
    <div data-habit-section="Care">${choose('product','Linked product',items('Product'),t.product)}</div>
    ${habitCueOptions(t)}
    ${field('type','Habit type',t.type||'Build',['Build','Avoid'])}
    <p class="subtle-note">Exact-time notifications work while the app is open and reminders are enabled. Edits apply from today; earlier history stays saved.</p>
    </div></details>`+
    (old?`<div class="btn-row">${btn('Pause habit',`pauseHabit('${old.id}')`,'btn-soft')}${btn(kind==='Speak'?'Switch practice':'Replace habit',`replaceHabit('${old.id}')`,'btn-soft')}</div>`:''),
    x=>saveUnifiedHabit(x,old,start,preset),preset.mode==='resume'?'Resume habit':preset.mode==='replace'?'Save replacement':old?'Save changes':'Add habit')
  const f=main.querySelector('form')
  f.linkedAction.value=['none','book','workout','speaking'].includes(t.linkedAction)?t.linkedAction:t.readingBookId?'book':t.workoutSchedule||kind==='Workout'?'workout':isSpeakingHabit(t)||!old&&!preset.template&&kind==='Speak'?'speaking':'none'
  f.linkedAction.onchange=()=>selectHabitAction(true)
  const repeatNames={daily:'Every day',weekdays:'Selected weekdays',interval:'Every few days'}
  for(const o of f.repeat.options){const value=o.value;o.value=value;o.textContent=repeatNames[value]}
  const durationNames={ongoing:'Until I pause it','1':'One day','7':'1 week','14':'2 weeks','30':'30 days',custom:'Custom end date'}
  for(const o of f.duration.options){const value=o.value;o.value=value;o.textContent=durationNames[value]}
  for(const option of f.category.options){const value=option.value;option.value=value;option.textContent=sectionLabel(value)}
  f._sectionTouched=!!old?.categoryChosen
  f.category.onchange=()=>{f._sectionTouched=true;if(f.category.value==='Workout')f.linkedAction.value='workout';else if(f.category.value==='Speak')f.linkedAction.value='speaking';else if(['workout','speaking'].includes(f.linkedAction.value))f.linkedAction.value='none';unifiedHabitFields();refreshSectionHelp()}
  f.readingBookId.onchange=selectBookSection
  f.repeat.onchange=unifiedHabitFields
  f.duration.onchange=unifiedHabitDates
  f.from.onchange=unifiedHabitDates
  f.workoutTemplateId.onchange=()=>unifiedHabitFields()
  f._original=t;f._lifecycleSource=preset.template
  unifiedHabitFields();unifiedHabitDates();refreshSectionHelp()
}
function unifiedHabitFields() {
  const f=main.querySelector('form')
  refreshHabitAction()
  f.querySelectorAll('[data-habit-section]').forEach(el=>el.hidden=el.dataset.habitSection!==f.category.value)
  $('#habitWeekdays').hidden=f.repeat.value!=='weekdays'
  $('#habitInterval').hidden=f.repeat.value!=='interval'
  f.everyDays.disabled=f.repeat.value!=='interval'
  const template=byId(f.workoutTemplateId.value), moves=f._lifecycleSource&&f.workoutTemplateId.value===f._lifecycleSource.workoutTemplateId?(f._lifecycleSource.workoutMoves||[]):template?workoutTemplateMoves(template):(f._original?.workoutMoves||[])
  $('#habitTemplatePreview').innerHTML=moves.length?`<b>${moves.length} exercises</b><small>${moves.map(m=>esc(m.text)).join(' · ')}</small>`:'<small>Optional. Choose a saved template to include its exercises.</small>'
}
function unifiedHabitDates() {
  const f=main.querySelector('form'),mode=f.duration.value,start=f.from.value||now()
  $('#habitEndWrap').hidden=mode==='ongoing'
  f.until.disabled=mode==='ongoing';f.until.readOnly=mode!=='custom'
  if(!['ongoing','custom'].includes(mode))f.until.value=add(start,num(mode)-1)
  f.until.min=start
}
function saveUnifiedHabit(x,old,displayedStart,context={}) {
  if(x.linkedAction==='book'&&!x.readingBookId)return toast('Choose a saved book to link')
  if(x.linkedAction!=='book')x.readingBookId=''
  if(x.linkedAction!=='speaking')x.speakingLink='none'
  if(x.category==='Speak'&&x.speakingLink==='studio'&&(!Number.isInteger(Number(x.speakingTarget))||Number(x.speakingTarget)<1||Number(x.speakingTarget)>60))return toast('Choose a speaking target from 1 to 60 minutes')
  const name=x.name.trim(),start=x.from,end=x.duration==='ongoing'?'':x.until
  const days=x.repeat==='weekdays'?[0,1,2,3,4,5,6].filter(d=>x['wd'+d]).join(''):'0123456'
  const every=x.repeat==='interval'?Number(x.everyDays):1
  if(!name)return toast('Enter a habit name')
  if(!days)return toast('Choose at least one day')
  if(!Number.isInteger(every)||every<(x.repeat==='interval'?2:1)||every>365)return toast('Choose a whole repeat interval from 2 to 365 days')
  if(!start||start<now())return toast('Choose today or a future start date')
  if(end&&end<start)return toast('Last day must be on or after the start date')
  if(end&&spanDays(start,end)>3659)return toast('Choose a shorter date range')
  if(end&&x.repeat==='weekdays'&&!datesBetween(start,end).some(d=>days.includes(String(date(d).getDay()))))return toast('No selected weekdays fall in that range')
  const template=x.category==='Workout'&&x.linkedAction==='workout'?byId(x.workoutTemplateId):null
  const keepSnapshot=context.template&&!context.useTemplate&&x.workoutTemplateId===context.template.workoutTemplateId
  const moves=x.category==='Workout'&&x.linkedAction==='workout'?(keepSnapshot?structuredClone(context.template.workoutMoves||[]):template?workoutTemplateMoves(template):structuredClone(old?.workoutMoves||[])):[]
  const book=x.category!=='Workout'?byId(x.readingBookId):null
  if(old&&!context.mode&&habitPracticeChanged(old,x,moves))return saveUnifiedHabit(x,null,displayedStart,{mode:'replace',template:structuredClone(old),useTemplate:true})
  if(context.mode==='resume'&&habitPracticeChanged(context.template,x,moves))return saveUnifiedHabit(x,null,displayedStart,{...context,mode:'replace',useTemplate:true})
  const key=uid(),chain=old?.chain||old?.id||(context.mode==='resume'?habitChain(context.template):key)
  const anchor=old?.freq==='every'&&num(old.everyDays)===every&&x.repeat==='interval'&&start===displayedStart?(old.repeatAnchor||old.from):start
  const next={...old,...(!old&&context.template?context.template:{}),id:key,chain,name,lifecycleStatus:'active',retainedCompletionDates:[],endedReason:undefined,endedAt:undefined,previousScheduleEnd:undefined,replacedBy:undefined,linkedAction:x.linkedAction,speakingLink:x.category==='Speak'?x.speakingLink:'none',speakingTarget:x.category==='Speak'?num(x.speakingTarget):undefined,speakingDrill:x.category==='Speak'?x.speakingDrill:'',category:x.category,categoryChosen:true,area:x.category==='Care'?'Care':'Growth',subcat:x.category==='Care'?x.subcat:'',time:x.time,at:x.at||'',remind:x.at||'',type:x.type,days,freq:every>1?'every':x.repeat==='weekdays'?'weekly':'daily',everyDays:every>1?every:'',repeatAnchor:anchor,from:start,end:end?add(end,1):undefined,product:x.category==='Care'?x.product:'',readingBookId:book?.kind==='Book'?book.id:'',readingBookName:book?.kind==='Book'?book.name:'',afterHabitChain:x.afterHabitChain||'',workoutSchedule:x.category==='Workout'&&x.linkedAction==='workout',workoutTemplateId:template?.id||'',workoutTemplateName:keepSnapshot?context.template.workoutTemplateName:template?.name||(moves.length?old?.workoutTemplateName||'Saved workout':''),workoutMoves:moves}
  if(S.tasks.some(t=>t.id!==old?.id&&t.id!==context.template?.id&&(!t.end||t.end>now())&&t.name===name&&category(t)===x.category&&t.from===start&&t.end===next.end&&t.time===next.time&&t.at===next.at&&t.days===days&&t.freq===next.freq&&num(t.everyDays)===num(next.everyDays)&&t.readingBookId===next.readingBookId&&t.workoutTemplateId===next.workoutTemplateId))return toast('This habit is already scheduled')
  if(old){
    closeHabitSchedules(old,x.removeCurrent&&start>now()&&!done(old,now())?now():start,'edited')
    for(const d of Object.keys(S.days))if(d>=start&&isDue(next,d)){
      if(log(d)[old.id])log(d)[key]=true
      if(JSON.stringify(moves)===JSON.stringify(old.workoutMoves)&&log(d).workoutChecks?.[old.id])log(d).workoutChecks[key]={...log(d).workoutChecks[old.id]}
    }
  }
  if(context.mode){
    const source=S.tasks.find(t=>t.id===context.template?.id)
    if(!source)return toast('Saved habit not found')
    if(context.mode==='resume'&&!isSavedHabit(source))return toast('This habit is already active')
    if(context.mode==='replace'){
      if(habitHasUnsavedPractice(source)){voice();return toast('Save your speaking session before switching')}
      closeHabitSchedules(source,start,'replaced')
      source.replacedBy=key
      habitLifecycleEvent(source,'replaced',{replacementName:next.name,replacementPractice:habitPracticeLabel(next),replacementChain:chain,effectiveDate:start})
    }else habitLifecycleEvent(next,'resumed',{effectiveDate:start})
  }
  S.tasks.push(next)
  if(context.mode==='resume')carryResumedHabitProgress(next,context.template)
  if(context.mode==='replace'){
    const order=orderedHabitKeys(),i=order.indexOf(habitChain(context.template));if(i>=0){const without=order.filter(k=>k!==chain);without.splice(i+1,0,chain);S.habitOrder=without}
  }
  finish(context.mode==='resume'?'Habit resumed':context.mode==='replace'?'Practice switched; previous habit saved':old?'Habit updated':'Habit added','chimes')
}
function newHabit(){return habitForm('',route==='care'?'Care':route==='workouts'||page===1&&panel===0?'Workout':page===2?'Speak':'Other')}
function gHabit(id='',cat='Speak',bookId=''){return habitForm(id,cat,'',{bookId})}
function workoutHabitForm(id='',templateId=''){return habitForm(id,'Workout','',{templateId})}
function beforeLifecycleStopHabit(id){
  const t=S.tasks.find(t=>t.id===id)
  if(!t)return
  if(!confirm('Stop this habit from today? Earlier completions stay saved.'))return
  t.end=t.from>now()?t.from:now();finish('Habit stopped')
}

/* Today ordering: stable habit chains survive edits and repeating schedules. */
function toggleHabitReorder(){habitReordering=!habitReordering;render()}
function orderedHabitKeys() {
  const keys=[...new Set(S.tasks.map(habitOrderKey))]
  return [...(S.habitOrder||[]).filter(k=>keys.includes(k)),...keys.filter(k=>!(S.habitOrder||[]).includes(k))]
}
function commitHabitOrder(ids){
  const order=orderedHabitKeys(),tasksById=id=>S.tasks.find(t=>t.id===id)
  const visible=[...new Set(ids.map(id=>tasksById(id)).filter(Boolean).map(habitOrderKey))]
  const slots=order.map((k,i)=>visible.includes(k)?i:-1).filter(i=>i>=0)
  slots.forEach((slot,i)=>order[slot]=visible[i])
  S.habitOrder=order;save('Order saved')
}
function reorderHabitKeyboard(event,id){
  if(!['ArrowUp','ArrowDown'].includes(event.key))return
  event.preventDefault()
  const list=document.querySelector('#todayActivityList'),rows=[...list.querySelectorAll('.habit-row')],row=rows.find(r=>r.dataset.id===id),index=rows.indexOf(row),next=index+(event.key==='ArrowUp'?-1:1)
  if(next<0||next>=rows.length)return
  if(next<index)list.insertBefore(row,rows[next]);else rows[next].after(row)
  commitHabitOrder([...list.querySelectorAll('.habit-row')].map(r=>r.dataset.id))
  row.querySelector('.habit-drag').focus()
}
let activeHabitDrag=null
function beginHabitDrag(event,id){
  if(event.button!==0||!habitReordering)return
  const list=document.querySelector('#todayActivityList'),row=event.currentTarget.closest('.habit-row')
  if(!list||!row)return
  event.preventDefault()
  activeHabitDrag={id,list,row,pointerId:event.pointerId,handle:event.currentTarget,startY:event.clientY,y:event.clientY,moved:false,original:[...list.querySelectorAll('.habit-row')].map(r=>r.dataset.id),frame:0}
  event.currentTarget.setPointerCapture(event.pointerId)
  row.classList.add('habit-dragging');document.body.classList.add('habit-sort-active')
  activeHabitDrag.frame=requestAnimationFrame(autoScrollHabitDrag)
}
function moveHabitDrag(event){
  const drag=activeHabitDrag;if(!drag||event.pointerId!==drag.pointerId)return
  event.preventDefault();drag.y=event.clientY
  if(Math.abs(drag.startY-event.clientY)>4)drag.moved=true
  placeDraggedHabit()
}
function placeDraggedHabit(){
  const drag=activeHabitDrag;if(!drag||!drag.moved)return
  const others=[...drag.list.querySelectorAll('.habit-row')].filter(r=>r!==drag.row)
  const before=others.find(r=>drag.y<r.getBoundingClientRect().top+r.getBoundingClientRect().height/2)
  if(before)drag.list.insertBefore(drag.row,before);else drag.list.append(drag.row)
}
function autoScrollHabitDrag(){
  const drag=activeHabitDrag;if(!drag)return
  if(drag.moved){const lower=innerHeight-100;if(drag.y<85)window.scrollBy(0,-12);else if(drag.y>lower)window.scrollBy(0,12);placeDraggedHabit()}
  drag.frame=requestAnimationFrame(autoScrollHabitDrag)
}
function finishHabitDrag(event,cancel=false){
  const drag=activeHabitDrag;if(!drag||event.pointerId!==drag.pointerId)return
  activeHabitDrag=null;cancelAnimationFrame(drag.frame)
  if(drag.handle.hasPointerCapture(drag.pointerId))drag.handle.releasePointerCapture(drag.pointerId)
  drag.row.classList.remove('habit-dragging');document.body.classList.remove('habit-sort-active')
  if(cancel){for(const id of drag.original){const row=[...drag.list.querySelectorAll('.habit-row')].find(r=>r.dataset.id===id);if(row)drag.list.append(row)}return}
  const next=[...drag.list.querySelectorAll('.habit-row')].map(r=>r.dataset.id)
  if(JSON.stringify(next)!==JSON.stringify(drag.original))commitHabitOrder(next)
}

document.addEventListener('pointermove',moveHabitDrag,{passive:false});document.addEventListener('pointerup',e=>finishHabitDrag(e));document.addEventListener('pointercancel',e=>finishHabitDrag(e,true));

function waterConsumed(d=day){return Math.max(0,num(log(d)['water ml']??log(d).water))}
function waterTrackerCard(){
 const l=log(),ml=waterConsumed(),goal=hTarget('water')
 return '<article class="h-card hydration"><div class="h-heading"><span class="h-symbol">'+ico('drop')+'</span><h2>Water</h2>'+btn('Edit intake','waterIntakeForm()','link-btn water-edit-intake')+'</div><p class="water-intake-label">Water you’ve logged · '+esc(fmt(day))+'</p><div class="h-number">'+hNum(ml)+'<span>ml drunk</span></div><div class="water-goal-row"><div>Daily goal<b>'+(goal?hNum(goal)+' ml':'Not set')+'</b></div>'+btn(goal?'Change goal':'Set goal','waterGoalForm()','btn-soft')+'</div>'+hMeter(ml,goal,'water')+'<div class="h-quick">'+[150,250,500].map(n=>btn('＋ '+n+' ml','addWater('+n+')','water-add')).join('')+'</div><div class="h-note">'+btn('Undo last addition','undoWater()','link-btn')+'<span>'+((l.waterAdds||[]).length?'Last +'+l.waterAdds.at(-1).amount+' ml':'Only log water after drinking it')+'</span></div><div class="water-reset-row">'+btn('Reset this day to 0','resetWaterIntake()','link-btn')+'<span>Each new day starts at 0. Your goal stays saved.</span></div></article>'
}
function waterGoalForm(){
 sheet('Daily water goal',
  '<p class="subtle-note">This sets your goal, not the amount you’ve drunk. Your logged intake stays unchanged.</p>'+field('goal','Daily goal (ml)',S.healthTargets?.water||'','number','step="1" placeholder="e.g. 3000"')+'<p class="subtle-note">1 litre = 1,000 ml. Leave blank to track without a goal.</p>',
  x=>{if(x.goal!==''&&(!Number.isInteger(+x.goal)||+x.goal<=0))return toast('Enter a positive whole amount in ml, or leave blank');S.healthTargets={...S.healthTargets,water:x.goal===''?'':+x.goal};finish('Water goal saved')},'Save goal')
}
function waterIntakeForm(){
 sheet('Water intake · '+fmt(day),
 '<p class="subtle-note">Enter only water you’ve already drunk on this date. Set your daily goal separately using “Change goal”.</p>'+field('intake','Water already drunk (ml)',waterConsumed(),'number','required step="1"')+'<p class="subtle-note">Your goal: '+(hTarget('water')?hNum(hTarget('water'))+' ml':'Not set')+'. Changing intake won’t change this goal.</p>',
 x=>{if(!Number.isInteger(+x.intake)||+x.intake<0)return toast('Enter a whole amount of zero or more');update({'water ml':+x.intake,waterAdds:[]});finish('Water intake corrected')},'Save intake')
}
function resetWaterIntake(){
 if(!confirm('Reset logged water for '+fmtLong(day)+' to 0 ml? Your daily goal and other dates stay unchanged.'))return
 update({'water ml':0,waterAdds:[]});save('Water intake reset to 0');render()
}
function healthTargets(){
 sheet('Your health targets','<p class="subtle-note">Daily goals only. Saving these does not log water or sleep.</p>'+field('water','Daily water goal (ml)',S.healthTargets?.water,'number','step="1" placeholder="e.g. 3000"')+field('sleep','Sleep goal (hours)',S.healthTargets?.sleep,'number','max="24"'),x=>{
  if(x.water!==''&&(!Number.isInteger(+x.water)||+x.water<=0))return toast('Enter a positive whole water goal, or leave blank')
  if(x.sleep!==''&&(+x.sleep<0||+x.sleep>24))return toast('Sleep goal must be from 0 to 24 hours')
  S.healthTargets={...S.healthTargets,water:x.water===''?'':+x.water,sleep:x.sleep===''?'':+x.sleep};finish('Targets saved')
 })
}

/* Consistency: scheduled goals and actual logs have separate meanings. */
let consistencyMonth=''
function legacyProgressTasks(d=day,cat='All'){
 return dayTasks(d).filter(t=>cat==='All'||cat==='Mind'&&goalGroup(category(t))==='Mind'||category(t)===cat)
}
function progressCounts(d=day,cat='All'){
 const a=progressTasks(d,cat),v=a.filter(t=>done(t,d)).length
 return {v,n:a.length,p:a.length?Math.round(v/a.length*100):0}
}
function legacyGroupedScore(d=day){
 const all=progressCounts(d),group=g=>{const a=dayTasks(d).filter(t=>goalGroup(category(t))===g);return {v:a.filter(t=>done(t,d)).length,n:a.length}}
 return {...all,Body:group('Body'),Mind:group('Mind'),Care:group('Care')}
}
function consistencyStart(){return trackingStart()}
function streak(cat='All',asOf=now()){
 let n=0,d=asOf>now()?now():asOf,start=consistencyStart()
 for(;d>=start;d=add(d,-1)){
  const a=progressCounts(d,cat)
  if(!a.n)continue
  if(d===now()&&a.v<a.n)continue
  if(a.v!==a.n)break
  n++
 }
 return n
}
function bestConsistencyStreak(cat='All'){
 let best=0,current=0,start=consistencyStart(),end=now()
 for(let d=start;d<=end;d=add(d,1)){
  const a=progressCounts(d,cat)
  if(!a.n)continue
  if(a.v===a.n){current++;best=Math.max(best,current)}else if(d!==now())current=0
 }
 return best
}
function deepWorkMinutes(d=day){
 const recorded=sum(uniqueRecords('FocusSession').filter(t=>t.date===d),t=>safeAmount(t.Minutes))
 return Math.max(safeAmount(log(d).focus),recorded)
}
function legacyDailyRecordedRows(d=day,cat='All'){
 const l=log(d),entries=S.items.filter(t=>t.date===d),rows=[]
 const include=k=>cat==='All'||cat===k||cat==='Mind'&&['Focus','Speak','Other'].includes(k)
 const push=(label,value,icon='check',color='teal')=>rows.push({label,value,icon,color})
 if(include('Workout')){
  const manual=Array.isArray(l.sessions)?l.sessions:!l.planAutoStatus&&l.status?sessions(d):[]
  const completed=manual.filter(t=>t.status==='Completed').length,partial=manual.filter(t=>t.status==='Partial').length
  if(completed||partial)push('Workout sessions',[completed&&completed+' completed',partial&&partial+' partial',workoutMinutes(d)&&workoutMinutes(d)+' min'].filter(Boolean).join(' · '),'runner','coral')
  const plan=planItems(d)
  if(plan.some(x=>x.done))push('Workout plan',plan.filter(x=>x.done).length+' / '+plan.length+' exercises','dumbbell','coral')
  const scheduled=progressTasks(d,'Workout').filter(t=>t.workoutSchedule)
  for(const t of scheduled){const moves=t.workoutMoves||[],checks=l.workoutChecks?.[t.id]||{},v=moves.filter((_,i)=>checks[i]).length;if(v||done(t,d))push(t.name,moves.length?v+' / '+moves.length+' exercises':done(t,d)?'Completed':'Not completed','runner','coral')}
  if(l.status==='Rest')push('Training','Rest day','moon','purple')
  if(l.status==='Skipped')push('Training','Logged as skipped','runner','coral')
 }
 if(include('Focus')){
  const mins=deepWorkMinutes(d);if(mins)push('Focus time',mins+' min','headphones','purple')
  const study=studyMinutes(d);if(study)push('Study logged',study+' min','book','purple')
  const reading=entries.filter(t=>t.kind==='BookEntry'),legacy=sum(entries.filter(t=>t.kind==='Reading'),t=>t.Minutes)
  if(reading.length)for(const e of reading)push(byId(e.bookId)?.name||e.name||'Reading',[e.page&&'Read up to page '+e.page,e.notes&&'Takeaway saved'].filter(Boolean).join(' · ')||'Reading entry saved','book','teal')
  if(legacy)push('Reading time',legacy+' min','book','teal')
 }
 if(include('Speak')){
  if(num(l.voice))push('Speaking practice',num(l.voice)+' min','mic','orange')
  const recordings=l.recordings?.length|| (l.clip?1:0);if(recordings)push('Recordings',recordings+' saved','mic','orange')
  const words=entries.filter(t=>t.kind==='Vocabulary');if(words.length)push('Vocabulary',words.length+' words added','book','purple')
  const reviewed=vocabularyReviewCount(d);if(reviewed)push('Vocabulary review',reviewed+' words reviewed','book','purple')
  const social=entries.filter(t=>t.kind==='Social'&&t.Status!=='Planned');for(const e of social)push(e.name||'Social practice',e.Status||'Entry saved','flag','orange')
 }
 if(cat==='All'){
  if(loggedAverage([d],'water ml').count)push('Water',hNum(waterConsumed(d))+' ml logged','drop','blue')
  if(loggedAverage([d],'sleep hours',24).count)push('Sleep',hNum(Number(l['sleep hours']))+' h','moon','purple')
  for(const [k,label,unit] of [['weight kg','Weight',' kg'],['waist cm','Waist',' cm'],['chest cm','Chest',' cm']])if(l[k]!==undefined&&l[k]!=='')push(label,hNum(num(l[k]))+unit,'measure','teal')
  const transactions=entries.filter(t=>t.kind==='Transaction');if(transactions.length)push('Money',[sum(transactions.filter(t=>t.Type==='Expense'),t=>t.Amount)&&moneyFmt(sum(transactions.filter(t=>t.Type==='Expense'),t=>t.Amount))+' spent',sum(transactions.filter(t=>t.Type==='Income'),t=>t.Amount)&&moneyFmt(sum(transactions.filter(t=>t.Type==='Income'),t=>t.Amount))+' income'].filter(Boolean).join(' · ')||transactions.length+' transactions','wallet','teal')
  const notes=entries.filter(t=>['HabitNote','GrowthNote','LearningLink'].includes(t.kind));if(notes.length)push('Notes & learning',notes.length+' entries saved','pen','purple')
  const photos=entries.filter(t=>t.kind==='Photo');if(photos.length)push('Progress photos',photos.length+' added','camera','teal')
  if(['journal','win','mistakes','lesson','tomorrow','gratitude'].some(k=>l[k]))push('Journal','Entry saved','pen','purple')
 }
 return rows
}
function consistencyState(d,cat='All'){
 if(d<trackingStart())return 'setup'
 const a=progressCounts(d,cat)
 if(d>now())return a.n?'planned':'future'
 if(a.n&&a.v===a.n)return 'complete'
 if(a.v)return 'partial'
 if(a.n)return d<now()?'missed':'pending'
 if((cat==='All'||cat==='Workout')&&log(d).status==='Rest')return 'rest'
 return dailyRecordedRows(d,cat).length?'logged':'empty'
}
const consistencyLabels={setup:'Before tracking started',complete:'All scheduled habits complete',partial:'Some habits complete',missed:'No scheduled habits completed',pending:'Not started',planned:'Scheduled',future:'Future date',rest:'Rest day',logged:'Activity logged',empty:'No habits scheduled'}
function showHeat(cat){historyCategory=cat;consistencyMonth=day.slice(0,8)+'01';navigate('heat')}
function moveConsistencyMonth(delta){
 const ref=route==='heat'?(consistencyMonth||day):day,t=date(ref);t.setDate(1);t.setMonth(t.getMonth()+delta)
 if(route==='heat')consistencyMonth=iso(t);else day=iso(t)
 render()
}
function selectConsistencyDay(d){if(page===4&&route!=='heat')return selectProgressDay(d);day=d;render()}
function heatCard(cat='All',showTraining=false){
 const ref=route==='heat'?(consistencyMonth||day):day,ds=monthDays(ref),label=date(ref).toLocaleDateString('en-US',{month:'long',year:'numeric'})
 return `<section class="consistency-calendar"><div class="consistency-month-head"><h2>${esc(label)}</h2><div>${btn(ico('chevLeft'),'moveConsistencyMonth(-1)','icon-pill')}${btn(ico('chevRight'),'moveConsistencyMonth(1)','icon-pill')}</div></div>
 <div class="consistency-week-head">${['M','T','W','T','F','S','S'].map(x=>'<span>'+x+'</span>').join('')}</div><div class="consistency-days">${'<span></span>'.repeat((date(ds[0]).getDay()+6)%7)}${ds.map(d=>{
  const a=progressCounts(d,cat),state=consistencyState(d,cat),hint=d>now()?(a.n?a.n+' planned':''):a.n?a.v+'/'+a.n:state==='logged'?'•':state==='rest'?'R':''
  return `<button type="button" style="--completion:${Math.max(8,a.p)}" class="consistency-day ${state} ${d===day?'selected':''} ${d===now()?'is-today':''}" aria-label="${esc(fmtLong(d)+': '+consistencyLabels[state]+(a.n?', '+a.v+' of '+a.n+' habits complete':''))}" ${d===day?'aria-pressed="true"':'aria-pressed="false"'} onclick="selectConsistencyDay('${d}')"><b>${date(d).getDate()}</b><small>${hint}</small></button>`
 }).join('')}</div><div class="consistency-legend">${[['complete','Complete'],['partial','Partial'],['missed','Missed'],['logged','Logged only'],['planned','Planned']].map(([k,v])=>`<span><i class="${k}"></i>${v}</span>`).join('')}</div></section>`
}
function consistencyDayDetails(){
 const cat=historyCategory,a=progressCounts(day,cat),future=day>now(),rows=dailyRecordedRows(day,cat),habits=progressTasks(day,cat)
 return `<section class="consistency-detail"><div class="consistency-detail-head"><div><small>${future?'PLANNED DAY':day===now()?'TODAY':'DAY DETAILS'}</small><h2>${esc(fmtLong(day))}</h2></div>${day!==now()?btn('Today',"day=now();consistencyMonth=day.slice(0,8)+'01';render()",'btn-soft'):''}</div>
 <div class="consistency-day-total"><b>${future?a.n+' scheduled':a.v+' / '+a.n+' complete'}</b><span>${future?'':a.n?a.p+'%':'—'}</span></div><div class="progress-bar"><i style="width:${future?0:a.p}%"></i></div>
 <div class="sec-head"><h3>${day<trackingStart()?'Before tracking started':'Scheduled habits'}</h3></div><div class="list-card consistency-habits">${habits.length?(future?habits.map(t=>`<div class="consistency-readonly"><span class="habit-circle"></span><div><b>${esc(t.name)}</b><small>${esc(t.at||t.time||'Anytime')}</small></div><span>Planned</span></div>`).join(''):taskRows(habits)):'<div class="empty">'+(day<trackingStart()?'Setup day · tracking starts '+fmtLong(trackingStart()):'No habits scheduled for this date.')+'</div>'}</div>
 <div class="sec-head"><h3>Logged activity</h3><small>${rows.length?rows.length+' records':''}</small></div><div class="consistency-logs">${rows.length?rows.map(r=>`<div class="consistency-log"><span class="pill-badge ${r.color}">${ico(r.icon)}</span><div><b>${esc(r.label)}</b><small>${esc(r.value)}</small></div></div>`).join(''):'<p class="empty">'+(future?'Logs appear here when you record activity.':'Nothing logged for this date.')+'</p>'}</div>
 <p class="consistency-footnote">The percentage counts scheduled habits once. Activity logs are shown separately. Unscheduled days don’t break your habit streak.</p></section>`
}
function heatPage(){
 if(!consistencyMonth)consistencyMonth=day.slice(0,8)+'01'
 const filters=['All',...HABIT_SECTIONS.map(s=>s.key)],ds=monthDays(consistencyMonth).filter(d=>d<=now()),monthTotals=ds.reduce((r,d)=>{const a=progressCounts(d,historyCategory);r.v+=a.v;r.n+=a.n;return r},{v:0,n:0})
 return `${subTop('Consistency')}<header class="consistency-heading"><span class="eyebrow">YOUR ACTUAL ACTIVITY</span><h1>See your consistency.</h1><p>Scheduled habits and what you recorded, day by day.</p></header><div class="consistency-filters">${filters.map(c=>btn(sectionLabel(c),`historyCategory='${c}';render()`,'filter-chip section-'+c+' '+(historyCategory===c?'on':''))).join('')}</div>
 <div class="consistency-stats"><div><small>${day<now()?'Streak on selected date':'Current streak'}</small><b>${streak(historyCategory,day)}<span> days</span></b></div><div><small>Best streak · all time</small><b>${bestConsistencyStreak(historyCategory)}<span> days</span></b></div><div><small>Month’s habits</small><b>${monthTotals.v}<span> / ${monthTotals.n}</span></b></div></div>
 <div class="consistency-layout"><div>${heatCard(historyCategory)}<p class="consistency-footnote">Future dates show your schedule. They aren’t marked missed. Today stays open until the day ends.</p></div><div>${consistencyDayDetails()}</div></div>`
}
function legacyGroupedSummaryHero(){
 const sc=score(),future=day>now()
 return `<section class="daily-summary"><div class="daily-summary-top"><h2>Daily habits</h2>${btn(ico('flame')+'<span>'+streak()+' day streak</span>',"showHeat('All')",'daily-streak')}</div>
 ${btn(`<span><b>${future?sc.n:sc.v}</b><span>${future?' habits scheduled':' of '+sc.n+' complete'}</span></span><strong>${future?'Planned':sc.n?sc.p+'%':'—'}${ico('chevRight')}</strong>`,"showHeat('All')",'daily-summary-count')}
 <div class="daily-summary-progress" role="progressbar" aria-label="Scheduled habits complete" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${future?0:sc.p}"><i style="width:${future?0:sc.p}%"></i></div>
 <div class="daily-summary-groups">${[['Body','Workout','runner','coral'],['Mind','Mind','headphones','purple'],['Care','Care','drop','teal']].map(([label,cat,icon,color])=>btn(`<span class="pill-badge ${color}">${ico(icon)}</span><span><small>${label}</small><b>${sc[label].v}<em> / ${sc[label].n}</em></b></span>`,`showHeat('${cat}')`,'daily-summary-group')).join('')}</div>
 ${!sc.n?'<p class="daily-summary-note">No habits scheduled. Your activity logs are available in Consistency.</p>':''}</section>`
}
function report(ds){
 const past=actualReportDays(ds),workouts=past.flatMap(d=>loggedWorkoutSessions(d)),r={schemaVersion:2,dates:past}
 r.focus=roundMetric(sum(past,d=>deepWorkMinutes(d)));r.study=roundMetric(sum(past,d=>studyMinutes(d)));r.speaking=roundMetric(sum(past,d=>speakingMinutes(d)));r.habits=sum(past,d=>progressCounts(d).n);r.done=sum(past,d=>progressCounts(d).v)
 r.workouts=workouts.filter(s=>s.status==='Completed').length;r.workoutRoutines=sum(past,d=>progressTasks(d,'Workout').filter(t=>t.workoutSchedule&&done(t,d)).length)
 r.workoutDays=past.filter(d=>hasRecordedTraining(d)).length
 r.routines=periods.map(time=>({time,missed:sum(past.filter(d=>d<now()),d=>progressTasks(d).filter(t=>t.time===time&&!done(t,d)).length)}))
 r.partial=workouts.filter(s=>s.status==='Partial').length;r.skipped=workouts.filter(s=>s.status==='Skipped').length;r.rest=past.filter(d=>loggedWorkoutSessions(d).some(s=>s.status==='Rest')&&!hasRecordedTraining(d)).length
 const sleep=loggedAverage(past,'sleep hours',24),water=loggedAverage(past,'water ml');r.sleep=sleep.value;r.sleepLoggedDays=sleep.count;r.water=water.value;r.waterLoggedDays=water.count
 const screen=screenAverage(past);r.screen=screen.count?screen.minutes.toFixed(1):'—';r.screenLoggedDays=screen.count;r.screenBreakdownDays=screen.breakdownCount;r.screenUseful=screen.breakdownCount?screen.useful.toFixed(1):'—';r.screenScrolling=screen.breakdownCount?screen.scrolling.toFixed(1):'—';r.screenUnclassified=screen.breakdownCount?screen.other.toFixed(1):'—'
 r.readingEntries=uniqueRecords('BookEntry').filter(e=>past.includes(e.date)).length
 const transactions=uniqueRecords('Transaction').filter(e=>past.includes(e.date));r.income=roundMetric(sum(transactions.filter(e=>e.Type==='Income'),e=>safeAmount(e.Amount)));r.expenses=roundMetric(sum(transactions.filter(e=>e.Type==='Expense'),e=>safeAmount(e.Amount)))
 r.skills=uniqueRecords('Skill').map(t=>({name:t.name,minutes:roundMetric(sum(uniqueRecords('Study').filter(x=>x.skill===t.id&&past.includes(x.date)),x=>safeAmount(x.Minutes)))})).filter(s=>s.minutes>0)
 return r
}
PIN_DEFS.Reading.render=()=>{
 const entries=items('BookEntry').filter(e=>e.date===day),mins=sum(items('Reading').filter(e=>e.date===day),e=>e.Minutes),latest=entries.slice().sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''))[0]
 return {value:entries.length?entries.length+' '+(entries.length===1?'entry':'entries'):mins?mins+' min':'0 entries',viz:'<div class="reading-pin-detail">'+(latest?esc([byId(latest.bookId)?.name||latest.name,latest.page&&'Page '+latest.page].filter(Boolean).join(' · ')):'No reading logged for this date')+'</div>'}
}
PIN_DEFS.Reading.action='openReadingFromSummary()'
function openReadingFromSummary(){
 const habit=dayTasks().find(t=>t.readingBookId&&!done(t)&&byId(t.readingBookId))
 if(habit)return openReadingHabit(habit.id)
 const entry=items('BookEntry').filter(e=>e.date===day&&byId(e.bookId)).sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''))[0]
 if(entry)return gBookPage(entry.bookId)
 const books=items('Book')
 if(!books.length)return gBookForm()
 if(books.length===1)return gBookPage(books[0].id)
 sheet('Books & reading',gBookshelf())
}

/* Stored category keys stay compatible with backups; names are consistent in the UI. */
const HABIT_SECTIONS=[
 {key:'Care',label:'Care',icon:'drop',color:'teal',help:'Skin, hair, hygiene and grooming.'},
 {key:'Workout',label:'Fitness',icon:'runner',color:'coral',help:'Running, gym, home workouts and movement.'},
 {key:'Focus',label:'Learning',icon:'book',color:'purple',help:'Reading, studying, focused work and career skills.'},
 {key:'Speak',label:'Speaking',icon:'mic',color:'orange',help:'Articulation, vocabulary and communication practice.'},
 {key:'Other',label:'Personal',icon:'check',color:'blue',help:'Waking up, daily routines and your own commitments.'}
]
function sectionKey(value){return HABIT_SECTIONS.find(s=>s.key===value||s.label===value)?.key||value}
function sectionLabel(value){return HABIT_SECTIONS.find(s=>s.key===sectionKey(value))?.label||value}
function category(t){
 const key=sectionKey(t.category)
 // Respect an explicit choice, including Personal with a linked book.
 if(t.categoryChosen&&categories.includes(key))return key
 if(!key||key==='Other'){
  if(t.readingBookId)return 'Focus'
  if(t.workoutSchedule||t.workoutTemplateId)return 'Workout'
  if(t.product||t.area==='Care')return 'Care'
 }
 if(categories.includes(key))return key
 return legacyCategory(t)
}
function goalGroup(cat){
 const key=sectionKey(cat)
 return key==='Workout'?'Body':key==='Care'?'Care':['Focus','Speak'].includes(key)?'Mind':'Personal'
}
function beforeLifecycleProgressTasks(d=day,cat='All'){
 const key=sectionKey(cat)
 return dayTasks(d).filter(t=>key==='All'||key==='Mind'&&['Focus','Speak'].includes(category(t))||category(t)===key)
}
function score(d=day){
 const all=progressCounts(d),group=cat=>{const a=progressTasks(d,cat);return {v:a.filter(t=>done(t,d)).length,n:a.length}}
 return {...all,Body:group('Workout'),Mind:group('Mind'),Care:group('Care'),Workout:group('Workout'),Focus:group('Focus'),Speak:group('Speak'),Other:group('Other'),Personal:group('Other')}
}
function refreshSectionHelp(){
 const f=main.querySelector('form'),hint=$('#habitSectionHint')
 if(!f?.category||!hint)return
 const section=HABIT_SECTIONS.find(s=>s.key===f.category.value)
 hint.textContent=section.help+' Shown under '+section.label+' in your progress.'
}
function selectBookSection(){
 const f=main.querySelector('form')
 if(f.readingBookId.value&&!f._sectionTouched&&f.category.value==='Other')f.category.value='Focus'
 unifiedHabitFields();refreshSectionHelp()
}
function beforeLifecycleRecordedRows(d=day,cat='All'){
 const key=sectionKey(cat),rows=legacyDailyRecordedRows(d,key)
 if(key==='Other'){
  const entries=S.items.filter(e=>e.date===d),notes=entries.filter(e=>['HabitNote','GrowthNote','LearningLink'].includes(e.kind))
  if(notes.length)rows.push({label:'Personal notes',value:notes.length+' entries saved',icon:'pen',color:'purple'})
  if(['journal','win','mistakes','lesson','tomorrow','gratitude'].some(k=>log(d)[k]))rows.push({label:'Journal',value:'Entry saved',icon:'pen',color:'purple'})
 }
 return rows
}
function dailySummaryHero(){
 const sc=score(),future=day>now()
 return `<section class="daily-summary"><div class="daily-summary-top"><h2>Daily habits</h2>${btn(ico('flame')+'<span>'+streak()+' day streak</span>',"showHeat('All')",'daily-streak')}</div>
 ${btn(`<span><b>${future?sc.n:sc.v}</b><span>${future?' habits scheduled':' of '+sc.n+' complete'}</span></span><strong>${future?'Planned':sc.n?sc.p+'%':'—'}${ico('chevRight')}</strong>`,"showHeat('All')",'daily-summary-count')}
 <div class="daily-summary-progress" role="progressbar" aria-label="Scheduled habits complete" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${future?0:sc.p}"><i style="width:${future?0:sc.p}%"></i></div>
 <div class="daily-summary-groups five-sections">${HABIT_SECTIONS.map(s=>{const a=progressCounts(day,s.key);return btn(`<span class="pill-badge ${s.color}">${ico(s.icon)}</span><span><small>${s.label}</small><b>${a.v}<em> / ${a.n}</em></b></span>`,`showHeat('${s.key}')`,'daily-summary-group')}).join('')}</div>
 ${!sc.n?'<p class="daily-summary-note">No habits scheduled. Your activity logs are available in Consistency.</p>':''}</section>`
}

/* Speaking sessions: saved practice, linked targets, optional recordings. */
let speakingRecorder=null, speakingAudioStop=null, speakingMicPending=false, savingSpeaking=false
function isSpeakingHabit(t){
  return category(t)==='Speak'&&!t.readingBookId&&(t.speakingLink==='studio'||(t.speakingLink==null&&/speak|articul|story|conversation/i.test(t.name)))
}
function speakingTarget(t){return Math.max(1,Math.min(60,num(t?.speakingTarget)||2))}
function speakingSavedSeconds(t,d=day){
  if(!t)return 0
  const chain=t.chain||t.id
  return items('SpeakingSession').filter(x=>x.date===d&&x.habitChain===chain).reduce((n,x)=>n+num(x.seconds),0)
}
function openSpeakingHabit(id){
  const t=S.tasks.find(t=>t.id===id)
  if(!t||!isSpeakingHabit(t))return
  if(day>now())return toast('This practice is scheduled for a future date')
  voice(id)
}
function speakingElapsed(s=S.speakingSession){return s?num(s.elapsedMs)+(s.runningSince?Math.max(0,Date.now()-s.runningSince):0):0}
function speakingClock(ms){const sec=Math.floor(ms/1000);return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')}
function speakingSync(){
  const s=S.speakingSession,f=main.querySelector('#speakingPractice')?.closest('form')
  if(!s||!f)return
  s.drill=f.drill.value;s.topic=f.prompt.value;s.notes=f.feedback.value
  save('')
}
function voice(habitId=''){
  if(day>now())return toast('Choose Today to start live speaking practice')
  if(recording||speakingMicPending)return toast('Pause or finish your recording first')
  let s=S.speakingSession
  if(s&&habitId&&s.habitId!==habitId){
    if(speakingElapsed(s)>0||s.audio){voice();return toast('Finish or discard your current speaking session first')}
    delete S.speakingSession;s=null
  }
  if(!s){
    const t=habitId?S.tasks.find(t=>t.id===habitId):null
    if(t&&day>now())return toast('This practice is scheduled for a future date')
    s=S.speakingSession={id:uid(),date:now(),habitId:t?.id||'',habitChain:t?(t.chain||t.id):'',habitName:t?.name||'',targetMinutes:speakingTarget(t),drill:t?.speakingDrill||drills[0],topic:'',notes:'',elapsedMs:0,runningSince:0}
    save('')
  }
  const t=S.tasks.find(t=>t.id===s.habitId),saved=speakingSavedSeconds(t,s.date)
  const pending=dayTasks(s.date).filter(isSpeakingHabit)
  const link=pending.length?`<label>Linked habit<select name="speakingHabit" ${speakingElapsed(s)>0?'disabled':''}><option value="">Standalone practice</option>${pending.map(t=>`<option value="${esc(t.id)}" ${t.id===s.habitId?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label>`:''
  sheet('Speaking studio',
    `<div id="speakingPractice"><p class="sp-date">${esc(fmtLong(s.date))}</p>${link}<div class="sp-timer"><small id="spStatus"></small><strong id="spClock">0:00</strong><div class="sp-track" role="progressbar" aria-label="Speaking goal" aria-valuemin="0" aria-valuemax="100"><i id="spFill"></i></div><p id="spGoal"></p></div>`+
    `<div class="sp-controls">${btn('Start practice','toggleSpeakingTimer()','btn-primary')}<label class="sp-mic"><input name="recordAudio" type="checkbox" ${s.audio?'disabled':''}> Record audio <small>optional</small></label></div>`+
    field('drill','Practice',s.drill,drills)+`<div id="gPromptHint" class="g-prompt">${esc(gPrompts[s.drill]||gPrompts.Custom)}</div>`+
    field('prompt','Your topic (optional)',s.topic)+field('feedback','One thing to improve (optional)',s.notes,'area')+
    '<small class="subtle-note">Only saved practice adds time. Short sessions add up toward your linked habit’s daily target. Audio stops after 5 minutes; the practice timer can continue.</small>'+
    (s.audio?`<audio controls src="${s.audio}"></audio>`:'')+
    `<div class="btn-row">${gBtn('Compare recordings','leaveSpeakingForArchive()','headphones')}${btn('Discard session','discardSpeakingSession()','btn-soft danger')}</div></div>`,
    ()=>finishSpeakingSession(),'Finish & save','leaveSpeakingStudio()')
  const f=main.querySelector('form')
  f.drill.onchange=()=>{speakingSync();$('#gPromptHint').textContent=gPrompts[f.drill.value]||gPrompts.Custom}
  f.prompt.oninput=speakingSync;f.feedback.oninput=speakingSync
  if(f.speakingHabit)f.speakingHabit.onchange=()=>{
    const task=S.tasks.find(t=>t.id===f.speakingHabit.value)
    s.habitId=task?.id||'';s.habitChain=task?(task.chain||task.id):'';s.habitName=task?.name||'';s.targetMinutes=speakingTarget(task);s.drill=task?.speakingDrill||s.drill;save('');voice()
  }
  drawSpeakingTimer()
}
function drawSpeakingTimer(){
  const s=S?.speakingSession,clock=$('#spClock')
  if(!s||!clock)return
  const t=S.tasks.find(t=>t.id===s.habitId),saved=speakingSavedSeconds(t,s.date),elapsed=speakingElapsed(s),target=s.targetMinutes*60000
  const pct=Math.min(100,Math.floor((elapsed+saved*1000)/target*100))
  clock.textContent=speakingClock(elapsed)
  $('#spStatus').textContent=s.runningSince?(recording?'Recording · practicing':'Practice in progress'):elapsed?'Paused':'Ready when you are'
  $('#spFill').style.width=pct+'%';$('#spFill').parentElement.setAttribute('aria-valuenow',pct)
  $('#spGoal').textContent=pct>=100?'Goal reached · finish and save when ready':`${s.targetMinutes} min ${s.habitId?'daily habit':'session'} target${saved?' · '+speakingClock(saved*1000)+' already saved':''}`
  const f=clock.closest('form'),button=f.querySelector('.sp-controls button')
  button.textContent=s.runningSince?'Pause practice':elapsed?'Resume practice':'Start practice'
  button.disabled=speakingMicPending
  f.recordAudio.disabled=!!s.audio||!!s.runningSince||speakingMicPending
  const select=f.speakingHabit;if(select)select.disabled=elapsed>0
}
async function stopSpeakingAudio(){
  if(!speakingRecorder)return
  const rec=speakingRecorder,wait=speakingAudioStop
  if(rec.state!=='inactive')rec.stop()
  await wait
}
async function startSpeakingAudio(){
  let stream
  try{
    speakingMicPending=true;drawSpeakingTimer()
    stream=await navigator.mediaDevices.getUserMedia({audio:true})
    if(document.hidden){stream.getTracks().forEach(t=>t.stop());return false}
    const session=S.speakingSession,rec=new MediaRecorder(stream),chunks=[]
    speakingRecorder=rec;recording=true
    speakingAudioStop=new Promise(resolve=>{
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      rec.onstop=async()=>{
        stream.getTracks().forEach(t=>t.stop())
        try{if(chunks.length&&S.speakingSession?.id===session.id){session.audio=await fileData(new Blob(chunks,{type:rec.mimeType}));save('')}}
        finally{recording=false;speakingRecorder=null;speakingAudioStop=null;drawSpeakingTimer();resolve()}
      }
    })
    rec.start()
    setTimeout(()=>{if(speakingRecorder===rec&&rec.state!=='inactive'){rec.stop();toast('Audio captured. Finish and save to keep this session.')}},300000)
    return true
  }catch{
    stream?.getTracks().forEach(t=>t.stop());recording=false
    toast('Microphone unavailable. Your practice timer still works.');return false
  }finally{speakingMicPending=false;drawSpeakingTimer()}
}
async function toggleSpeakingTimer(){
  const s=S.speakingSession;if(!s||speakingMicPending)return
  speakingSync()
  if(s.runningSince){
    s.elapsedMs=speakingElapsed(s);s.runningSince=0
    await stopSpeakingAudio()
  }else{
    const f=main.querySelector('form')
    if(speakingRecorder?.state==='paused')speakingRecorder.resume()
    else if(f.recordAudio.checked&&!s.audio)await startSpeakingAudio()
    s.runningSince=Date.now()
  }
  save('');drawSpeakingTimer()
}
function leaveSpeakingStudio(){
  if(recording||speakingMicPending)return toast('Finish or discard the recording first')
  const s=S.speakingSession
  if(s){s.elapsedMs=speakingElapsed(s);s.runningSince=0;speakingSync();save('')}
  closeSheet()
}
function leaveSpeakingForArchive(){
  if(recording||speakingMicPending)return toast('Finish your recording before comparing')
  leaveSpeakingStudio();listenBack()
}
async function discardSpeakingSession(){
  if(speakingMicPending)return
  if(speakingElapsed()>0&&!confirm('Discard this unsaved practice session?'))return
  await stopSpeakingAudio();delete S.speakingSession;save('Session discarded');closeSheet()
}
async function finishSpeakingSession(){
  const s=S.speakingSession;if(!s||speakingMicPending||savingSpeaking)return
  speakingSync();s.elapsedMs=speakingElapsed(s);s.runningSince=0
  if(s.elapsedMs<1000){drawSpeakingTimer();return toast('Start practicing before saving')}
  savingSpeaking=true
  try{
    await stopSpeakingAudio()
    if(!items('SpeakingSession').some(x=>x.id===s.id)){
      const seconds=Math.floor(s.elapsedMs/1000),l=log(s.date)
      S.items.unshift({id:s.id,kind:'SpeakingSession',name:s.topic||s.drill,date:s.date,seconds,Minutes:seconds/60,drill:s.drill,notes:s.notes,habitChain:s.habitChain,createdAt:new Date().toISOString()})
      S.days[s.date]={...l,voice:Math.round((num(l.voice)+seconds/60)*10000)/10000,drill:s.drill,prompt:s.topic,feedback:s.notes,
        recordings:s.audio?[{id:s.id,src:s.audio,title:s.topic||s.drill,created:new Date().toISOString()},...(l.recordings||[])]:l.recordings||[]}
      const t=S.tasks.find(t=>(t.chain||t.id)===s.habitChain&&isDue(t,s.date)&&isSpeakingHabit(t))
      if(t&&speakingSavedSeconds(t,s.date)>=speakingTarget(t)*60)S.days[s.date][t.id]=true
    }
    delete S.speakingSession;save('Practice saved','chimes');closeSheet()
  }finally{savingSpeaking=false}
}
setInterval(drawSpeakingTimer,250)

PIN_DEFS.Care.render=()=>{
  const c=progressCounts(day,'Care')
  return {value:`${c.v}/${c.n}`,viz:`<div class="mini-meter care-meter"><div class="track" role="progressbar" aria-label="Care habits completed" aria-valuemin="0" aria-valuemax="${c.n||1}" aria-valuenow="${c.v}"><i style="width:${c.p}%;background:var(--green)"></i></div><span>${c.n?(c.v===c.n?'All care complete':`${c.n-c.v} left today`):'No care habits today'}</span></div>`}
}


/* A habit is a saved routine; its schedule versions describe when it was active. */
let habitLibraryFilter='active'
function habitChain(t){return t.chain||t.id}
function habitVersions(t){const key=habitChain(t);return S.tasks.filter(x=>habitChain(x)===key)}
function latestHabits(){
  const map=new Map()
  for(const t of S.tasks)map.set(habitChain(t),t)
  return [...map.values()].sort(compareHabitOrder)
}
function latestHabit(t){return habitVersions(t).at(-1)}
function habitStatus(t){
  if(t.lifecycleStatus==='paused')return 'paused'
  if(t.end&&t.end<=now())return 'finished'
  return t.from>now()?'planned':'active'
}
function isSavedHabit(t){return ['paused','finished'].includes(habitStatus(latestHabit(t)))}
function habitPracticeLabel(t){
  if(isSpeakingHabit(t))return (t.speakingDrill||drills[0])+' · '+speakingTarget(t)+' min'
  if(t.readingBookId)return byId(t.readingBookId)?.name||t.readingBookName||'Linked book'
  if(t.workoutSchedule)return t.workoutTemplateName||'Saved workout'
  return sectionLabel(category(t))
}
function openHabitLibrary(filter='active'){habitLibraryFilter=filter;navigate('habits')}
function habitsPage(){
  const all=latestHabits(),saved=all.filter(isSavedHabit),active=all.filter(t=>!isSavedHabit(t)),list=habitLibraryFilter==='saved'?saved:active
  return subTop('Your habits',btn(ico('plus'),'newHabit()','top-add'))+
    '<div class="page-head"><h1>Your habits</h1><small>Keep a routine. Change when you practice it.</small></div>'+
    `<div class="hl-tabs" role="group" aria-label="Habit library">${[['active','Active',active.length],['saved','Saved',saved.length]].map(([key,label,n])=>btn(label+' <span>'+n+'</span>',`habitLibraryFilter='${key}';render()`,habitLibraryFilter===key?'selected':'')).join('')}</div>`+
    (list.length?'<div class="hl-list">'+list.map(t=>{
      const status=habitStatus(t),section=HABIT_SECTIONS.find(s=>s.key===category(t))||HABIT_SECTIONS.at(-1)
      return `<article class="hl-item" data-chain="${esc(habitChain(t))}"><button type="button" class="hl-open" onclick="habitLibraryDetail('${t.id}')"><span class="pill-badge ${section.color}">${ico(section.icon)}</span><span><b>${esc(t.name)}</b><small>${esc(habitPracticeLabel(t))}</small><small>${status==='planned'?'Starts '+esc(fmt(t.from)):status==='paused'?'Paused · saved for later':status==='finished'?'Schedule finished · saved for later':esc(t.at||t.time||'Anytime')+' · '+esc(freqLabel(t))}</small></span>${ico('chevRight')}</button><div class="hl-actions">${isSavedHabit(t)?btn('Resume',`resumeHabit('${t.id}')`,'btn-soft'):btn('Pause',`pauseHabit('${t.id}')`,'link-btn')}${btn(category(t)==='Speak'?'Switch practice':'Replace',`replaceHabit('${t.id}')`,'link-btn')}</div></article>`
    }).join('')+'</div>':`<div class="empty">${habitLibraryFilter==='saved'?'Paused and finished habits will stay here. Resume any of them when you want.':'No active habits. Add one or resume something from Saved.'}</div>`)+
    '<p class="consistency-footnote">Pausing removes upcoming reminders and goals. Completed days, reading entries, practice recordings and workout history remain saved.</p>'
}
function habitLifecycleEvent(t,action,extra={}){
  S.items.unshift({id:uid(),kind:'HabitLifecycle',name:t.name,date:now(),createdAt:new Date().toISOString(),habitChain:habitChain(t),category:category(t),action,practice:habitPracticeLabel(t),...extra})
}
function closeHabitSchedules(t,effective,reason){
  for(const v of habitVersions(t)){
    if(v.end&&v.end<=effective)continue
    if(effective===now()&&isDue(v,effective)&&done(v,effective))v.retainedCompletionDates=[...new Set([...(v.retainedCompletionDates||[]),effective])]
    v.previousScheduleEnd=v.end||''
    v.end=v.from>effective?v.from:effective
    v.endedReason=reason;v.endedAt=new Date().toISOString()
  }
}
function habitHasUnsavedPractice(t){
  const s=S.speakingSession
  return s?.habitChain===habitChain(t)&&(speakingElapsed(s)>0||s.audio)
}
function habitPracticeChanged(t,x,moves){
  if(category(t)!==x.category)return true
  if(isSpeakingHabit(t)&&x.speakingLink==='studio'&&(t.speakingDrill||drills[0])!==x.speakingDrill)return true
  if(t.readingBookId&&x.readingBookId!==t.readingBookId)return true
  if(t.workoutSchedule&&JSON.stringify(t.workoutMoves||[])!==JSON.stringify(moves))return true
  return false
}
function carryResumedHabitProgress(next,source){
  const versions=habitVersions(source).filter(t=>t.id!==next.id)
  for(const [d,l] of Object.entries(S.days)){
    if(d<next.from||!isDue(next,d))continue
    const complete=versions.some(t=>l[t.id])
    if(complete&&(!isSpeakingHabit(next)||speakingTarget(next)===speakingTarget(source)||speakingSavedSeconds(next,d)>=speakingTarget(next)*60))l[next.id]=true
    const checks=versions.map(t=>l.workoutChecks?.[t.id]).filter(Boolean)
    if(next.workoutSchedule&&checks.length){l.workoutChecks||={};l.workoutChecks[next.id]=Object.assign({},...checks)}
  }
}
function pauseHabit(id){
  let t=S.tasks.find(t=>t.id===id);if(!t)return
  t=latestHabit(t)
  if(isSavedHabit(t))return habitLibraryDetail(t.id)
  if(habitHasUnsavedPractice(t)){voice();return toast('Save or discard this speaking session before pausing its habit')}
  closeHabitSchedules(t,now(),'paused');t.lifecycleStatus='paused'
  habitLifecycleEvent(t,'paused');habitLibraryFilter='saved';formView=null;route='habits';save('Habit paused. Resume it from Saved.');render()
}
function stopHabit(id){pauseHabit(id)}
function resumeHabit(id){
  const source=S.tasks.find(t=>t.id===id);if(!source)return
  const t=latestHabit(source)
  if(!isSavedHabit(t))return habitForm(t.id)
  habitForm('',category(t),t.subcat||'',{mode:'resume',template:structuredClone(t)})
}
function replaceHabit(id){
  const source=S.tasks.find(t=>t.id===id);if(!source)return
  const t=latestHabit(source)
  if(habitHasUnsavedPractice(t)){voice();return toast('Save or discard this speaking session before switching practice')}
  habitForm('',category(t),t.subcat||'',{mode:'replace',template:structuredClone(t)})
}
function habitLibraryDetail(id){
  const source=S.tasks.find(t=>t.id===id);if(!source)return
  const t=latestHabit(source),versions=habitVersions(t),status=habitStatus(t),chain=habitChain(t)
  const records=items('SpeakingSession').filter(e=>e.habitChain===chain),seconds=sum(records,e=>e.seconds)
  const allDates=[...new Set(versions.flatMap(v=>datesBetween(v.from,(v.end&&v.end<=now())?add(v.end,-1):now())).concat(versions.flatMap(v=>v.retainedCompletionDates||[])))].filter(d=>d<=now())
  const opportunities=allDates.flatMap(d=>progressTasks(d).filter(v=>habitChain(v)===chain).map(v=>({v,d}))),completed=opportunities.filter(({v,d})=>done(v,d)).length
  const events=items('HabitLifecycle').filter(e=>e.habitChain===chain).sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''))
  sheet(t.name,`<div class="hl-detail"><span class="hl-status">${status==='paused'?'Paused':status==='finished'?'Finished':status==='planned'?'Scheduled':'Active'}</span><h2>${esc(habitPracticeLabel(t))}</h2><p>${esc(sectionLabel(category(t)))} · ${esc(t.at||t.time||'Anytime')} · ${esc(freqLabel(t))}</p><div class="hl-stat"><b>${completed}<span> / ${opportunities.length}</span></b><small>scheduled habits completed</small>${seconds?'<p>'+speakingClock(seconds*1000)+' saved speaking practice</p>':''}</div><div class="btn-row">${isSavedHabit(t)?btn('Resume habit',`resumeHabit('${t.id}')`,'btn-primary'):btn('Edit habit',`habitForm('${t.id}')`,'btn-primary')}${!isSavedHabit(t)?btn('Pause habit',`pauseHabit('${t.id}')`,'btn-soft'):''}${btn(category(t)==='Speak'?'Switch practice':'Replace habit',`replaceHabit('${t.id}')`,'btn-soft')}</div><h3>Schedule history</h3><div class="hl-timeline">${versions.slice().reverse().map(v=>'<div><b>'+esc(v.name)+'</b><small>'+esc(habitPracticeLabel(v))+'</small><small>'+esc(fmt(v.from))+(v.end&&v.end>v.from?' – '+esc(fmt(add(v.end,-1))):v.end?' · never started':' · until paused')+(v.endedReason?' · '+esc(v.endedReason):'')+'</small></div>').join('')}</div>${events.length?'<details class="more-fields"><summary>Changes</summary><div class="hl-timeline">'+events.map(e=>'<div><b>'+esc(e.action==='replaced'?'Switched to '+e.replacementName:e.action==='resumed'?'Resumed':e.action==='paused'?'Paused':e.action==='started'?'Started':'Scheduled')+'</b><small>'+esc(fmt(e.date))+'</small></div>').join('')+'</div></details>':''}<p class="subtle-note">Open a date in Consistency to see what you completed and recorded. Time is shown only when you saved a timed session.</p>${btn('See daily history',`showHeat('${category(t)}')`,'btn-soft')}</div>`,null,'Save',`openHabitLibrary('${isSavedHabit(t)?'saved':'active'}')`)
}
function progressTasks(d=day,cat='All'){
  if(d<trackingStart())return []
  const key=sectionKey(cat),a=S.tasks.filter(t=>isDue(t,d)||((t.retainedCompletionDates||[]).includes(d)&&done(t,d))).sort((a,b)=>String(a.from||'').localeCompare(String(b.from||''))),map=new Map()
  for(const t of a)map.set(habitChain(t),t)
  return [...map.values()].filter(t=>key==='All'||key==='Mind'&&['Focus','Speak'].includes(category(t))||category(t)===key).sort(compareHabitOrder)
}
function dailyRecordedRows(d=day,cat='All'){
  const rows=beforeLifecycleRecordedRows(d,cat),key=sectionKey(cat),include=c=>key==='All'||key===c||key==='Mind'&&['Focus','Speak'].includes(c)
  if(include('Speak')){
    const records=items('SpeakingSession').filter(e=>e.date===d),tracked=sum(records,e=>e.seconds)/60
    if(records.length){
      const groups=new Map()
      for(const e of records){const k=(e.drill||'Speaking practice')+'\0'+(e.name||'');const a=groups.get(k)||{drill:e.drill||'Speaking practice',topic:e.name,seconds:0};a.seconds+=num(e.seconds);groups.set(k,a)}
      const i=rows.findIndex(r=>r.label==='Speaking practice');if(i>=0)rows.splice(i,1)
      for(const a of groups.values())rows.push({label:a.drill,value:speakingClock(a.seconds*1000)+(a.topic&&a.topic!==a.drill?' · '+a.topic:''),icon:'mic',color:'orange'})
      const other=Math.max(0,num(log(d).voice)-tracked);if(other>.01)rows.push({label:'Other speaking practice',value:Math.round(other*100)/100+' min',icon:'mic',color:'orange'})
    }
  }
  // Keep partial workout work visible even after its schedule is paused or replaced.
  if(include('Workout'))for(const t of S.tasks.filter(t=>t.workoutSchedule&&!progressTasks(d,'Workout').includes(t))){
    const checks=log(d).workoutChecks?.[t.id]||{},moves=t.workoutMoves||[],n=moves.filter((_,i)=>checks[i]).length
    if(n)rows.push({label:t.name,value:n+' / '+moves.length+' exercises · saved routine',icon:'runner',color:'coral'})
  }
  for(const e of items('HabitLifecycle').filter(e=>e.date===d&&include(e.category)))rows.push({label:e.action==='replaced'?'Habit switched':e.action==='paused'?'Habit paused':e.action==='resumed'?'Habit resumed':'Habit scheduled',value:e.name+(e.replacementName?' · '+e.practice+' → '+e.replacementName+' · '+e.replacementPractice:'')+(e.effectiveDate&&e.effectiveDate!==d?' · from '+fmt(e.effectiveDate):''),icon:'check',color:'teal'})
  if(include('Other')&&screenMinutes(d)!==null){const b=screenBreakdown(d);rows.push({label:'Screen time',value:screenDuration(screenMinutes(d))+' total'+(b.classified?' · '+screenDuration(b.useful)+' useful · '+screenDuration(b.scrolling)+' scrolling'+(b.other?' · '+screenDuration(b.other)+' other':''):''),icon:'clock',color:'purple'})}
  return rows
}

function selectHabitAction(userChoice=false){
 const f=main.querySelector('form'),link=f.linkedAction.value
 if(userChoice){
  if(link==='workout')f.category.value='Workout'
  if(link==='speaking')f.category.value='Speak'
  if(link==='book'&&['Other','Speak','Workout'].includes(f.category.value))f.category.value='Focus'
 }
 unifiedHabitFields();refreshSectionHelp()
}
function refreshHabitAction(){
 const f=main.querySelector('form');if(!f?.linkedAction)return
 const link=f.linkedAction.value
 f.querySelectorAll('[data-habit-link]').forEach(el=>el.hidden=el.dataset.habitLink!==link)
 f.readingBookId.disabled=link!=='book'
 f.workoutTemplateId.disabled=link!=='workout'
 f.speakingTarget.disabled=link!=='speaking';f.speakingDrill.disabled=link!=='speaking'
 f.speakingLink.value=link==='speaking'?'studio':'none'
}

function trackingStart(){return S?.trackingStart||'2026-12-27'}
function trackingStartForm(){sheet('Tracking start',field('start','Count habits from',trackingStart(),'date','required max="'+now()+'"')+'<p class="subtle-note">Earlier dates stay available as setup days. Your habits and entries are kept.</p>',x=>{if(!x.start||x.start>now())return toast('Choose today or an earlier date');S.trackingStart=x.start;finish('Tracking start updated')})}
function syncAndroidReminders(){if(!window.Android||!S?.androidReminders)return;const upcoming=[];for(let i=0;i<7;i++){const d=add(now(),i);for(const t of tasks(d)){const at=t.at||t.remind;if(!at||done(t,d))continue;const when=habitTimeForDay(d,at);if(when>Date.now())upcoming.push({when,title:t.name,id:t.id+'-'+d})}}Android.syncReminders(JSON.stringify(upcoming))}

/* Calendar labels use a per-device cutoff. Existing dated records are never moved. */
function appDayFor(timestamp,cutoff=0){
 const t=new Date(timestamp),hour=Number(cutoff)
 if(t.getHours()<(Number.isInteger(hour)&&hour>=0&&hour<=12?hour:0))t.setDate(t.getDate()-1)
 return iso(t)
}
function applySavedDayBoundary(){
 const h=Number(S.dayStartHour??0);dayStartHour=Number.isInteger(h)&&h>=0&&h<=12?h:0
 day=now();lastDate=day
}
function dayStartLabel(hour=dayStartHour){return hour===0?'12 AM · midnight':hour===12?'12 PM':hour+' AM'}
function habitTimeForDay(d,time){
 const hour=Number(time.slice(0,2));return new Date((hour<dayStartHour?add(d,1):d)+'T'+time+':00').getTime()
}
function dayBoundaryForm(){
 sheet('When your day starts','<p class="subtle-note">Midnight is the default. Choose 2, 3 or 4 AM if you stay up late. Your choice stays active until you change it.</p>'+
  '<label>Start a new day at<select name="hour">'+Array.from({length:13},(_,h)=>'<option value="'+h+'" '+(h===dayStartHour?'selected':'')+'>'+dayStartLabel(h)+'</option>').join('')+'</select></label>'+
  '<p class="subtle-note">Today, habit schedules, streaks, progress reports and manual daily logs use this boundary in your phone’s local time. Existing dates and saved records are kept exactly as they are.</p>'+
  '<p class="subtle-note">Android Digital Wellbeing still resets at midnight. With a different app boundary, its calendar-day total may not match your app day; enter the total you mean to track.</p>',saveDayBoundary,'Save day start')
}
function saveDayBoundary(x){
 const h=Number(x.hour);if(!Number.isInteger(h)||h<0||h>12)return toast('Choose a valid start time')
 if(recording||S?.speakingSession?.runningSince||S.timer&&!S.timer.left)return toast('Pause your running session before changing the day boundary')
 S.dayStartHour=h;applySavedDayBoundary();finish('Day now starts at '+dayStartLabel())
}

/* Screen time is one editable total per local calendar date. */
function screenMinutes(d=day){
 const value=log(d)['screen minutes']
 if(value===undefined||value===null||String(value).trim()==='')return null
 const minutes=Number(value)
 return Number.isFinite(minutes)&&minutes>=0&&minutes<=1440?minutes:null
}
function screenDuration(value){
 const total=Math.round(Number(value)),hours=Math.floor(total/60),minutes=total%60
 return hours?hours+' h'+(minutes?' '+minutes+' min':''):minutes+' min'
}
function screenAverage(ds){
 const dates=actualReportDays(ds).filter(d=>screenMinutes(d)!==null),values=dates.map(d=>screenMinutes(d)),breakdowns=dates.map(d=>screenBreakdown(d)).filter(b=>b.classified)
 return {count:values.length,minutes:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,breakdownCount:breakdowns.length,useful:breakdowns.length?sum(breakdowns,b=>b.useful)/breakdowns.length:null,scrolling:breakdowns.length?sum(breakdowns,b=>b.scrolling)/breakdowns.length:null,other:breakdowns.length?sum(breakdowns,b=>b.other)/breakdowns.length:null}
}
function screenBreakdown(d=day){
 const total=screenMinutes(d),l=log(d),has=k=>l[k]!==undefined&&l[k]!==null&&String(l[k]).trim()!==''
 if(total===null||!has('screen useful minutes')&&!has('screen scroll minutes'))return {classified:false,other:total}
 const useful=Number(l['screen useful minutes']||0),scrolling=Number(l['screen scroll minutes']||0)
 if(!Number.isFinite(useful)||!Number.isFinite(scrolling)||useful<0||scrolling<0||useful+scrolling>total)return {classified:false,other:total}
 return {classified:true,useful,scrolling,other:total-useful-scrolling}
}
function screenSummaryStat(ds){
 const a=screenAverage(ds)
 return btn('<small>Screen avg · total</small><b>'+esc(a.count?screenDuration(a.minutes):'Not logged')+'</b>'+(a.breakdownCount?'<small>Useful: '+esc(screenDuration(a.useful))+' / day<br>Scrolling: '+esc(screenDuration(a.scrolling))+' / day'+(a.other?'<br>Unclassified: '+esc(screenDuration(a.other))+' / day':'')+'</small><small>Breakdown: '+a.breakdownCount+' '+(a.breakdownCount===1?'day':'days')+'</small>':'')+'<small>'+a.count+' '+(a.count===1?'day':'days')+' logged · Add / edit</small>','screenTimeForm()','stat-box screen-summary-stat')
}
function screenTimeCard(){
 const value=screenMinutes(),future=day>now(),b=screenBreakdown()
 return gCard('<div class="row"><div><h2>Screen time</h2><small>'+esc(fmtLong(day))+'</small></div>'+(!future?btn(value===null?'＋ Add':'Edit','screenTimeForm()','link-btn'):'')+'</div><div class="screen-time-value">'+esc(value===null?'Not logged':screenDuration(value))+'</div>'+(b.classified?'<div class="stat-grid">'+statBox('Useful / work',screenDuration(b.useful))+statBox('Scrolling / distraction',screenDuration(b.scrolling))+(b.other?statBox('Other / unclassified',screenDuration(b.other)):'')+'</div>':value!==null?'<small>Breakdown not added</small>':'')+'<p class="subtle-note">'+(future?'Add your actual total when this day arrives.':'Log the total and, if you want, separate useful time from scrolling. These stay separate in your progress reports.')+'</p>')
}
function validLogDate(d,latest=now()){return /^\d{4}-\d\d-\d\d$/.test(d||'')&&iso(date(d))===d&&d<=latest}
function screenTimeForm(d=day){
 if(!validLogDate(d))d=now()
 const total=screenMinutes(d),rounded=total===null?null:Math.round(total),b=screenBreakdown(d)
 const inputs=(prefix,label,value)=>'<h3>'+label+'</h3><div class="schedule-grid">'+field(prefix+'Hours','Hours',value===null?'':Math.floor(value/60),'number','min="0" max="24" step="1" inputmode="numeric" placeholder="0"')+field(prefix+'Minutes','Minutes',value===null?'':value%60,'number','min="0" max="59" step="1" inputmode="numeric" placeholder="0"')+'</div>'
 sheet('Screen time','<p class="subtle-note">Enter phone use for this app day. Useful work and scrolling are shown separately; screen time never automatically completes a habit.</p>'+
  field('date','App day',d,'date','required max="'+now()+'" onchange="screenTimeForm(this.value)"')+
  (dayStartHour?'<p class="subtle-note">Your app day runs from '+dayStartLabel()+' to the next '+dayStartLabel()+'. Android’s own screen-time totals reset at midnight, so check the hours that belong to this app day.</p>':'')+
  inputs('total','Total screen time',rounded)+inputs('useful','Useful / work (optional)',b.classified?Math.round(b.useful):null)+inputs('scroll','Scrolling / distraction (optional)',b.classified?Math.round(b.scrolling):null)+
  '<p class="subtle-note">The breakdown cannot exceed the total. Any remainder stays Other / unclassified. You can leave the total blank to calculate it from the two parts. Missing days are excluded from averages.</p>'+
  (total!==null?btn('Remove this entry',"removeScreenTime('"+d+"')",'btn-soft'):''),saveScreenTime,'Save screen time')
}
function saveScreenTime(x){
 if(!validLogDate(x.date))return toast('Choose today or an earlier date')
 const parse=prefix=>{const h=String(x[prefix+'Hours']??'').trim(),m=String(x[prefix+'Minutes']??'').trim();if(!h&&!m)return null;if((h&&!/^\d+$/.test(h))||(m&&!/^\d+$/.test(m))||Number(h)>24||Number(m)>59||Number(h||0)*60+Number(m||0)>1440)throw Error();return Number(h||0)*60+Number(m||0)}
 let total,useful,scrolling
 try{total=parse('total');useful=parse('useful');scrolling=parse('scroll')}catch{return toast('Use whole hours and minutes, with a maximum of 24 hours')}
 const classified=useful!==null||scrolling!==null
 if(total===null&&!classified)return toast('Enter your screen time; use 0 for a zero total')
 if(total===null)total=(useful||0)+(scrolling||0)
 if(total>1440||(useful||0)+(scrolling||0)>total)return toast('The breakdown cannot exceed your total screen time')
 const l={...log(x.date),'screen minutes':total}
 if(classified){l['screen useful minutes']=useful||0;l['screen scroll minutes']=scrolling||0}else{delete l['screen useful minutes'];delete l['screen scroll minutes']}
 S.days[x.date]=l;day=x.date;finish('Screen time saved')
}
function removeScreenTime(d){
 if(screenMinutes(d)===null||!confirm('Remove the screen-time total for '+fmtLong(d)+'? Your other records will stay.'))return
 for(const k of ['screen minutes','screen useful minutes','screen scroll minutes'])delete S.days[d][k];day=d;finish('Screen time removed')
}

/* Sleep belongs to the wake-up date, including bedtimes after midnight. */
function sleepWindow(wakeDate,bed,wake){
 if(!/^\d\d:\d\d$/.test(bed||'')||!/^\d\d:\d\d$/.test(wake||''))return null
 const valid=t=>Number(t.slice(0,2))<24&&Number(t.slice(3))<60
 if(!valid(bed)||!valid(wake))return null
 const bedDate=bed>wake?add(wakeDate,-1):wakeDate
 const elapsed=(new Date(wakeDate+'T'+wake+':00')-new Date(bedDate+'T'+bed+':00'))/3600000
 return {bedDate,wakeDate,hours:Math.round(elapsed*100)/100}
}
function sleepEntryForm(d=day){
 if(!validLogDate(d))d=now()
 const l=log(d),override=l.sleepManualOverride===false?'':l['sleep hours']??'',wakeDate=l.sleepWakeDate||d
 sheet('Sleep',
  '<p class="subtle-note">Sleep belongs to the app day you woke up in. Sleeping at 2 AM and waking at 10 AM counts for that wake-up day.</p>'+
  field('wakeDate','Wake-up calendar date',wakeDate,'date','required max="'+calendarNow()+'" onchange="sleepWindowPreview()"')+
  '<div class="schedule-grid">'+field('bedtime','Fell asleep at',l.bedtime||'','time','oninput="sleepTimesChanged()"')+field('wakeTime','Woke up at',l['wake-up']||'','time','oninput="sleepTimesChanged()"')+'</div>'+
  '<p id="sleep-window-note" class="subtle-note"></p>'+
  field('hours','Actual sleep hours (optional)',override,'number','min="0" max="24" step="0.01" placeholder="Calculated from your times"')+
  '<p class="subtle-note">If you were awake during the night, enter your actual hours above. Changing the times clears the override and recalculates.</p>'+
  field('energy','How is your energy? (optional)',l.energy||'','text'),saveSleepEntry,'Save sleep')
 sleepWindowPreview()
}
function sleepTimesChanged(){const f=main.querySelector('form');f.elements.hours.value='';sleepWindowPreview()}
function sleepWindowPreview(){
 const f=main.querySelector('form'),el=document.getElementById('sleep-window-note');if(!f||!el)return
 const w=sleepWindow(f.elements.wakeDate.value,f.elements.bedtime.value,f.elements.wakeTime.value)
 el.textContent=w?'Fell asleep: '+fmt(w.bedDate)+' · Woke up: '+fmt(w.wakeDate)+' · '+w.hours+' hours between times. Saved under app day '+fmt(appDayFor(new Date(w.wakeDate+'T'+f.elements.wakeTime.value+':00'),dayStartHour))+'.':'Add both times to calculate sleep, or enter your actual hours.'
}
function saveSleepEntry(x){
 if(!validLogDate(x.wakeDate,calendarNow()))return toast('Choose today or an earlier wake-up date')
 const raw=String(x.hours??'').trim(),manual=raw!==''
 if(manual&&(!/^\d+(\.\d{1,2})?$/.test(raw)||Number(raw)>24))return toast('Enter actual sleep hours between 0 and 24')
 const w=sleepWindow(x.wakeDate,x.bedtime,x.wakeTime)
 if((x.bedtime||x.wakeTime)&&!w)return toast('Enter both sleep and wake-up times, or leave both blank')
 if(!manual&&(!w||w.hours<=0||w.hours>24))return toast('Enter different times or your actual sleep hours')
 const wakeInstant=w?new Date(x.wakeDate+'T'+x.wakeTime+':00'):null,bucket=w?appDayFor(wakeInstant,dayStartHour):x.wakeDate
 if(bucket>now()||wakeInstant&&wakeInstant.getTime()>Date.now())return toast('Save this sleep after you have woken up')
 const patch={'sleep hours':manual?Number(raw):w.hours,bedtime:x.bedtime||'','wake-up':x.wakeTime||'',sleepBedDate:w?.bedDate||'',sleepWakeDate:x.wakeDate,sleepManualOverride:manual,energy:x.energy||''}
 S.days[bucket]={...log(bucket),...patch};day=bucket;finish('Sleep saved for your wake-up day')
}
/* Report facts come from unique saved records, not plans or live timers. */
function validDateKey(d){return typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&iso(date(d))===d}
function safeAmount(value){const n=Number(value);return Number.isFinite(n)&&n>=0?n:0}
function roundMetric(value){return Math.round(value*100)/100}
function uniqueRecords(kind){
 const seen=new Set();return items(kind).filter((e,i)=>{const key=e.id||'unkeyed-'+i;if(seen.has(key))return false;seen.add(key);return true})
}
function actualReportDays(ds){
 return [...new Set((Array.isArray(ds)?ds:[]).filter(d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&iso(date(d))===d&&d<=now()))].sort()
}
function loggedAverage(ds,key,max=Infinity){
 const values=actualReportDays(ds).map(d=>log(d)[key]===undefined&&key==='water ml'?log(d).water:log(d)[key]).filter(v=>v!==undefined&&v!==null&&String(v).trim()!==''&&Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=max).map(Number)
 return {value:values.length?(values.reduce((a,b)=>a+b,0)/values.length).toFixed(1):'—',count:values.length}
}
function savedSpeakingMinutes(d){return sum(uniqueRecords('SpeakingSession').filter(e=>e.date===d),e=>safeAmount(e.seconds)/60)}
function studyMinutes(d){return sum(uniqueRecords('Study').filter(e=>e.date===d),e=>safeAmount(e.Minutes))}
function loggedWorkoutSessions(d){
 const l=log(d)
 if(Array.isArray(l.sessions)){const seen=new Set();return l.sessions.filter((s,i)=>{if(!s||!['Completed','Partial','Skipped','Rest','Planned'].includes(s.status))return false;const key=s.id||'index-'+i;if(seen.has(key))return false;seen.add(key);return true})}
 return l.status&&!l.planAutoStatus?sessions(d):[]
}
function hasRecordedTraining(d){
 if(loggedWorkoutSessions(d).some(s=>['Completed','Partial'].includes(s.status)))return true
 if(planItems(d).some(m=>m.done))return true
 return S.tasks.some(t=>t.workoutSchedule&&(done(t,d)||(t.workoutMoves||[]).some((_,i)=>log(d).workoutChecks?.[t.id]?.[i])))
}
function personalRecordEntries(end=now()){
 const records=new Map()
 for(const d of Object.keys(S.days).filter(d=>validLogDate(d,end)).sort())for(const session of loggedWorkoutSessions(d).filter(s=>['Completed','Partial'].includes(s.status)))for(const m of session.moves||[]){
  const name=String(m.name||'').trim();if(!name)continue
  for(const [key,unit] of [['kg','kg'],['km','km'],['Reps','reps']]){
   const value=safeAmount(m[key]);if(!value)continue
   const id=name.toLocaleLowerCase()+'\0'+unit,old=records.get(id)
   if(!old||value>old.value)records.set(id,{name,unit,value,date:d})
  }
 }
 return [...records.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.unit.localeCompare(b.unit))
}
function progressPeriodDays(mode=reportMode,d=day){return mode==='Day'?[d]:mode==='Week'?range(7).map(i=>add(d,i-(date(d).getDay()+6)%7)):monthDays(d)}
function progressComparison(ds,mode){
 const observed=actualReportDays(ds);if(!observed.length)return {current:[],previous:[]}
 const first=[...ds].sort()[0],previous=mode==='Month'?monthDays(add(first,-1)):range(mode==='Week'?7:1).map(i=>add(first,i-(mode==='Week'?7:1)))
 const count=Math.min(observed.length,previous.length);return {current:observed.slice(0,count),previous:previous.slice(0,count)}
}
function habitStreakRecords(end=now()){
 end=end>now()?now():end
 const chains=new Map();for(const t of S.tasks)if(t.from<=end){const a=chains.get(habitChain(t))||[];a.push(t);chains.set(habitChain(t),a)}
 return [...chains].map(([chain,versions])=>{
  versions.sort((a,b)=>a.from.localeCompare(b.from));const task=versions.at(-1),start=[trackingStart(),versions[0].from].sort().at(-1);let n=0
  for(let d=end;d>=start;d=add(d,-1)){
   const t=progressTasks(d).find(t=>habitChain(t)===chain);if(!t)continue
   if(done(t,d))n++;else if(d!==now())break
  }
  const status=task.end&&task.end<=end?(task.lifecycleStatus==='paused'?'Paused':'Finished'):task.from>end?'Planned':'Active'
  return {task,streak:n,status}
 }).sort((a,b)=>compareHabitOrder(a.task,b.task))
}
function progressHistory(ds){
 return actualReportDays(ds).map(d=>{
  const rows=dailyRecordedRows(d),complete=progressCounts(d).v,milestones=items('Milestone').filter(e=>e.date===d)
  const labels=[complete&&complete+' habits complete',...rows.map(r=>r.label),...milestones.map(e=>e.name)].filter(Boolean)
  return {date:d,summary:[...new Set(labels)].join(' · ')}
 }).filter(r=>r.summary).sort((a,b)=>b.date.localeCompare(a.date))
}
function openProgressDay(d){day=d;reportMode='Day';showHeat('All')}
function openProgressWorkout(d){day=d;page=1;panel=0;route='';workout()}
function vocabularyReviewDay(word){
 if(word.lastReviewedDay)return word.lastReviewedDay
 if(/^\d{4}-\d\d-\d\d$/.test(word.lastReviewed||''))return word.lastReviewed
 const t=new Date(word.lastReviewed);return Number.isNaN(t.getTime())?'':appDayFor(t,dayStartHour)
}
function vocabularyReviewCount(d){return new Set([...(log(d).vocabularyReviews||[]),...items('Vocabulary').filter(w=>vocabularyReviewDay(w)===d).map(w=>w.id)]).size}
function syncReadingCompletions(bookId,d){
 const l=log(d),sources={...(l.habitCompletionSources||{})}
 for(const [id,source] of Object.entries(sources)){
  if(source.kind!=='reading'||source.bookId!==bookId)continue
  const ids=(source.entryIds||[]).filter(key=>{const e=byId(key);return e?.kind==='BookEntry'&&e.bookId===bookId&&e.date===d})
  if(ids.length)sources[id]={...source,entryIds:ids};else{delete l[id];delete sources[id]}
 }
 if(S.days[d])S.days[d].habitCompletionSources=sources
}

