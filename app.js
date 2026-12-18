import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, where, serverTimestamp, writeBatch, deleteField }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { new: 'جديد', doing: 'قيد التنفيذ', review: 'بانتظار المراجعة', revision: 'تعديلات مطلوبة', done: 'مكتمل' };
const ORDER = ['new', 'doing', 'review', 'revision', 'done'];
const TYPES = ['رندر خارجي', 'رندر داخلي', 'تصميم معماري', 'تصميم داخلي', 'فيديو / أنيميشن', 'تعديلات على مشروع سابق', 'أخرى'];
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const FAKE_DOMAIN = '@office.local';
const PALETTE = ['#1d5f8a', '#1f7a4d', '#c2570c', '#7a3fb5', '#b3261e', '#0f766e', '#be2e78', '#7a5230', '#475569', '#a16207'];
const PALETTE_NAMES = ['أزرق', 'أخضر', 'برتقالي', 'بنفسجي', 'أحمر', 'فيروزي', 'وردي', 'بني', 'رمادي', 'ذهبي'];

const S = {
  uid: null, manager: false, me: null, projects: [], staff: [], pLoaded: false, sLoaded: false,
  tab: 'projects', rM: new Date().getMonth(), clSel: '', clForm: false, menuFor: null, rOpen: {}, fSel: new Set(), fConfirm: null, fLast: null, rY: new Date().getFullYear(), fStaff: 'all', fStatus: 'active', editing: null, confirmDel: null, confirmStaff: null, confirmPay: null, revEdit: {}, clients: [], editingClient: null, confirmClient: null, collapsed: {}, colorPick: null,
  noteEdit: {}, drafts: {}, pending: false, subs: [], fin: {}, clOpen: {}, clInc: {}, clNote: {}, pay: [], payFor: null, confirmCPay: null, inv: null
};

const VAPID_PUBLIC = 'BHssSfFubIzJ3TxQElM-Z5lYClZGivvqJ9hgonsiob98uKWJc3ZNWFEorS-ofHXq0opuPOrt4w60rOhj_M8d3wQ';
const configured = firebaseConfig.apiKey && firebaseConfig.apiKey !== 'PASTE_HERE';
let app, auth, db;
if (configured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  // نسخة محلية على الجهاز: تعمل بدون إنترنت وتُزامَن تلقائياً عند عودته
  try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
  catch (e) { console.warn(e); db = getFirestore(app); }
}

// ---------- theme (dark mode) ----------
const SUN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
function effectiveDark() {
  const t = document.documentElement.getAttribute('data-theme');
  return t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
}
function paintThemeBtn() {
  const dark = effectiveDark();
  document.querySelectorAll('.theme-btn').forEach(b => { b.innerHTML = dark ? SUN : MOON; b.setAttribute('aria-label', dark ? 'الوضع الفاتح' : 'الوضع الداكن'); b.title = dark ? 'الوضع الفاتح' : 'الوضع الداكن'; });
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', dark ? '#1f1f1f' : '#ffffff');
}
function toggleTheme() {
  const mode = effectiveDark() ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', mode);
  try { localStorage.setItem('theme', mode); } catch (e) { }
  paintThemeBtn();
}
try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintThemeBtn); } catch (e) { }

// ---------- helpers ----------
let tt;
function toast(m, err) { const t = $('toast'); t.textContent = m; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 3000); }
function errText(e) {
  const c = (e && e.code) || '';
  if (c.includes('permission-denied')) return 'ما عندك صلاحية لهذا الإجراء.';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found') || c.includes('invalid-email')) return 'اسم المستخدم أو كلمة السر غلط.';
  if (c.includes('email-already-in-use')) return 'اسم المستخدم هذا مستخدم من قبل.';
  if (c.includes('weak-password')) return 'كلمة السر ضعيفة، استعمل 6 أحرف على الأقل.';
  if (c.includes('too-many-requests')) return 'محاولات كثيرة، انتظر شوية وجرّب.';
  if (c.includes('network')) return 'ما فيه اتصال بالإنترنت.';
  return 'صار خطأ، جرّب مرة ثانية.';
}
async function run(fn, ok) {
  try {
    const pr = Promise.resolve().then(fn);
    // بدون اتصال: الحفظ يتم على الجهاز فوراً ولا ننتظر الخادم
    const r = await Promise.race([pr.then(() => 'ok'), new Promise(res => setTimeout(() => res('slow'), navigator.onLine ? 8000 : 700))]);
    if (r === 'slow') { pr.catch(e => console.error(e)); toast(navigator.onLine ? 'جارٍ الحفظ…' : 'لا يوجد إنترنت — حُفظ على الجهاز وسيُرفع تلقائياً عند عودته'); return true; }
    if (ok) toast(ok); return true;
  } catch (e) { console.error(e); toast(errText(e), true); return false; }
}
function toEmail(u) {
  u = (u || '').trim().toLowerCase();
  if (u.includes('@')) return u;
  if (!/^[a-z0-9._-]{2,30}$/.test(u)) return null;
  return u + FAKE_DOMAIN;
}
const isSelf = id => !!(S.manager && id && id === S.uid);
function colorOf(id) {
  if (isSelf(id)) return '#434343';
  const i = S.staff.findIndex(x => x.id === id);
  if (i < 0) return '#64748b';
  const s = S.staff[i];
  return PALETTE.includes(s.color) ? s.color : PALETTE[i % PALETTE.length];
}
function staffName(id) { if (isSelf(id)) return 'أنا (المدير)'; const s = S.staff.find(x => x.id === id); return s ? s.name : (id ? 'موظف محذوف' : 'بدون موظف'); }
function parseD(s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
function dayWord(n) { return n === 2 ? 'يومين' : (n >= 3 && n <= 10 ? n + ' أيام' : n + ' يوم'); }
// التست: توقّف العدّ بانتظار رد الشركة. تعويض الانتظار: أقل من 3 أيام = 0، 3 أيام = +3، أكثر من 3 = +7
const testDays = p => Math.max(0, Math.floor((Date.now() - Number(p.testAt)) / 864e5));
const testBonus = w => (w > 3 ? 7 : (w === 3 ? 3 : 0));
const isWaiting = p => Number(p.testAt) > 0 && p.status !== 'done';
function dueInfo(p) {
  if (isWaiting(p)) {
    const w = testDays(p), b = testBonus(w), rem = (Number(p.testRem) || 0) + b;
    return { label: '', diff: rem, lvl: 'wait', num: String(rem), txt: 'متوقف · بانتظار رد الشركة', small: 'منذ ' + (w === 0 ? 'اليوم' : dayWord(w)) + (b ? ' · أُضيف ' + dayWord(b) + ' تعويضاً' : '') };
  }
  const d = parseD(p.due); if (!d) return null;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((d - t) / 864e5);
  const label = d.getDate() + ' ' + MONTHS[d.getMonth()];
  if (p.status === 'done') {
    if (!p.doneAt) return { label, diff, lvl: 'done', num: '✓', txt: 'تم التسليم' };
    const dn = new Date(p.doneAt); dn.setHours(0, 0, 0, 0);
    const delta = Math.round((d - dn) / 864e5);
    const small = `موعد التسليم: ${label} · سُلّم: ${dn.getDate()} ${MONTHS[dn.getMonth()]}`;
    if (delta > 0) return { label, diff, lvl: 'ok', num: '✓', txt: 'سُلّم قبل الموعد بـ ' + dayWord(delta), small };
    if (delta === 0) return { label, diff, lvl: 'ok', num: '✓', txt: 'سُلّم في الموعد', small };
    return { label, diff, lvl: 'late', num: String(-delta), txt: (-delta === 1 ? 'يوم' : 'أيام') + ' تأخير عند التسليم', small };
  }
  const n = Math.abs(diff);
  if (diff < 0) return { label, diff, lvl: 'late', num: String(n), txt: n === 1 ? 'يوم تأخير' : 'أيام تأخير' };
  if (diff === 0) return { label, diff, lvl: 'late', num: 'اليوم', txt: 'آخر موعد للتسليم' };
  const lvl = diff <= 3 ? 'hot' : (diff <= 7 ? 'warn' : 'ok');
  return { label, diff, lvl, num: String(diff), txt: diff === 1 ? 'يوم متبقي' : 'أيام متبقية' };
}
const fmt = n => (Math.round(n * 1000) / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 });
const lyd = n => fmt(n) + ' د.ل';
const tms = v => (v && typeof v.toMillis === 'function') ? v.toMillis() : (Number(v) || 0);
const valOf = p => { const f = S.fin[p.id]; return f && Number(f.value) > 0 ? Number(f.value) : 0; };
const pctOf = p => { const f = S.fin[p.id]; return f ? Number(f.pct) || 0 : 0; };
const feeOf = p => Number(p.fee) > 0 ? Number(p.fee) : 0;
const owed = list => list.filter(p => p.status === 'done' && !p.paid).reduce((s, p) => s + feeOf(p), 0);
const received = list => list.filter(p => p.paid).reduce((s, p) => s + feeOf(p), 0);
const isActive = p => p.status !== 'done';
const isLate = p => { const d = dueInfo(p); return isActive(p) && d && d.diff < 0; };
function sortP(a, b) {
  const da = a.status === 'done' ? 1 : 0, dbb = b.status === 'done' ? 1 : 0; if (da !== dbb) return da - dbb;
  const x = parseD(a.due), y = parseD(b.due);
  if (x && y && +x !== +y) return x - y; if (x && !y) return -1; if (!x && y) return 1;
  return (b.createdAt || 0) - (a.createdAt || 0);
}
function byStatus(list) {
  return list.filter(p => {
    const st = STATUS[p.status] ? p.status : 'new';
    if (S.fStatus === 'active') return st !== 'done';
    if (S.fStatus === 'review') return st === 'review';
    if (S.fStatus === 'revision') return st === 'revision';
    if (S.fStatus === 'done') return st === 'done';
    return true;
  });
}
function statusChips(list, el) {
  const n = { active: list.filter(isActive).length, review: list.filter(p => p.status === 'review').length, revision: list.filter(p => p.status === 'revision').length, done: list.filter(p => p.status === 'done').length, all: list.length };
  const defs = [['active', 'النشطة'], ['review', 'للمراجعة'], ['revision', 'تعديلات'], ['done', 'المكتملة'], ['all', 'الكل']];
  el.innerHTML = defs.map(d => `<button class="chip" data-act="fstatus" data-v="${d[0]}" aria-pressed="${S.fStatus === d[0]}">${d[1]}<i>${n[d[0]]}</i></button>`).join('');
}

// ---------- screens ----------
function show(which) {
  for (const id of ['login', 'setup', 'noaccess', 'app']) $(id).hidden = id !== which;
}

// ---------- card ----------
function card(p, mode) {
  const st = STATUS[p.status] ? p.status : 'new';
  const due = dueInfo(p);
  const link = /^https:\/\//.test(p.link || '') ? p.link : null;
  let h = `<article class="proj" data-id="${esc(p.id)}">`;
  h += `<div class="ph"><h3>${esc(p.name)}</h3><span class="pill s-${st}">${STATUS[st]}</span></div>`;
  const meta = [];
  if (mode === 'm') meta.push(`<span class="who" style="background:${colorOf(p.assignee)};color:#fff">${esc(staffName(p.assignee))}</span>`);
  if (p.client) meta.push(`<span>${esc(p.client)}</span>`);
  if (p.type) meta.push(`<span>${esc(p.type)}</span>`);
  if (p.priority === 'urgent') meta.push('<span class="urgent">مستعجل</span>');
  if (p.finalReq) meta.push('<span class="finalb">مرحلة الفاينال</span>');
  if (meta.length) h += `<div class="meta">${meta.join('')}</div>`;
  if (due) h += `<div class="cd cd-${due.lvl}"><b>${due.num}</b><span>${due.txt}<small>${due.small || 'موعد التسليم: ' + due.label}</small></span></div>`;
  if (st === 'done' && p.doneAt && p.createdAt) {
    const c = new Date(p.createdAt), e = new Date(p.doneAt); c.setHours(0, 0, 0, 0); e.setHours(0, 0, 0, 0);
    const days = Math.max(0, Math.round((e - c) / 864e5));
    h += `<div class="dur">مدة الإنجاز: <b>${days === 0 ? 'في نفس اليوم' : dayWord(days)}</b> <span>(من ${c.getDate()} ${MONTHS[c.getMonth()]} إلى ${e.getDate()} ${MONTHS[e.getMonth()]})</span></div>`;
  }
  if (feeOf(p)) h += `<div class="fee"><span>${mode === 'm' ? 'الأتعاب' : 'أتعابك'}</span><b>${lyd(feeOf(p))}</b><i class="pd ${p.paid ? 'yes' : 'no'}">${p.paid ? 'مسددة' : 'غير مسددة'}</i></div>`;
  if (mode === 'm' && valOf(p)) h += `<div class="fee fin"><span>قيمة المشروع</span><b>${lyd(valOf(p))}</b><i class="pd">${isSelf(p.assignee) ? 'تنفيذ المدير · كامل القيمة للمكتب' : 'الموظف ' + fmt(pctOf(p)) + '% · المكتب ' + lyd(valOf(p) - feeOf(p))}</i></div>`;
  if (st === 'revision') {
    if (mode === 'm' && S.revEdit[p.id]) {
      const rv = S.drafts['r' + p.id] != null ? S.drafts['r' + p.id] : (p.revisionNote || '');
      h += `<div class="rev"><label class="lbl" for="r-${esc(p.id)}">ما المطلوب تعديله؟ (يظهر للموظف)</label><textarea id="r-${esc(p.id)}" data-act="rdraft" data-id="${esc(p.id)}" maxlength="1500" placeholder="مثال: غيّر الإضاءة في الصالة، وزِد زاوية الواجهة الجانبية…">${esc(rv)}</textarea>` +
        `<div class="acts" style="border:0;padding:0;margin:0 0 8px"><button class="btn small" data-act="rev-wa" data-id="${esc(p.id)}">تم إرسال التعديلات على الواتس أب</button></div>` +
        `<div class="acts" style="border:0;padding:0;margin:0"><button class="btn small primary" data-act="rev-save" data-id="${esc(p.id)}">حفظ التعديلات المطلوبة</button><button class="btn small" data-act="rev-cancel" data-id="${esc(p.id)}">لاحقاً</button></div></div>`;
    } else if (p.revisionNote) h += `<p class="rev"><span class="lbl">التعديلات المطلوبة</span>${esc(p.revisionNote)}</p>`;
    else if (mode === 'm') h += `<p class="rev"><span class="lbl">التعديلات المطلوبة</span>لم تكتب التفاصيل بعد.</p>`;
  }
  if (p.finalReq && st === 'doing') h += `<p class="rev final"><span class="lbl">اعتماد الزبون</span>الزبون ما عنده ملاحظات. أعطِ الفاينال ثم أرسله للمراجعة.</p>`;
  if (p.clientNotes) h += `<p class="cnotes"><span class="lbl">ملاحظات ثابتة عن ${esc(p.client || 'الزبون')} (التزم بها)</span>${esc(p.clientNotes)}</p>`;
  if (p.notes) h += `<p class="notes"><span class="lbl">المطلوب</span>${esc(p.notes)}</p>`;
  if (p.progress && !(mode === 'e' && S.noteEdit[p.id])) h += `<p class="notes"><span class="lbl">${mode === 'm' ? 'تحديث الموظف' : 'ملاحظتك'}</span>${esc(p.progress)}</p>`;
  if (link) h += `<a href="${esc(link)}" target="_blank" rel="noopener">فتح ملفات المشروع</a>`;

  if (mode === 'm') {
    h += '<div class="acts">';
    h += `<label><span class="sr">الحالة</span><select data-act="status" data-id="${esc(p.id)}">` +
      ORDER.map(k => `<option value="${k}"${k === st ? ' selected' : ''}>${STATUS[k]}</option>`).join('') + '</select></label>';
    if (st !== 'done') h += isWaiting(p) ? `<button class="btn small primary" data-act="test-back" data-id="${esc(p.id)}">وصل الرد · استئناف العد</button>` : `<button class="btn small" data-act="test-sent" data-id="${esc(p.id)}">تم إرسال التست</button>`;
    if ((st === 'review' || st === 'revision' || isWaiting(p)) && !p.finalReq) h += `<button class="btn small final-btn" data-act="final-ok" data-id="${esc(p.id)}">أعطي فاينال</button>`;
    if (st === 'revision' && !S.revEdit[p.id]) h += `<button class="btn small" data-act="rev-edit" data-id="${esc(p.id)}">${p.revisionNote ? 'تغيير نص التعديلات' : 'اكتب التعديلات'}</button>`;
    const pencil = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
    const mopen = S.menuFor === p.id;
    h += `<div class="pmenu"><button class="btn small icon" data-act="pmenu" data-id="${esc(p.id)}" aria-label="تعديل أو حذف" aria-expanded="${mopen}">${pencil}</button>` +
      (mopen ? '<div class="pm-list">' + (S.confirmDel === p.id
        ? `<span class="pm-q">حذف هذا المشروع نهائياً؟</span><button class="btn small danger solid" data-act="del-yes" data-id="${esc(p.id)}">تأكيد الحذف</button><button class="btn small" data-act="del-no">إلغاء</button>`
        : `<button class="btn small" data-act="edit" data-id="${esc(p.id)}">تعديل</button><button class="btn small danger" data-act="del" data-id="${esc(p.id)}">حذف</button>`) + '</div>' : '') + '</div>';
    h += '</div>';
  } else if (S.noteEdit[p.id]) {
    const v = S.drafts[p.id] != null ? S.drafts[p.id] : (p.progress || '');
    h += `<div class="note-edit"><label class="sr" for="n-${esc(p.id)}">ملاحظة التقدم</label><textarea id="n-${esc(p.id)}" data-act="draft" data-id="${esc(p.id)}" maxlength="1000" placeholder="وين وصلت؟ أي مشكلة أو نقص في المعلومات؟">${esc(v)}</textarea>` +
      `<div class="acts" style="border:0;padding:0;margin:0"><button class="btn small primary" data-act="note-save" data-id="${esc(p.id)}">حفظ الملاحظة</button><button class="btn small" data-act="note-cancel" data-id="${esc(p.id)}">إلغاء</button></div></div>`;
  } else if (st !== 'done') {
    h += '<div class="acts">';
    if (st === 'new') h += `<button class="btn small primary" data-act="next" data-id="${esc(p.id)}" data-to="doing">بدأت العمل</button>`;
    if (st === 'doing' || st === 'revision') h += `<button class="btn small primary" data-act="next" data-id="${esc(p.id)}" data-to="review">${st === 'revision' ? 'نفّذت التعديلات وأرسلتها' : 'أرسلت للمراجعة'}</button>`;
    if (st === 'review') h += '<span class="muted">بانتظار مراجعة المهندس</span>';
    if (st !== 'done') h += `<button class="btn small" data-act="note-edit" data-id="${esc(p.id)}">${p.progress ? 'تعديل الملاحظة' : 'إضافة ملاحظة'}</button>`;
    h += '</div>';
  }
  return h + '</article>';
}

// ---------- manager ----------
function renderManager() {
  $('tabP').setAttribute('aria-selected', S.tab === 'projects');
  $('tabS').setAttribute('aria-selected', S.tab === 'staff');
  $('tabC').setAttribute('aria-selected', S.tab === 'clients');
  $('tabA').setAttribute('aria-selected', S.tab === 'accounts');
  $('tabF').setAttribute('aria-selected', S.tab === 'finance');
  $('paneFinance').hidden = S.tab !== 'finance';
  renderFinance();
  $('tabR').setAttribute('aria-selected', S.tab === 'reports');
  $('paneReports').hidden = S.tab !== 'reports';
  renderReports();
  $('paneAccounts').hidden = S.tab !== 'accounts';
  renderAccounts();
  $('paneClients').hidden = S.tab !== 'clients';
  renderClients();
  $('paneProjects').hidden = S.tab !== 'projects';
  $('paneStaff').hidden = S.tab !== 'staff';
  const P = S.projects;
  const act = P.filter(isActive).length, rev = P.filter(p => p.status === 'review').length, late = P.filter(isLate).length;
  $('stats').innerHTML = `<div class="stat"><b>${act}</b><span>مشاريع نشطة</span></div>` +
    `<div class="stat"><b>${rev}</b><span>بانتظار مراجعتك</span></div>` +
    `<div class="stat${late ? ' alert' : ''}"><b>${late}</b><span>متأخرة</span></div>`;
  const owedAll = owed(P);
  $('mMoney').hidden = !owedAll;
  $('mMoney').innerHTML = owedAll ? `<span>أتعاب مستحقة للموظفين (مشاريع مكتملة غير مسددة)</span><b>${lyd(owedAll)}</b>` : '';
  const noneN = P.filter(p => !p.assignee).length;
  if (S.fStaff === '_none' && !noneN) S.fStaff = 'all';
  {
    const t = (v, label, ini, col, list) => {
      const on = S.fStaff === v, n = list.filter(isActive).length, late = list.filter(isLate).length, due = owed(list);
      const more = on ? (late ? ` · <i class="lt">${late} متأخر</i>` : '') + (due ? ` · مستحق له ${lyd(due)}` : '') : '';
      return `<button class="btab${on ? ' on' : ''}" role="tab" data-act="fstaff" data-v="${esc(v)}" aria-selected="${on}" style="--tc:${col}"><span class="av" aria-hidden="true">${esc(ini)}</span><span class="bt"><b>${esc(label)}</b><small>${n} مشروع نشط${more}</small></span></button>`;
    };
    let tabs = t('all', 'الكل', 'ك', '#434343', P);
    S.staff.forEach(s => { tabs += t(s.id, s.name, (s.name || '?').trim().charAt(0), colorOf(s.id), P.filter(p => p.assignee === s.id)); });
    tabs += t(S.uid, 'أنا (المدير)', 'أ', colorOf(S.uid), P.filter(p => isSelf(p.assignee)));
    if (noneN) tabs += t('_none', 'بدون موظف', '؟', '#8a8a8a', P.filter(p => !p.assignee));
    const box = $('staffChips');
    box.style.setProperty('--tc', S.fStaff === 'all' ? '#434343' : (S.fStaff === '_none' ? '#8a8a8a' : colorOf(S.fStaff)));
    if (box.dataset.h !== tabs) { box.innerHTML = tabs; box.dataset.h = tabs; }
    if (box.dataset.sel !== S.fStaff) { box.dataset.sel = S.fStaff; const on = box.querySelector('.btab.on'); if (on) box.scrollTo({ left: on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2, behavior: 'auto' }); }
  }
  const base = S.fStaff === 'all' ? P : (S.fStaff === '_none' ? P.filter(p => !p.assignee) : P.filter(p => p.assignee === S.fStaff));
  statusChips(base, $('statusChips'));
  const list = byStatus(base).slice().sort(sortP);
  if (!P.length) $('mList').innerHTML = '<div class="empty"><strong>ما فيه مشاريع بعد</strong>أضف موظفيك من تبويب «الموظفون»، ثم اضغط «+ مشروع جديد» وأسنده لواحد منهم.</div>';
  else if (!list.length) $('mList').innerHTML = '<div class="empty">ما فيه مشاريع في هذه القائمة.</div>';
  else if (S.fStaff !== 'all') {
    $('mList').innerHTML = `<div class="glist tabbed" style="--gc:${S.fStaff === '_none' ? '#8a8a8a' : colorOf(S.fStaff)}">${list.map(p => card(p, 'm')).join('')}</div>`;
  } else {
    // تجميع المشاريع حسب الموظف: كل موظف له قسم خاص
    const ids = S.staff.map(s => s.id);
    const extra = [...new Set(list.map(p => p.assignee || '').filter(id => !ids.includes(id)))];
    const html = ids.concat(extra).map(sid => {
      const items = list.filter(p => (p.assignee || '') === sid);
      if (!items.length) return '';
      const all = P.filter(p => (p.assignee || '') === sid);
      const name = sid ? staffName(sid) : 'بدون موظف';
      const nAct = all.filter(isActive).length, nLate = all.filter(isLate).length, due = owed(all);
      const open = !S.collapsed[sid];
      return `<section class="group" style="--gc:${colorOf(sid)}"><button class="gh" data-act="toggle-group" data-id="${esc(sid)}" aria-expanded="${open}">` +
        `<span class="av" aria-hidden="true">${esc(name.trim().charAt(0))}</span>` +
        `<span class="gt"><b>${esc(name)}</b><small>${nAct} مشروع نشط${nLate ? ` · <i class="lt">${nLate} متأخر</i>` : ''}${due ? ` · مستحق له ${lyd(due)}` : ''}</small></span>` +
        `<span class="chev">${open ? '▾' : '◂'}</span></button>` +
        (open ? `<div class="glist">${items.map(p => card(p, 'm')).join('')}</div>` : '') + '</section>';
    }).join('');
    $('mList').innerHTML = html;
  }

  const sl = $('staffList');
  if (!S.staff.length) sl.innerHTML = '<div class="empty"><strong>ما أضفت أي موظف بعد</strong>استعمل النموذج فوق لإنشاء حساب لكل موظف.</div>';
  else sl.innerHTML = S.staff.map(s => {
    const n = P.filter(p => p.assignee === s.id && isActive(p)).length;
    const owedAmt = owed(P.filter(p => p.assignee === s.id));
    const del = S.confirmStaff === s.id
      ? `<span><button class="btn small danger solid" data-act="staff-yes" data-id="${esc(s.id)}">تأكيد</button> <button class="btn small" data-act="staff-no">إلغاء</button></span>`
      : `${(s.login || '').includes('@') ? `<button class="btn small" data-act="staff-reset" data-id="${esc(s.id)}">رابط تغيير كلمة السر</button> ` : ''}<button class="btn small danger" data-act="staff-del" data-id="${esc(s.id)}">إزالة</button>`;
    const swatches = S.colorPick === s.id ? `<div class="swatches" role="group" aria-label="لون ${esc(s.name)}">` + PALETTE.map((hex, i) =>
      `<button class="sw${colorOf(s.id) === hex ? ' on' : ''}" data-act="set-color" data-id="${esc(s.id)}" data-v="${hex}" style="background:${hex}" aria-label="${PALETTE_NAMES[i]}" title="${PALETTE_NAMES[i]}"></button>`).join('') + '</div>' : '';
    return `<div class="staff-item"><div class="staff-row"><button class="av av-btn" data-act="color-pick" data-id="${esc(s.id)}" style="background:${colorOf(s.id)};color:#fff" aria-label="تغيير لون ${esc(s.name)}" title="اضغط لتغيير اللون">${esc((s.name || '?').trim().charAt(0))}</button><div class="grow"><b>${esc(s.name)}</b><span class="muted" dir="ltr">${esc(s.login || '')}</span> <span class="muted">· ${n} مشروع نشط</span>${owedAmt ? `<span class="owed">مستحق له: ${lyd(owedAmt)}</span>` : ''}</div>${del}</div>${swatches}</div>`;
  }).join('');
  fillAssignee();
}
function calcFees(list) {
  const total = list.reduce((s, p) => s + feeOf(p), 0);
  const paid = list.filter(p => p.paid).reduce((s, p) => s + feeOf(p), 0);
  const dueNow = owed(list), rem = total - paid;
  return { total, paid, rem, dueNow, working: rem - dueNow, n: list.filter(p => feeOf(p)).length };
}
function figs(f) {
  return `<div class="figs"><div class="fig"><span>إجمالي الأتعاب</span><b>${lyd(f.total)}</b></div>` +
    `<div class="fig"><span>تم تسديده</span><b>${lyd(f.paid)}</b></div>` +
    `<div class="fig rem"><span>المتبقي</span><b>${lyd(f.rem)}</b></div></div>` +
    (f.rem ? `<p class="muted fsub">من المتبقي: مستحق الآن (مشاريع مكتملة) <b>${lyd(f.dueNow)}</b> · على مشاريع قيد العمل <b>${lyd(f.working)}</b></p>` : '');
}
function repCalc(list, y, m) {
  const d = list.filter(p => { if (p.status !== 'done' || !p.doneAt) return false; const t = new Date(p.doneAt); return t.getFullYear() === y && (m < 0 || t.getMonth() === m); });
  const value = d.reduce((a, p) => a + valOf(p), 0), emp = d.reduce((a, p) => a + feeOf(p), 0);
  return { n: d.length, value, emp, net: value - emp, paid: d.filter(p => p.paid).reduce((a, p) => a + feeOf(p), 0) };
}
function renderReports() {
  if (S.tab !== 'reports') return;
  const P = S.projects, cur = new Date().getFullYear();
  let minY = cur; P.forEach(p => { if (p.doneAt) minY = Math.min(minY, new Date(p.doneAt).getFullYear()); });
  if (S.rY < minY) S.rY = minY;
  let ys = ''; for (let y = cur; y >= minY; y--) ys += `<option value="${y}"${y === S.rY ? ' selected' : ''}>${y}</option>`;
  const ms = MONTHS.map((n, i) => `<option value="${i}"${i === S.rM ? ' selected' : ''}>${n}</option>`).join('');
  const mn = MONTHS[S.rM] + ' ' + S.rY;
  const om = repCalc(P, S.rY, S.rM), oy = repCalc(P, S.rY, -1);
  const blk = r => `<div class="figs"><div class="fig"><span>إجمالي الدخل</span><b>${lyd(r.value)}</b></div><div class="fig"><span>دخل الموظفين</span><b>${lyd(r.emp)}</b></div><div class="fig rem"><span>صافي المكتب</span><b>${lyd(r.net)}</b></div></div><p class="muted fsub">${r.n} مشروع مُسلَّم</p>`;
  const sec = (id, col, ch, title, body) => { const open = !!S.rOpen[id]; return `<div class="client-row" style="--gc:${col}"><button class="gh cl-gh" data-act="toggle-rep" data-id="${esc(id)}" aria-expanded="${open}">${ch ? `<span class="av" aria-hidden="true">${esc(ch)}</span>` : ''}<span class="gh-main"><b>${esc(title)}</b></span><span class="gh-arrow">${open ? '▾' : '◂'}</span></button>${open ? body + `<button class="btn small primary rep-pdf" data-act="rep-pdf" data-id="${esc(id)}">تحميل PDF</button>` : ''}</div>`; };
  let h = `<div class="panel rep-pick"><label>الشهر<select id="repM">${ms}</select></label><label>السنة<select id="repY">${ys}</select></label></div>`;
  h += `<h2 class="rep-h">تقرير المكتب</h2>`;
  h += sec('o-m', '#434343', '', mn, blk(om));
  let rows = '';
  for (let i = 0; i < 12; i++) { const r = repCalc(P, S.rY, i); if (r.n) rows += `<tr><td>${MONTHS[i]}</td><td>${lyd(r.value)}</td><td>${lyd(r.emp)}</td><td><b>${lyd(r.net)}</b></td></tr>`; }
  h += sec('o-y', '#434343', '', 'سنة ' + S.rY, blk(oy) + (rows ? `<table class="rep-t"><thead><tr><th>الشهر</th><th>الإجمالي</th><th>الموظفون</th><th>الصافي</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted fsub">لا توجد مشاريع مُسلَّمة في هذه السنة.</p>'));
  const emps = S.staff.map(s => ({ id: s.id, name: s.name, col: colorOf(s.id) }));
  if (P.some(p => isSelf(p.assignee))) emps.push({ id: S.uid, name: 'أنا (المدير)', col: colorOf(S.uid) });
  h += `<h2 class="rep-h">تقارير الموظفين</h2>`;
  emps.forEach(e => {
    const mine = P.filter(p => p.assignee === e.id), a = repCalc(mine, S.rY, S.rM), b = repCalc(mine, S.rY, -1), self = isSelf(e.id);
    const f = (t, r) => `<div class="fig"><span>${t}</span><b>${lyd(self ? r.value : r.emp)}</b><small class="muted">${r.n} مشروع</small></div>`;
    h += sec('e-' + e.id, e.col, (e.name || '?').trim().charAt(0), e.name, `<p class="muted fsub">${self ? 'قيمة مشاريعه (كلها للمكتب)' : 'دخله من الأتعاب'}</p><div class="figs two">${f(mn, a)}${f('سنة ' + S.rY, b)}</div>`);
  });
  if (!emps.length) h += '<div class="empty"><strong>لا يوجد موظفون بعد</strong></div>';
  h += `<p class="muted fsub" style="padding:0 4px">الدخل يُحسب في شهر تسليم المشروع.</p>`;
  $('reports').innerHTML = h;
}

function renderAccounts() {
  if (S.tab !== 'accounts') return;
  const P = S.projects, all = calcFees(P);
  const withV = P.filter(valOf), vTot = withV.reduce((a, x) => a + valOf(x), 0), fTot = withV.reduce((a, x) => a + feeOf(x), 0);
  const doneV = withV.filter(x => x.status === 'done'), vDone = doneV.reduce((a, x) => a + valOf(x), 0), fDone = doneV.reduce((a, x) => a + feeOf(x), 0);
  let h = withV.length ? `<div class="panel acc-total"><h2>إيراد المكتب</h2><div class="figs"><div class="fig"><span>قيمة المشاريع</span><b>${lyd(vTot)}</b></div>` +
    `<div class="fig"><span>أتعاب الموظفين</span><b>${lyd(fTot)}</b></div><div class="fig rem"><span>إيراد المكتب</span><b>${lyd(vTot - fTot)}</b></div></div>` +
    `<p class="muted fsub">من المشاريع المكتملة: إيراد المكتب <b>${lyd(vDone - fDone)}</b> من قيمة ${lyd(vDone)} · ${withV.length} مشروع له قيمة</p></div>` : '';
  h += `<div class="panel acc-total"><h2>أتعاب الموظفين</h2>${figs(all)}<p class="muted fsub">${all.n} مشروع له أتعاب</p></div>`;
  S.staff.forEach(s => {
    const mine = P.filter(p => p.assignee === s.id), f = calcFees(mine);
    h += `<div class="panel acc"><div class="acc-h"><span class="av" style="background:${colorOf(s.id)};color:#fff">${esc((s.name || '?').trim().charAt(0))}</span>` +
      `<div><b>${esc(s.name)}</b><span class="muted">${mine.length} مشروع · ${f.n} له أتعاب</span></div></div>${figs(f)}</div>`;
  });
  const ids = S.staff.map(s => s.id), orphan = P.filter(p => !ids.includes(p.assignee || '')), fo = calcFees(orphan);
  if (fo.total) h += `<div class="panel acc"><div class="acc-h"><span class="av" style="background:#64748b;color:#fff">؟</span><div><b>بدون موظف / موظف محذوف</b><span class="muted">${orphan.length} مشروع</span></div></div>${figs(fo)}</div>`;
  if (!S.staff.length && !P.length) h = '<div class="empty"><strong>ما فيه بيانات بعد</strong>أضف موظفين ومشاريع بأتعاب وتظهر هنا الحسابات.</div>';
  $('accounts').innerHTML = h;
}
const fdate = ms => { const d = new Date(ms); return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); };
function clientTotals(list) {
  const w = list.filter(valOf), value = w.reduce((a, p) => a + valOf(p), 0), emp = w.reduce((a, p) => a + feeOf(p), 0);
  const dn = w.filter(p => p.status === 'done'), dv = dn.reduce((a, p) => a + valOf(p), 0), de = dn.reduce((a, p) => a + feeOf(p), 0);
  const delivered = list.filter(p => p.status === 'done'), late = delivered.filter(p => { const d = dueInfo(p); return d && d.lvl === 'late'; }).length;
  return { value, emp, office: value - emp, dv, dOffice: dv - de, n: list.length, delivered: delivered.length, late, noValue: list.length - w.length };
}
function clientProj(p) {
  const di = dueInfo(p), done = p.status === 'done';
  const st = STATUS[p.status] || p.status;
  const staff = S.staff.find(x => x.id === p.assignee);
  const recv = p.createdAt ? fdate(p.createdAt) : '—';
  let deliv;
  if (done) deliv = p.doneAt ? fdate(p.doneAt) : 'مكتمل';
  else deliv = 'لم يُسلَّم بعد' + (di ? ' (الموعد ' + di.label + ')' : '');
  let late = '';
  if (di && (done || di.lvl === 'late')) {
    const n = Math.abs(di.diff);
    const txt = done ? (di.lvl === 'late' ? 'سُلّم متأخراً ' + dayWord(Number(di.num)) : di.txt) : (di.diff === 0 ? 'آخر موعد للتسليم اليوم' : 'متأخر حالياً ' + dayWord(n));
    late = `<span class="lt lt-${di.lvl === 'late' ? 'late' : 'ok'}">${esc(txt)}</span>`;
  }
  const v = valOf(p);
  const money = v
    ? (isSelf(p.assignee)
      ? `<div class="cp-m"><span>التكلفة <b>${lyd(v)}</b></span><span>تنفيذ المدير</span><span>المكتب <b>${lyd(v)}</b></span></div>`
      : `<div class="cp-m"><span>التكلفة <b>${lyd(v)}</b></span><span>${esc(staff ? staff.name : 'الموظف')} ${fmt(pctOf(p))}% <b>${lyd(feeOf(p))}</b></span><span>المكتب <b>${lyd(v - feeOf(p))}</b></span></div>`)
    : '<div class="cp-m"><span class="muted">لم تُسجَّل قيمة لهذا المشروع</span></div>';
  return `<div class="cp"><div class="cp-h"><b>${esc(p.name || '')}</b><span class="badge">${esc(st)}</span></div>` +
    `<div class="cp-d"><span>استلام: <b>${recv}</b></span><span>تسليم: <b>${esc(deliv)}</b></span>${late}</div>${money}</div>`;
}
const payOf = key => S.pay.filter(x => x.key === key);
const receivedOf = key => payOf(key).reduce((a, x) => a + (Number(x.amount) || 0), 0);
const clientColor = () => '#434343';
function clientGroup(key, name, list, extra) {
  const t = clientTotals(list), open = !!S.clOpen[key], inc = !!S.clInc[key];
  const sorted = list.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  let h = `<div class="client-row" style="--gc:${clientColor(key)}"><button class="gh cl-gh" data-act="toggle-client" data-id="${esc(key)}" aria-expanded="${open}"><span class="av" aria-hidden="true">${esc(String(name).trim().charAt(0))}</span><span class="gh-main"><b>${esc(name)}</b><small>${t.n} مشروع${t.delivered ? ' · سُلّم ' + t.delivered : ''}${t.late ? ' · <i class="lt">' + t.late + ' متأخر</i>' : ''}</small></span><span class="gh-arrow">${open ? '▾' : '◂'}</span></button>` +
    `<div class="figs two"><div class="fig paid"><span>المسدَّد من الزبون</span><b>${lyd(receivedOf(key))}</b></div><div class="fig due"><span>المتبقي على الزبون</span><b>${lyd(Math.max(0, t.value - receivedOf(key)))}</b></div></div>` +
    (receivedOf(key) > t.value && t.value ? `<p class="muted fsub">المبلغ المسدَّد أكثر من قيمة المشاريع بـ ${lyd(receivedOf(key) - t.value)}.</p>` : '') +
    `<div class="cl-acts"><button class="btn small primary" data-act="cpay-open" data-id="${esc(key)}">+ تسجيل دفعة</button><button class="btn small" data-act="inv-open" data-id="${esc(key)}">فاتورة PDF</button>${waOf(key) ? `<button class="btn small wa" data-act="wa-open" data-id="${esc(key)}">واتساب</button>` : ''}</div>` +
    `<button class="gh inc-gh" data-act="toggle-income" data-id="${esc(key)}" aria-expanded="${inc}"><span class="gh-main"><b>الدخل والتفاصيل</b></span><span class="gh-arrow">${inc ? '▾' : '◂'}</span></button>`;
  if (inc) h += `<div class="figs"><div class="fig"><span>إجمالي الدخل من الزبون</span><b>${lyd(t.value)}</b></div><div class="fig rem"><span>دخل المكتب</span><b>${lyd(t.office)}</b></div><div class="fig"><span>دخل الموظفين</span><b>${lyd(t.emp)}</b></div></div>` +
    (t.dv ? `<p class="muted fsub">من المشاريع المكتملة: قيمة ${lyd(t.dv)} · دخل المكتب ${lyd(t.dOffice)}</p>` : '') +
    (t.noValue ? `<p class="muted fsub">${t.noValue} مشروع بدون قيمة مسجلة (لا يدخل في الحساب).</p>` : '');
  if (extra) {
    const nOpen = !!S.clNote[key];
    h += `<button class="gh inc-gh" data-act="toggle-cnote" data-id="${esc(key)}" aria-expanded="${nOpen}"><span class="gh-main"><b>ملاحظات الزبون الثابتة</b></span><span class="gh-arrow">${nOpen ? '▾' : '◂'}</span></button>`;
    if (nOpen) h += extra;
  }
  if (open) {
    const pays = payOf(key).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
    if (pays.length) h += '<div class="cpays"><b class="muted">الدفعات المستلمة</b>' + pays.map(x => {
      const d = parseD(x.date), ds = d ? d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() : '';
      const del = S.confirmCPay === x.id
        ? `<button class="btn small danger solid" data-act="cpay-del-yes" data-id="${esc(x.id)}">تأكيد الحذف</button><button class="btn small" data-act="cpay-del-no">إلغاء</button>`
        : `<button class="btn small danger" data-act="cpay-del" data-id="${esc(x.id)}">حذف</button>`;
      return `<div class="cpay"><span>${ds}</span><b>${lyd(Number(x.amount) || 0)}</b><span class="grow muted">${esc(x.note || '')}</span>${del}</div>`;
    }).join('') + '</div>';
  }
  if (open) h += `<div class="cp-list">${sorted.map(clientProj).join('') || '<p class="muted">ما فيه مشاريع لهذا الزبون بعد.</p>'}</div>`;
  return h + '</div>';
}
function renderClients() {
  renderMonthBills();
  const cl = S.clients, el = $('clientList');
  const ids = new Set(cl.map(c => c.id));
  const loose = {};
  S.projects.filter(p => !(p.clientId && ids.has(p.clientId))).forEach(p => { const k = (p.client || '').trim() || '—'; (loose[k] = loose[k] || []).push(p); });
  const looseKeys = Object.keys(loose).sort((a, b) => a.localeCompare(b, 'ar'));
  if (!cl.length && !looseKeys.length) { el.innerHTML = '<div class="empty"><strong>ما سجلت أي زبون بعد</strong>سجّل الزبائن الثابتين مع ملاحظاتهم، وتظهر تلقائياً للموظف في كل مشروع لهذا الزبون.</div>'; fillClients(); return; }
  const keys = cl.map(c => 'c:' + c.id).concat(looseKeys.map(k => 'u:' + k));
  if (!keys.includes(S.clSel)) S.clSel = '';
  const opts = (cl.length ? '<optgroup label="الزبائن المسجلون">' + cl.map(c => `<option value="c:${esc(c.id)}">${esc(c.name)}</option>`).join('') + '</optgroup>' : '') +
    (looseKeys.length ? '<optgroup label="غير مسجلين">' + looseKeys.map(k => `<option value="u:${esc(k)}">${k === '—' ? 'بدون اسم زبون' : esc(k)}</option>`).join('') + '</optgroup>' : '');
  const pick = $('clientPick'), ph = '<option value="">— اختر زبوناً —</option>' + opts;
  if (pick.dataset.h !== ph) { pick.innerHTML = ph; pick.dataset.h = ph; }
  pick.value = S.clSel;
  $('clientForm').hidden = !(S.clForm || S.editingClient);
  let h = '';
  if (!S.clSel) h = '<div class="empty"><strong>اختر زبوناً من القائمة</strong>تظهر هنا مدفوعاته والمتبقي والفاتورة ومشاريعه وملاحظاته.</div>';
  else if (S.clSel.startsWith('c:')) {
    const c = cl.find(x => 'c:' + x.id === S.clSel), mine = S.projects.filter(p => p.clientId === c.id);
    const del = S.confirmClient === c.id
      ? `<button class="btn small danger solid" data-act="client-yes" data-id="${esc(c.id)}">تأكيد الحذف</button><button class="btn small" data-act="client-no">إلغاء</button>`
      : `<button class="btn small danger" data-act="client-del" data-id="${esc(c.id)}">حذف</button>`;
    const extra = (c.notes ? `<p class="cnotes">${esc(c.notes)}</p>` : '<p class="muted">بدون ملاحظات.</p>') +
      `<div class="acts"><button class="btn small" data-act="client-edit" data-id="${esc(c.id)}">تعديل</button>${del}</div>`;
    h = clientGroup(S.clSel, c.name, mine, extra);
  } else {
    const k = S.clSel.slice(2);
    h = '<p class="muted" style="margin:0 0 6px">زبون غير مسجل (كتبت اسمه يدوياً في المشاريع). سجّله من زر «+ زبون جديد» ليحصل على ملاحظات ثابتة ورقم واتساب.</p>' + clientGroup(S.clSel, k === '—' ? 'بدون اسم زبون' : k, loose[k] || [], '');
  }
  el.innerHTML = h;
  fillClients();
}
function fillClients() {
  const sel = $('fClientSel'), cur = sel.value;
  sel.innerHTML = '<option value="">زبون غير مسجل (اكتب الاسم)</option>' + S.clients.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  sel.value = cur; if (sel.value !== cur) sel.value = '';
  $('fClient').hidden = sel.value !== '';
  const c = S.clients.find(x => x.id === sel.value);
  $('fClientHint').hidden = !(c && c.notes);
  $('fClientHint').textContent = c && c.notes ? 'ملاحظات الزبون الثابتة بتظهر للموظف تلقائياً: ' + c.notes : '';
}
function fillAssignee() {
  const sel = $('fAssignee'), cur = sel.value;
  sel.innerHTML = '<option value="">— بدون موظف —</option>' + S.staff.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('') + `<option value="${esc(S.uid)}">أنا (المدير): أنفّذه بنفسي</option>`;
  sel.value = cur; if (sel.value !== cur) sel.value = '';
}
function openForm(p) {
  S.editing = p ? p.id : 'new';
  $('formTitle').textContent = p ? 'تعديل المشروع' : 'مشروع جديد';
  $('fName').value = p ? p.name || '' : '';
  fillClients();
  $('fClientSel').value = p && p.clientId && S.clients.some(c => c.id === p.clientId) ? p.clientId : '';
  $('fClient').value = p ? p.client || '' : '';
  fillClients();
  $('fType').value = p && p.type ? p.type : TYPES[0];
  fillAssignee();
  $('fAssignee').value = p ? p.assignee || '' : (S.fStaff !== 'all' ? S.fStaff : '');
  $('fDue').value = p ? p.due || '' : '';
  $('fPrio').value = p && p.priority === 'urgent' ? 'urgent' : 'normal';
  $('fLink').value = p ? p.link || '' : '';
  const fn = p ? S.fin[p.id] : null;
  $('fValue').value = fn && fn.value ? fn.value : '';
  $('fPct').value = fn && fn.pct ? fn.pct : (!p && S.lastPct ? S.lastPct : '');
  $('fLegacy').hidden = !(p && feeOf(p) && !valOf(p));
  $('fLegacy').textContent = p && feeOf(p) && !valOf(p) ? 'هذا المشروع له أتعاب قديمة ' + lyd(feeOf(p)) + '. اترك القيمة فارغة لتبقى كما هي، أو اكتب القيمة والنسبة لتحسبها من جديد.' : '';
  finPrev();
  $('fNotes').value = p ? p.notes || '' : '';
  $('projForm').hidden = false;
  $('projForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('fName').focus({ preventScroll: true });
}
function closeForm() { S.editing = null; $('projForm').hidden = true; }

// ---------- payments & invoice ----------
const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const dateAr = str => { const d = parseD(str); return d ? d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() : ''; };
function clientNameByKey(key) {
  if (key.startsWith('c:')) { const c = S.clients.find(x => 'c:' + x.id === key); return c ? c.name : ''; }
  const n = key.slice(2); return n === '—' ? 'بدون اسم زبون' : n;
}
function clientProjectsByKey(key) {
  if (key.startsWith('c:')) return S.projects.filter(p => 'c:' + p.clientId === key);
  const ids = new Set(S.clients.map(c => c.id)), nm = key.slice(2);
  return S.projects.filter(p => !(p.clientId && ids.has(p.clientId)) && ((p.client || '').trim() || '—') === nm);
}
$('payForm').addEventListener('submit', async e => {
  e.preventDefault();
  const amount = parseFloat($('pAmt').value), date = $('pDate').value, note = $('pNote').value.trim();
  if (!S.payFor || !(amount > 0) || !date) { toast('اكتب مبلغاً صحيحاً وتاريخاً', true); return; }
  const btn = $('btnPay'); btn.disabled = true;
  const ok = await run(() => addDoc(collection(db, 'clientPayments'), { key: S.payFor, amount, date, note, createdAt: Date.now() }), 'تم تسجيل الدفعة');
  btn.disabled = false;
  if (ok) { S.payFor = null; $('payForm').hidden = true; }
});
const nb = t => esc(t).replace(/ /g, '\u00a0');
const lydn = n => lyd(n).replace(/ /g, '\u00a0');
function invoiceHtml(o) {
  const rows = o.rows.map((r, i) => `<tr><td class="n">${i + 1}</td><td>${nb(r.name)}</td><td class="a">${lydn(r.v)}</td></tr>`).join('');
  const paid = o.showPaid ? `<div class="r"><span>المبلغ\u00a0المستلم</span><b>${lydn(o.paid)}</b></div><div class="r due"><span>المتبقي</span><b>${lydn(Math.max(0, o.total - o.paid))}</b></div>` : '';
  return `<div class="inv"><div class="inv-top"><div class="inv-title"><h1>فاتورة</h1>` +
    (o.no ? `<div class="mt"><span>رقم\u00a0الفاتورة</span><b dir="ltr">${esc(o.no)}</b></div>` : '') + `<div class="mt"><span>التاريخ</span><b dir="ltr">${esc(o.date)}</b></div></div><img class="inv-logo" src="logo.png?v=2" alt="Acacia"></div>` +
    `<div class="inv-to"><span>السيد\u00a0/\u00a0السادة</span><b>${nb(o.name)}</b></div>` +
    `<table class="inv-t"><thead><tr><th>#</th><th>المشروع</th><th>التكلفة</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<div class="inv-sum"><div class="r tot"><span>إجمالي\u00a0التكلفة</span><b>${lydn(o.total)}</b></div>${paid}</div>` +
    `<p class="inv-foot">شكراً\u00a0لتعاملكم\u00a0معنا</p><p class="inv-foot"><b>أكاسيا\u00a0للعمارة</b></p></div>`;
}
function openInvoice(key) {
  const list = clientProjectsByKey(key).filter(valOf).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  S.inv = { key, list, ids: new Set(list.map(p => p.id)) };
  $('invClient').textContent = clientNameByKey(key);
  $('invNo').value = ''; $('invDate').value = todayStr(); $('invPaid').checked = receivedOf(key) > 0;
  $('invPick').innerHTML = list.length
    ? list.map(p => `<label><input type="checkbox" data-inv="${esc(p.id)}" checked><span>${esc(p.name || '')} — ${lyd(valOf(p))}</span></label>`).join('')
    : '<p class="muted">لا توجد مشاريع لها قيمة مسجلة لهذا الزبون. أدخل قيمة المشروع من تعديل المشروع.</p>';
  $('invModal').hidden = false; document.body.style.overflow = 'hidden'; paintInvoice();
}
function closeInvoice() { S.inv = null; $('invModal').hidden = true; document.body.style.overflow = ''; }
function paintInvoice() {
  if (!S.inv) return;
  const rows = S.inv.list.filter(p => S.inv.ids.has(p.id)).map(p => ({ name: p.name || '', v: valOf(p) }));
  const total = rows.reduce((a, r) => a + r.v, 0), paid = receivedOf(S.inv.key);
  $('invPreview').innerHTML = invoiceHtml({ name: clientNameByKey(S.inv.key), no: $('invNo').value.trim(), date: ($('invDate').value || todayStr()).replace(/-/g, '/'), rows, total, paid, showPaid: $('invPaid').checked && paid > 0 });
  $('btnInvPdf').disabled = $('btnInvShare').disabled = !rows.length;
}
['invNo', 'invDate', 'invPaid'].forEach(id => $(id).addEventListener('input', paintInvoice));
$('invPick').addEventListener('change', e => { const id = e.target.dataset && e.target.dataset.inv; if (!id || !S.inv) return; e.target.checked ? S.inv.ids.add(id) : S.inv.ids.delete(id); paintInvoice(); });
$('staffChips').addEventListener('change', e => { if (e.target && e.target.id === 'fStaffSel') { S.fStaff = e.target.value; render(); } });
$('clientPick').addEventListener('change', e => { S.clSel = e.target.value; render(); });
$('finance').addEventListener('change', e => { const id = e.target.dataset && e.target.dataset.fsel; if (!id) return; e.target.checked ? S.fSel.add(id) : S.fSel.delete(id); S.fConfirm = null; render(); });
$('reports').addEventListener('change', e => { if (e.target.id === 'repM') S.rM = +e.target.value; else if (e.target.id === 'repY') S.rY = +e.target.value; else return; render(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.inv) closeInvoice(); });
function loadH2P() {
  return new Promise((res, rej) => {
    if (window.html2pdf) return res();
    const sc = document.createElement('script'); sc.src = 'vendor/html2pdf.bundle.min.js'; sc.onload = res; sc.onerror = () => rej(new Error('تعذر تحميل مولّد PDF'));
    document.head.appendChild(sc);
  });
}
async function invoiceBlob() {
  await loadH2P(); try { await document.fonts.ready; } catch (e) { }
  const el = $('invPreview').firstElementChild;
  return window.html2pdf().set({
    margin: [8, 8, 8, 8], image: { type: 'jpeg', quality: 0.98 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollX: 0, scrollY: 0, windowHeight: 6000 },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }, pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.inv-sum'] }
  }).from(el).outputPdf('blob');
}
async function invoiceDeliver(share) {
  if (!S.inv) return;
  const b1 = $('btnInvPdf'), b2 = $('btnInvShare'), t1 = b1.textContent, t2 = b2.textContent;
  b1.disabled = b2.disabled = true; (share ? b2 : b1).textContent = 'جارٍ التجهيز…';
  try {
    const blob = await invoiceBlob();
    const fname = ('فاتورة-' + clientNameByKey(S.inv.key) + '-' + ($('invDate').value || todayStr()) + '.pdf').replace(/[\\/:*?"<>|]+/g, ' ');
    const file = new File([blob], fname, { type: 'application/pdf' });
    if (share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: fname }); } catch (e) { if (e && e.name !== 'AbortError') throw e; }
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      if (share) toast('المشاركة غير مدعومة على هذا الجهاز، تم تنزيل الملف');
    }
  } catch (e) { console.error(e); toast('تعذر إنشاء الملف: ' + (e.message || e), true); }
  b1.textContent = t1; b2.textContent = t2; b1.disabled = b2.disabled = !(S.inv && S.inv.ids.size);
}

// ---------- فواتير نهاية الشهر + واتساب ----------
function waNum(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('218')) { d = d.slice(3); if (d.startsWith('0')) d = d.slice(1); } else if (d.startsWith('0')) d = d.slice(1);
  return /^\d{8,10}$/.test(d) ? '218' + d : '';
}
function phoneOf(key) { if (!key.startsWith('c:')) return ''; const c = S.clients.find(x => 'c:' + x.id === key); return c ? (c.phone || '') : ''; }
const waOf = key => waNum(phoneOf(key));
function billInfo(key) {
  const list = clientProjectsByKey(key).filter(valOf).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const total = list.reduce((a, p) => a + valOf(p), 0), paid = receivedOf(key);
  return { list, total, paid, rem: Math.max(0, total - paid) };
}
function billDoc(key) {
  const b = billInfo(key), name = clientNameByKey(key), date = todayStr();
  const html = invoiceHtml({ name, no: '', date: date.replace(/-/g, '/'), rows: b.list.map(p => ({ name: p.name || '', v: valOf(p) })), total: b.total, paid: b.paid, showPaid: b.paid > 0 });
  return { html, file: ('فاتورة-' + name + '-' + date) };
}
const waMonthKey = () => 'wa-sent-' + todayStr().slice(0, 7);
function waSent() { try { return JSON.parse(localStorage.getItem(waMonthKey()) || '{}'); } catch (e) { return {}; } }
function waMark(key) { try { const o = waSent(); o[key] = 1; localStorage.setItem(waMonthKey(), JSON.stringify(o)); } catch (e) { } }
function waText(key) {
  const b = billInfo(key), name = clientNameByKey(key);
  return `السلام عليكم ${name}،\nفاتورة أكاسيا للعمارة بتاريخ ${todayStr().replace(/-/g, '/')}:\nإجمالي المشاريع: ${lyd(b.total)}\nالمبلغ المستلم: ${lyd(b.paid)}\nالمتبقي: ${lyd(b.rem)}\nشكراً لتعاملكم معنا.`;
}
function waOpen(key) {
  const n = waOf(key); if (!n) { toast('أضف رقم واتساب صحيح للزبون من تعديل الزبون', true); return; }
  window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(waText(key)), '_blank', 'noopener');
  waMark(key); renderMonthBills();
}
function renderMonthBills() {
  const box = $('monthBills'); if (!box) return;
  const ids = new Set(S.clients.map(c => c.id)), keys = S.clients.map(c => 'c:' + c.id);
  const loose = new Set(); S.projects.filter(p => !(p.clientId && ids.has(p.clientId))).forEach(p => loose.add('u:' + ((p.client || '').trim() || '—')));
  keys.push(...loose);
  const rows = keys.map(k => ({ k, b: billInfo(k) })).filter(x => x.b.rem > 0);
  if (!rows.length) { box.innerHTML = ''; return; }
  const sent = waSent(), open = !!S.rOpen.mb, tot = rows.reduce((a, x) => a + x.b.rem, 0);
  let h = `<div class="client-row" style="--gc:#0F766E"><button class="gh cl-gh" data-act="toggle-rep" data-id="mb" aria-expanded="${open}"><span class="gh-main"><b>فواتير نهاية الشهر</b><small>${rows.length} زبون · المتبقي ${lyd(tot)}</small></span><span class="gh-arrow">${open ? '▾' : '◂'}</span></button>`;
  if (open) {
    h += '<p class="muted fsub" style="padding:0 14px">لكل زبون: أنشئ الفاتورة PDF وشاركها، وافتح الواتساب برقمه برسالة جاهزة.</p>';
    h += rows.map(({ k, b }) => {
      const has = !!waOf(k);
      return `<div class="mb-row"><div class="mb-i"><b>${esc(clientNameByKey(k))}${sent[k] ? ' <span class="mb-ok">✓ أُرسل</span>' : ''}</b><small>المتبقي ${lyd(b.rem)}${has ? '' : ' · لا يوجد رقم'}</small></div><div class="mb-a"><button class="btn small" data-act="bill-pdf" data-id="${esc(k)}">الفاتورة PDF</button>${has ? `<button class="btn small wa" data-act="wa-open" data-id="${esc(k)}">واتساب</button>` : (k.startsWith('c:') ? `<button class="btn small" data-act="client-edit" data-id="${esc(k.slice(2))}">أضف رقم</button>` : '<span class="muted">سجّل الزبون</span>')}</div></div>`;
    }).join('');
  }
  box.innerHTML = h + '</div>';
}

// ---------- reports PDF ----------
function repDoc(id) {
  const P = S.projects, y = S.rY, m = S.rM, mn = MONTHS[m] + ' ' + y;
  const dl = (list, mm) => list.filter(p => { if (p.status !== 'done' || !p.doneAt) return false; const t = new Date(p.doneAt); return t.getFullYear() === y && (mm < 0 || t.getMonth() === mm); }).sort((a, b) => a.doneAt - b.doneAt);
  const sum = rows => `<div class="inv-sum">${rows.map((r, i) => `<div class="r${i === rows.length - 1 ? ' tot' : ''}"><span>${nb(r[0])}</span><b>${lydn(r[1])}</b></div>`).join('')}</div>`;
  const tbl = (head, rows) => `<table class="inv-t"><thead><tr>${head.map(h => `<th>${nb(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i ? ' class="a"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const none = '<p class="muted">' + nb('لا توجد مشاريع مُسلَّمة.') + '</p>';
  const months = (list, fn, head) => { const rows = []; for (let i = 0; i < 12; i++) { const r = dl(list, i); if (r.length) rows.push([nb(MONTHS[i])].concat(fn(r))); } return rows.length ? tbl(head, rows) : none; };
  const dt = p => { const d = new Date(p.doneAt); return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate(); };
  let title, sub, file, body = '';
  if (id === 'o-m' || id === 'o-y') {
    const mo = id === 'o-m', list = dl(P, mo ? m : -1), r = repCalc(P, y, mo ? m : -1);
    title = 'تقرير المكتب'; sub = mo ? mn : 'سنة ' + y; file = 'تقرير-المكتب-' + (mo ? MONTHS[m] + '-' : 'سنة-') + y;
    body += sum([['إجمالي الدخل', r.value], ['دخل الموظفين', r.emp], ['صافي المكتب', r.net]]) + `<p class="muted">${r.n}\u00a0مشروع\u00a0مُسلَّم</p>`;
    if (mo) body += list.length ? tbl(['المشروع', 'الزبون', 'الموظف', 'الإجمالي', 'الموظف', 'الصافي'], list.map(p => [nb(p.name || ''), nb(p.client || ''), nb(isSelf(p.assignee) ? 'المدير' : staffName(p.assignee)), lydn(valOf(p)), lydn(feeOf(p)), lydn(valOf(p) - feeOf(p))])) : none;
    else body += months(P, r2 => [lydn(r2.reduce((a, p) => a + valOf(p), 0)), lydn(r2.reduce((a, p) => a + feeOf(p), 0)), lydn(r2.reduce((a, p) => a + valOf(p) - feeOf(p), 0))], ['الشهر', 'الإجمالي', 'الموظفون', 'الصافي']);
  } else {
    const eid = id.slice(2), self = isSelf(eid), mine = P.filter(p => p.assignee === eid), inc = p => self ? valOf(p) : feeOf(p);
    const a = repCalc(mine, y, m), b = repCalc(mine, y, -1), lm = dl(mine, m);
    title = 'تقرير ' + (self ? 'المدير' : staffName(eid)); sub = mn + ' · سنة ' + y; file = 'تقرير-' + (self ? 'المدير' : staffName(eid)) + '-' + MONTHS[m] + '-' + y;
    const label = self ? 'قيمة المشاريع' : 'دخل الموظف';
    body += `<h3 class="rp-h">${nb(mn)}</h3>` + sum([[label, self ? a.value : a.emp]]) + `<p class="muted">${a.n}\u00a0مشروع\u00a0مُسلَّم</p>`;
    body += lm.length ? tbl(['المشروع', 'الزبون', 'التسليم', label], lm.map(p => [nb(p.name || ''), nb(p.client || ''), dt(p), lydn(inc(p))])) : none;
    body += `<h3 class="rp-h">${nb('سنة ' + y)}</h3>` + sum([[label, self ? b.value : b.emp]]) + `<p class="muted">${b.n}\u00a0مشروع\u00a0مُسلَّم</p>`;
    body += months(mine, r2 => [String(r2.length), lydn(r2.reduce((x, p) => x + inc(p), 0))], ['الشهر', 'المشاريع', label]);
  }
  const html = `<div class="inv" style="width:720px"><div class="inv-top"><div class="inv-title"><h1>${nb(title)}</h1><div class="mt"><span>الفترة</span><b>${nb(sub)}</b></div><div class="mt"><span>التاريخ</span><b dir="ltr">${esc(todayStr().replace(/-/g, '/'))}</b></div></div><img class="inv-logo" src="logo.png?v=2" alt="Acacia"></div>${body}<p class="inv-foot">${nb('أكاسيا للعمارة')}</p></div>`;
  return { html, file };
}
async function repPdf(id, btn) { return htmlPdf(() => repDoc(id), btn); }
async function htmlPdf(mk, btn) {
  const t0 = btn.textContent; btn.disabled = true; btn.textContent = 'جارٍ التجهيز…';
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-10000px;top:0;width:720px;background:#fff';
  try {
    const d = mk(); host.innerHTML = d.html; document.body.appendChild(host);
    await loadH2P(); try { await document.fonts.ready; } catch (e) { }
    const img = host.querySelector('img'); if (img && !img.complete) await new Promise(r => { img.onload = img.onerror = r; });
    const blob = await window.html2pdf().set({
      margin: [8, 8, 8, 8], image: { type: 'jpeg', quality: 0.98 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollX: 0, scrollY: 0, windowHeight: 6000 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }, pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.inv-sum'] }
    }).from(host.firstElementChild).outputPdf('blob');
    const fname = d.file.replace(/[\\/:*?"<>|]+/g, ' ') + '.pdf', file = new File([blob], fname, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
      try { await navigator.share({ files: [file], title: fname }); } catch (e) { if (e && e.name !== 'AbortError') throw e; }
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    }
  } catch (e) { console.error(e); toast('تعذر إنشاء الملف: ' + (e.message || e), true); }
  host.remove(); btn.textContent = t0; btn.disabled = false;
}

// ---------- finance: paying employee fees ----------
const dstr = ms => { const d = new Date(ms); return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate(); };
const batchKey = p => String(p.payBatch || ('d' + dstr(p.paidAt || 0)));
function payBatches(eid) {
  const m = new Map();
  S.projects.filter(p => p.assignee === eid && p.paid && feeOf(p)).forEach(p => { const k = batchKey(p); if (!m.has(k)) m.set(k, []); m.get(k).push(p); });
  return [...m.entries()].map(([k, l]) => ({ k, list: l, at: Math.max(...l.map(p => p.paidAt || 0)), total: l.reduce((a, p) => a + feeOf(p), 0) })).sort((a, b) => b.at - a.at);
}
function receiptDoc(eid, list, at) {
  const total = list.reduce((a, p) => a + feeOf(p), 0), name = staffName(eid);
  const rows = list.map((p, i) => `<tr><td class="n">${i + 1}</td><td>${nb(p.name || '')}</td><td>${nb(p.client || '')}</td><td class="a">${lydn(feeOf(p))}</td></tr>`).join('');
  const html = `<div class="inv" style="width:720px"><div class="inv-top"><div class="inv-title"><h1>${nb('سند تسديد أتعاب')}</h1><div class="mt"><span>التاريخ</span><b dir="ltr">${esc(dstr(at))}</b></div></div><img class="inv-logo" src="logo.png?v=2" alt="Acacia"></div>` +
    `<div class="inv-to"><span>${nb('المستلم')}</span><b>${nb(name)}</b></div>` +
    `<table class="inv-t"><thead><tr><th>#</th><th>${nb('المشروع')}</th><th>${nb('الزبون')}</th><th>${nb('الأتعاب')}</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<div class="inv-sum"><div class="r tot"><span>${nb('إجمالي المسدَّد')}</span><b>${lydn(total)}</b></div></div><p class="inv-foot">${nb('أكاسيا للعمارة')}</p></div>`;
  return { html, file: 'سند-تسديد-' + name + '-' + dstr(at).replace(/\//g, '-') };
}
function renderFinance() {
  if (S.tab !== 'finance') return;
  const open = id => !!S.rOpen[id];
  const sec = (id, col, ch, title, sub, body) => `<div class="client-row" style="--gc:${col}"><button class="gh cl-gh" data-act="toggle-rep" data-id="${esc(id)}" aria-expanded="${open(id)}"><span class="av" aria-hidden="true">${esc(ch)}</span><span class="gh-main"><b>${esc(title)}</b><small>${sub}</small></span><span class="gh-arrow">${open(id) ? '▾' : '◂'}</span></button>${open(id) ? body : ''}</div>`;
  let h = '';
  { const ok = new Set(S.projects.filter(p => !p.paid && feeOf(p)).map(p => p.id)); [...S.fSel].forEach(i => { if (!ok.has(i)) S.fSel.delete(i); }); }
  S.staff.forEach(e => {
    const due = S.projects.filter(p => p.assignee === e.id && !p.paid && feeOf(p)).sort((a, b) => (a.status === 'done' ? 0 : 1) - (b.status === 'done' ? 0 : 1) || (a.createdAt || 0) - (b.createdAt || 0));
    const sel = due.filter(p => S.fSel.has(p.id)), selT = sel.reduce((a, p) => a + feeOf(p), 0), dueT = due.reduce((a, p) => a + feeOf(p), 0);
    const bt = payBatches(e.id);
    let body = '';
    if (S.fLast && S.fLast.eid === e.id) body += `<div class="fin-ok"><span>${esc('تم تسجيل التسديد: ' + lyd(S.fLast.total))}</span><button class="btn small primary" data-act="rcpt" data-id="${esc(e.id)}" data-b="${esc(S.fLast.k)}">طباعة سند PDF</button></div>`;
    body += due.length ? `<div class="fin-sel"><button class="btn small" data-act="fsel-all" data-id="${esc(e.id)}">${sel.length === due.length ? 'إلغاء تحديد الكل' : 'تحديد الكل'}</button></div>` +
      due.map(p => `<label class="fin-row"><input type="checkbox" data-fsel="${esc(p.id)}"${S.fSel.has(p.id) ? ' checked' : ''}><span class="fr-main"><b>${esc(p.name || '')}</b><small>${esc(p.client || 'بدون زبون')}${p.status === 'done' ? '' : ' · لم يُسلَّم بعد'}</small></span><span class="fr-amt">${lyd(feeOf(p))}</span></label>`).join('') +
      `<div class="fin-bar"><span>المحدد <b>${sel.length}</b> · ${lyd(selT)}</span>` +
      (S.fConfirm === e.id ? `<button class="btn small primary" data-act="fpay-yes" data-id="${esc(e.id)}">تأكيد: سُدد ${lyd(selT)}</button><button class="btn small" data-act="fpay-no">إلغاء</button>` : `<button class="btn small primary" data-act="fpay" data-id="${esc(e.id)}"${sel.length ? '' : ' disabled'}>تم التسديد</button>`) + `</div>`
      : '<p class="muted fsub">لا توجد أتعاب مستحقة.</p>';
    if (bt.length) {
      const ho = open('h-' + e.id);
      body += `<button class="fin-hist" data-act="toggle-rep" data-id="${esc('h-' + e.id)}" aria-expanded="${ho}">${ho ? '▾' : '◂'} سجل التسديد (${bt.length})</button>`;
      if (ho) body += bt.map(b => `<div class="fin-b"><div class="fin-bh"><b>${esc(dstr(b.at))}</b><span>${lyd(b.total)}</span></div>${b.list.map(p => `<div class="fin-bl"><span>${esc(p.name || '')} <small>${esc(p.client || '')}</small></span><i>${lyd(feeOf(p))}</i></div>`).join('')}<div class="fin-ba"><button class="btn small" data-act="rcpt" data-id="${esc(e.id)}" data-b="${esc(b.k)}">PDF</button>${S.fConfirm === 'u' + b.k ? `<button class="btn small danger solid" data-act="funpay-yes" data-id="${esc(e.id)}" data-b="${esc(b.k)}">تأكيد الإلغاء</button><button class="btn small" data-act="fpay-no">لا</button>` : `<button class="btn small danger" data-act="funpay" data-b="${esc(b.k)}">إلغاء هذا التسديد</button>`}</div></div>`).join('');
    }
    h += sec('f-' + e.id, colorOf(e.id), (e.name || '?').trim().charAt(0), e.name, due.length ? `مستحق ${lyd(dueT)} · ${due.length} مشروع` : 'لا يوجد مستحق', body);
  });
  if (!S.staff.length) h = '<div class="empty"><strong>لا يوجد موظفون بعد</strong></div>';
  $('finance').innerHTML = h;
}
async function finPay(eid) {
  const ids = [...S.fSel], at = Date.now(); S.fConfirm = null;
  const list = S.projects.filter(p => ids.includes(p.id)).map(p => ({ ...p }));
  const ok = await run(() => Promise.all(ids.map(id => updateDoc(doc(db, 'projects', id), { paid: true, paidAt: at, payBatch: at, updatedAt: at }))), 'تم تسجيل التسديد');
  if (!ok) { render(); return; }
  S.fLast = { eid, k: String(at), at, list, total: list.reduce((a, p) => a + feeOf(p), 0) }; S.fSel.clear(); render();
}

// ---------- push notifications ----------
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const urlB64 = b => { const p = '='.repeat((4 - b.length % 4) % 4), r = atob((b + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
// كل جهاز له مفتاح خاص به داخل وثيقة المستخدم، فيعمل الإشعار على الجوال والكمبيوتر معاً
const epKey = ep => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < ep.length; i++) { const c = ep.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return 'd' + (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16); };
async function savePushSub(sub) {
  const ref = doc(db, 'push', S.uid), k = epKey(sub.endpoint), js = JSON.stringify(sub), now = Date.now();
  await setDoc(ref, { subs: { [k]: js }, subsAt: { [k]: now }, sub: js, updatedAt: now }, { merge: true });
  try { // احتفظ بآخر 5 أجهزة فقط
    const d = (await getDoc(ref)).data() || {}, at = d.subsAt || {}, keys = Object.keys(d.subs || {});
    if (keys.length > 5) { const old = keys.sort((a, b) => (at[a] || 0) - (at[b] || 0)).slice(0, keys.length - 5), u = {}; old.forEach(x => { u['subs.' + x] = deleteField(); u['subsAt.' + x] = deleteField(); }); await updateDoc(ref, u); }
  } catch (e) { }
}
async function paintPush() {
  const box = $('pushBox'); if (!box) return;
  if (!pushSupported()) {
    box.hidden = !isIOS; box.className = 'pushbox';
    box.innerHTML = isIOS ? '<span class="grow">لتصلك إشعارات المشاريع على الآيفون: افتح الموقع في Safari، اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»، وافتح التطبيق من الشاشة الرئيسية.</span>' : '';
    return;
  }
  if (Notification.permission === 'denied') { box.hidden = false; box.className = 'pushbox'; box.innerHTML = '<span class="grow">الإشعارات محظورة لهذا الموقع. فعّلها من إعدادات المتصفح أو الجوال.</span>'; return; }
  try {
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    if (Notification.permission === 'granted' && sub) {
      savePushSub(sub).catch(() => { });
      box.hidden = false; box.className = 'pushbox ok'; box.innerHTML = '<span class="grow">الإشعارات مفعّلة على هذا الجهاز ✓</span>'; return;
    }
  } catch (e) { console.error(e); }
  box.hidden = false; box.className = 'pushbox';
  box.innerHTML = '<span class="grow">' + (S.manager ? 'فعّل الإشعارات لتصلك رسالة عند بدء موظف العمل أو إرساله مشروعاً للمراجعة.' : 'فعّل الإشعارات لتصلك رسالة على جوالك عند إضافة مشروع جديد لك أو طلب تعديلات.') + '</span><button class="btn small primary" data-act="push-on" type="button">تفعيل الإشعارات</button>';
}
async function enablePush() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('لم يتم السماح بالإشعارات', true); paintPush(); return; }
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(VAPID_PUBLIC) });
    await savePushSub(sub); toast('تم تفعيل الإشعارات'); paintPush();
  } catch (e) { console.error(e); toast('تعذر تفعيل الإشعارات على هذا الجهاز', true); }
}
async function notifyUser(uid, title, body, tag, kind) {
  try {
    const snap = await getDoc(doc(db, 'push', uid));
    if (!snap.exists()) { if (S.manager) toast('الإشعار لم يُرسل: الموظف لم يفعّل الإشعارات على جهازه.', true); return; }
    const d = snap.data(), all = new Map();
    Object.values(d.subs || {}).concat(d.sub ? [d.sub] : []).forEach(js => { try { const o = JSON.parse(js); if (o && o.endpoint) all.set(o.endpoint, o); } catch (e) { } });
    // لا ترسل إشعاراً لنفس الجهاز اللي تعمل منه الآن
    let mineEp = ''; try { const reg = await navigator.serviceWorker.ready, mine = await reg.pushManager.getSubscription(); if (mine) mineEp = mine.endpoint; } catch (e) { }
    const targets = [...all.values()].filter(o => o.endpoint !== mineEp);
    if (!targets.length) { if (S.manager) toast(all.size ? 'الإشعار لم يُرسل: جهاز الموظف هو نفس جهازك.' : 'الإشعار لم يُرسل: الموظف لم يفعّل الإشعارات على جهازه.', true); return; }
    const token = await auth.currentUser.getIdToken();
    const res = await Promise.all(targets.map(async subObj => {
      try {
        const r = await fetch('push.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, subscription: subObj, title, body, tag, kind }) });
        const j = await r.json().catch(() => ({})); if (!j.ok) console.error(j); return j.ok ? '' : (j.gone ? 'جهاز لم يعد مسجلاً' : (j.error || j.status || r.status));
      } catch (e) { console.error(e); return e.message || 'خطأ'; }
    }));
    if (S.manager && res.every(x => x)) toast('تعذر إرسال الإشعار (' + res[0] + ')', true);
  } catch (e) { console.error(e); if (S.manager) toast('تعذر إرسال الإشعار: ' + (e.message || e), true); }
}
const notifyAssignee = (uid, name, due) => notifyUser(uid, 'مشروع جديد', name + (due ? ' · التسليم ' + due : ''), 'new-' + name, 'new');

// ---------- employee ----------
function renderEmployee() {
  const mine = S.projects;
  const act = mine.filter(isActive).length, late = mine.filter(isLate).length, rev = mine.filter(p => p.status === 'review').length;
  $('eStats').innerHTML = `<div class="stat"><b>${act}</b><span>مشاريعي النشطة</span></div>` +
    `<div class="stat"><b>${rev}</b><span>عند المراجعة</span></div>` +
    `<div class="stat${late ? ' alert' : ''}"><b>${late}</b><span>متأخرة</span></div>`;
  const unpaid = mine.filter(p => !p.paid).reduce((s, p) => s + feeOf(p), 0);
  const o = owed(mine), r = received(mine), working = unpaid - o;
  $('eMoney').hidden = !(unpaid || r);
  $('eMoney').innerHTML = `<div class="hero"><span>أتعابك التي لم تستلمها بعد</span><b>${lyd(unpaid)}</b>` +
    `<small>مستحقة الآن (مشاريع مكتملة): ${lyd(o)} · على مشاريع قيد العمل: ${lyd(working)}</small></div>` +
    (r ? `<div class="sub"><span>تم تسديده لك</span><b>${lyd(r)}</b></div>` : '');
  statusChips(mine, $('eChips'));
  const list = byStatus(mine).slice().sort(sortP);
  if (!mine.length) $('eList').innerHTML = '<div class="empty"><strong>ما فيه مشاريع مسندة لك حالياً</strong>أول ما يسند لك المهندس مشروع يظهر هنا.</div>';
  else if (!list.length) $('eList').innerHTML = '<div class="empty">ما فيه مشاريع في هذه القائمة.</div>';
  else $('eList').innerHTML = list.map(p => card(p, 'e')).join('');
}

// ---------- render ----------
function render() {
  const a = document.activeElement;
  if (a && a.tagName === 'TEXTAREA' && a.closest && a.closest('#eList, #mList')) { S.pending = true; return; }
  if ($('app').hidden) return;
  const ready = S.pLoaded && S.sLoaded;
  $('loading').hidden = ready;
  $('manager').hidden = !(ready && S.manager);
  $('employee').hidden = !(ready && !S.manager);
  $('roleBadge').textContent = S.manager ? 'المدير' : 'موظف';
  $('who').textContent = S.manager ? 'جميع المشاريع والموظفين' : (S.me ? 'أهلاً ' + S.me.name : '');
  if (!ready) return;
  if (S.manager) renderManager(); else renderEmployee();
}
document.addEventListener('focusout', () => { if (S.pending) { S.pending = false; setTimeout(render, 400); } });

// ---------- session ----------
function stopSubs() { S.subs.forEach(u => { try { u(); } catch (e) { } }); S.subs = []; }
function resetState() {
  stopSubs();
  Object.assign(S, { uid: null, manager: false, me: null, projects: [], staff: [], pLoaded: false, sLoaded: false, tab: 'projects', rM: new Date().getMonth(), clSel: '', clForm: false, menuFor: null, rOpen: {}, fSel: new Set(), fConfirm: null, fLast: null, rY: new Date().getFullYear(), fStaff: 'all', fStatus: 'active', editing: null, confirmDel: null, confirmStaff: null, confirmPay: null, revEdit: {}, clients: [], editingClient: null, confirmClient: null, collapsed: {}, colorPick: null, noteEdit: {}, drafts: {}, fin: {}, pay: [], payFor: null, confirmCPay: null, inv: null });
  closeForm();
}
function startApp() {
  show('app');
  $('loading').hidden = false; $('loading').textContent = 'جارٍ التحميل…';
  const slow = setTimeout(() => { if (!(S.pLoaded && S.sLoaded)) $('loading').textContent = 'الاتصال بطيء، ما زلنا نحاول…'; }, 10000);
  const onErr = e => { console.error(e); clearTimeout(slow); $('loading').textContent = 'تعذر تحميل البيانات. تأكد من الاتصال وأعد فتح الصفحة.'; };
  const mapDocs = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));
  if (S.manager) {
    S.subs.push(onSnapshot(collection(db, 'projects'), snap => { S.projects = mapDocs(snap); S.pLoaded = true; render(); }, onErr));
    paintPush();
    S.subs.push(onSnapshot(collection(db, 'clientPayments'), snap => {
      S.pay = snap.docs.map(d => ({ id: d.id, ...d.data() })); render();
    }, e => console.error(e)));
    S.subs.push(onSnapshot(collection(db, 'finance'), snap => {
      S.fin = {}; snap.docs.forEach(d => { S.fin[d.id] = d.data(); }); render();
    }, e => console.error(e)));
    S.subs.push(onSnapshot(collection(db, 'clients'), snap => {
      S.clients = mapDocs(snap).sort((x, y) => (x.name || '').localeCompare(y.name || '', 'ar')); render();
    }, e => console.error(e)));
    S.subs.push(onSnapshot(collection(db, 'users'), snap => {
      S.staff = mapDocs(snap).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)); S.sLoaded = true; render();
    }, onErr));
  } else {
    S.staff = [{ id: S.uid, ...S.me }]; S.sLoaded = true;
    paintPush();
    S.subs.push(onSnapshot(query(collection(db, 'projects'), where('assignee', '==', S.uid)), snap => { S.projects = mapDocs(snap); S.pLoaded = true; render(); }, onErr));
  }
  render();
}
async function bootstrap(user) {
  resetState();
  S.uid = user.uid;
  try {
    const adm = await getDoc(doc(db, 'config', 'admin'));
    if (!adm.exists()) { $('sEmail').value = user.email && !user.email.endsWith(FAKE_DOMAIN) ? user.email : ''; show('setup'); return; }
    S.adminUid = adm.data().uid;
    if (adm.data().uid === user.uid) { S.manager = true; startApp(); return; }
    const me = await getDoc(doc(db, 'users', user.uid));
    if (me.exists()) { S.manager = false; S.me = me.data(); startApp(); return; }
    show('noaccess');
  } catch (e) {
    console.error(e); show('login'); $('loginErr').textContent = errText(e);
  }
}

// ---------- events ----------
document.addEventListener('click', e => {
  if (S.menuFor && !e.target.closest('.pmenu')) { S.menuFor = null; S.confirmDel = null; render(); }
  const el = e.target.closest('[data-act]'); if (!el || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return;
  const act = el.dataset.act, id = el.dataset.id, v = el.dataset.v;
  const proj = id ? S.projects.find(p => p.id === id) : null;
  switch (act) {
    case 'logout': (async () => {
      // اربط الإشعارات بالحساب فقط: عند الخروج يُفصل هذا الجهاز عن الحساب
      try {
        if (pushSupported()) {
          const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
          if (sub) {
            const k = epKey(sub.endpoint), ref = doc(db, 'push', S.uid), snap = await getDoc(ref).catch(() => null);
            if (snap && snap.exists()) { let legacyMine = false; try { legacyMine = JSON.parse(snap.data().sub || '{}').endpoint === sub.endpoint; } catch (e) { } await updateDoc(ref, { ['subs.' + k]: deleteField(), ['subsAt.' + k]: deleteField(), ...(legacyMine ? { sub: deleteField() } : {}) }).catch(() => { }); }
            await sub.unsubscribe();
          }
        }
      } catch (e) { console.error(e); }
      await signOut(auth); resetState(); show('login');
    })(); break;
    case 'theme': toggleTheme(); break;
    case 'tab': S.tab = el.dataset.tab; render(); break;
    case 'color-pick': S.colorPick = S.colorPick === id ? null : id; render(); break;
    case 'set-color': S.colorPick = null; run(() => updateDoc(doc(db, 'users', id), { color: v }), 'تم تغيير اللون'); break;
    case 'toggle-cnote': S.clNote[id || ''] = !S.clNote[id || '']; render(); break;
    case 'toggle-income': S.clInc[id || ''] = !S.clInc[id || '']; render(); break;
    case 'rep-pdf': repPdf(id, el); break;
    case 'fsel-all': { const due = S.projects.filter(p => p.assignee === id && !p.paid && feeOf(p)); const all = due.every(p => S.fSel.has(p.id)); due.forEach(p => all ? S.fSel.delete(p.id) : S.fSel.add(p.id)); render(); break; }
    case 'fpay': S.fConfirm = id; render(); break;
    case 'fpay-no': S.fConfirm = null; render(); break;
    case 'fpay-yes': finPay(id); break;
    case 'funpay': S.fConfirm = 'u' + el.dataset.b; render(); break;
    case 'funpay-yes': { const k = el.dataset.b, l = S.projects.filter(p => p.assignee === id && p.paid && batchKey(p) === k); S.fConfirm = null; S.fLast = null; run(() => Promise.all(l.map(p => updateDoc(doc(db, 'projects', p.id), { paid: false, paidAt: 0, payBatch: 0, updatedAt: Date.now() }))), 'تم إلغاء التسديد'); break; }
    case 'rcpt': { const k = el.dataset.b, fl = S.fLast && S.fLast.k === k && S.fLast.eid === id ? S.fLast : null, l = fl ? fl.list : S.projects.filter(p => p.assignee === id && p.paid && feeOf(p) && batchKey(p) === k); if (!l.length) { toast('لا توجد بيانات لهذا السند', true); break; } htmlPdf(() => receiptDoc(id, l, fl ? fl.at : Math.max(...l.map(p => p.paidAt || 0))), el); break; }
    case 'wa-open': waOpen(id); break;
    case 'bill-pdf': htmlPdf(() => billDoc(id), el); break;
    case 'toggle-rep': S.rOpen[id || ''] = !S.rOpen[id || '']; render(); break;
    case 'toggle-client': S.clOpen[id || ''] = !S.clOpen[id || '']; render(); break;
    case 'toggle-group': S.collapsed[id || ''] = !S.collapsed[id || '']; render(); break;
    case 'new': openForm(null); break;
    case 'cancel-form': closeForm(); break;
    case 'pmenu': S.menuFor = S.menuFor === id ? null : id; S.confirmDel = null; render(); break;
    case 'edit': S.menuFor = null; if (proj) openForm(proj); render(); break;
    case 'fstaff': S.fStaff = v; render(); break;
    case 'fstatus': S.fStatus = v; render(); break;
    case 'del': S.confirmDel = id; render(); break;
    case 'del-no': S.confirmDel = null; S.menuFor = null; render(); break;
    case 'del-yes': S.confirmDel = null; S.menuFor = null; run(async () => { await deleteDoc(doc(db, 'projects', id)); await deleteDoc(doc(db, 'finance', id)).catch(() => { }); }, 'تم حذف المشروع'); break;
    case 'rev-edit': S.revEdit[id] = true; S.drafts['r' + id] = (proj && proj.revisionNote) || ''; render(); setTimeout(() => { const t = $('r-' + id); if (t) t.focus(); }, 0); break;
    case 'rev-wa': { const msg = 'تم إرسال التعديلات على الواتس أب', cur = (S.drafts['r' + id] || '').trim(); if (!cur.includes(msg)) S.drafts['r' + id] = cur ? cur + '\n' + msg : msg; render(); setTimeout(() => { const t = $('r-' + id); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }, 0); break; }
    case 'rev-cancel': delete S.revEdit[id]; delete S.drafts['r' + id]; render(); break;
    case 'rev-save': {
      const txt = (S.drafts['r' + id] || '').trim();
      delete S.revEdit[id]; delete S.drafts['r' + id];
      const pj = S.projects.find(x => x.id === id);
      run(() => updateDoc(doc(db, 'projects', id), { revisionNote: txt, updatedAt: Date.now() }), 'تم حفظ التعديلات المطلوبة').then(ok => { if (ok && txt && pj && pj.assignee) notifyUser(pj.assignee, 'تعديل مشروع: ' + (pj.name || '') + (pj.client ? ' · ' + pj.client : ''), txt.slice(0, 140), 'rev-' + id, 'rev'); });
      render(); break;
    }
    case 'pay': S.confirmPay = id; render(); break;
    case 'pay-no': S.confirmPay = null; render(); break;
    case 'push-on': enablePush(); break;
    case 'pay-yes': S.confirmPay = null; run(() => updateDoc(doc(db, 'projects', id), { paid: true, paidAt: Date.now(), updatedAt: Date.now() }), 'تم تسجيل التسديد'); break;
    case 'unpay': run(() => updateDoc(doc(db, 'projects', id), { paid: false, paidAt: 0, updatedAt: Date.now() }), 'تم إلغاء التسديد'); break;
    case 'client-edit': {
      const c = S.clients.find(x => x.id === id); if (!c) break;
      S.editingClient = id; S.clSel = 'c:' + id; $('cName').value = c.name || ''; $('cNotes').value = c.notes || ''; $('cPhone').value = c.phone || '';
      $('clientFormTitle').textContent = 'تعديل زبون';
      render(); $('clientForm').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('cName').focus({ preventScroll: true }); break;
    }
    case 'client-new': S.clForm = true; S.editingClient = null; $('clientForm').reset(); $('clientFormTitle').textContent = 'إضافة زبون'; render(); $('cName').focus(); break;
    case 'client-cancel': S.clForm = false; S.editingClient = null; $('clientForm').reset(); $('clientFormTitle').textContent = 'إضافة زبون'; break;
    case 'client-del': S.confirmClient = id; render(); break;
    case 'client-no': S.confirmClient = null; render(); break;
    case 'client-yes': {
      S.confirmClient = null; const cc = S.clients.find(x => x.id === id);
      run(async () => {
        const pays = payOf('c:' + id);
        if (cc && pays.length) { const b = writeBatch(db); pays.forEach(x => b.update(doc(db, 'clientPayments', x.id), { key: 'u:' + ((cc.name || '').trim() || '—') })); await b.commit(); }
        await deleteDoc(doc(db, 'clients', id));
      }, 'تم حذف الزبون (مشاريعه ودفعاته تبقى تحت اسمه)'); break;
    }
    case 'cpay-open': S.payFor = id; $('payClient').textContent = clientNameByKey(id); $('pDate').value = todayStr(); $('pAmt').value = ''; $('pNote').value = ''; $('payForm').hidden = false; $('payForm').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('pAmt').focus({ preventScroll: true }); break;
    case 'cpay-cancel': S.payFor = null; $('payForm').hidden = true; break;
    case 'cpay-del': S.confirmCPay = id; render(); break;
    case 'cpay-del-no': S.confirmCPay = null; render(); break;
    case 'cpay-del-yes': S.confirmCPay = null; run(() => deleteDoc(doc(db, 'clientPayments', id)), 'تم حذف الدفعة'); render(); break;
    case 'inv-open': openInvoice(id); break;
    case 'inv-close': closeInvoice(); break;
    case 'inv-pdf': invoiceDeliver(false); break;
    case 'inv-share': invoiceDeliver(true); break;
    case 'staff-del': S.confirmStaff = id; render(); break;
    case 'staff-no': S.confirmStaff = null; render(); break;
    case 'staff-reset': {
      const s = S.staff.find(x => x.id === id);
      if (s && s.login && s.login.includes('@')) run(() => sendPasswordResetEmail(auth, s.login), 'أُرسل رابط تغيير كلمة السر إلى ' + s.login);
      break;
    }
    case 'staff-yes': S.confirmStaff = null; run(() => deleteDoc(doc(db, 'users', id)), 'تمت إزالة الموظف'); break;
    case 'final-ok': { const pj = S.projects.find(x => x.id === id); if (!pj) break;
      const upd = { status: 'doing', finalReq: true, finalAt: Date.now(), updatedAt: Date.now() };
      // لو كان العد متوقفاً بانتظار رد الشركة: يُستأنف العد مع الفاينال في نفس الوقت
      if (isWaiting(pj)) { const w = testDays(pj), rem = (Number(pj.testRem) || 0) + testBonus(w); upd.testAt = 0; upd.testRem = 0; if (pj.due) { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + rem); upd.due = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); } }
      run(() => updateDoc(doc(db, 'projects', id), upd), isWaiting(pj) ? 'تم — استؤنف العد وطُلب الفاينال' : 'تم — طُلب الفاينال من الموظف').then(ok => { if (ok && pj.assignee && !isSelf(pj.assignee)) notifyUser(pj.assignee, 'أعطِ الفاينال: ' + (pj.name || '') + (pj.client ? ' · ' + pj.client : ''), 'الزبون ما عنده ملاحظات، جهّز الفاينال', 'final-' + id, 'final'); }); break; }
    case 'test-sent': { const p = S.projects.find(x => x.id === id); if (!p) break; const di = parseD(p.due) ? dueInfo(p) : null; run(() => updateDoc(doc(db, 'projects', id), { testAt: Date.now(), testRem: di ? di.diff : 0, updatedAt: Date.now() }), 'تم تسجيل إرسال التست — توقّف العد'); break; }
    case 'test-back': {
      const p = S.projects.find(x => x.id === id); if (!p) break;
      const w = testDays(p), b = testBonus(w), rem = (Number(p.testRem) || 0) + b, upd = { testAt: 0, testRem: 0, updatedAt: Date.now() };
      if (p.due) { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + rem); upd.due = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
      run(() => updateDoc(doc(db, 'projects', id), upd), 'استؤنف العد' + (p.due ? ': متبقي ' + dayWord(Math.max(0, rem)) : '') + (b ? ' (شاملاً ' + dayWord(b) + ' تعويضاً)' : '')); break;
    }
    case 'next': run(() => updateDoc(doc(db, 'projects', id), el.dataset.to === 'review' ? { status: 'review', submittedAt: serverTimestamp(), updatedAt: Date.now() } : { status: el.dataset.to, updatedAt: Date.now() }), el.dataset.to === 'review' ? 'أُرسل للمراجعة' : 'تم تحديث الحالة').then(ok => { if (!ok || !S.adminUid || !proj) return; const who = (S.me && S.me.name) || 'موظف', to = el.dataset.to;
      if (to === 'review') notifyUser(S.adminUid, 'مشروع جاهز للمراجعة', who + ' أرسل «' + (proj.name || '') + '» للمراجعة', 'review-' + id, 'review');
      else if (to === 'doing' && proj.status === 'new') notifyUser(S.adminUid, 'بدأ العمل على مشروع', who + ' بدأ العمل على «' + (proj.name || '') + '»', 'start-' + id, 'start'); }); break;
    case 'note-edit': S.noteEdit[id] = true; S.drafts[id] = (proj && proj.progress) || ''; render(); setTimeout(() => { const t = $('n-' + id); if (t) t.focus(); }, 0); break;
    case 'note-cancel': delete S.noteEdit[id]; delete S.drafts[id]; render(); break;
    case 'note-save': {
      const txt = (S.drafts[id] || '').trim();
      delete S.noteEdit[id]; delete S.drafts[id];
      run(() => updateDoc(doc(db, 'projects', id), { progress: txt, updatedAt: Date.now() }), 'تم حفظ الملاحظة');
      render(); break;
    }
  }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset && el.dataset.act === 'status') {
    const id = el.dataset.id, val = el.value;
    if (val === 'revision') {
      const pr = S.projects.find(p => p.id === id);
      S.revEdit[id] = true; S.drafts['r' + id] = (pr && pr.revisionNote) || '';
    }
    const upd = { status: val, updatedAt: Date.now() };
    const cur = S.projects.find(p => p.id === id);
    if (val === 'done') {
      // التسليم يُحسب من آخر مرة أرسل فيها الموظف المشروع للمراجعة، إذا كان المشروع الآن عند المراجعة
      const sub = cur && cur.status === 'review' ? tms(cur.submittedAt) : 0;
      upd.doneAt = sub || Date.now();
    } else upd.doneAt = 0;
    if (val === 'review') upd.submittedAt = Date.now();
    run(() => updateDoc(doc(db, 'projects', id), upd), val === 'revision' ? 'اكتب التعديلات المطلوبة للموظف' : 'تم تحديث الحالة');
  }
});
document.addEventListener('input', e => { const el = e.target; if (el.dataset && el.dataset.act === 'draft') S.drafts[el.dataset.id] = el.value; if (el.dataset && el.dataset.act === 'rdraft') S.drafts['r' + el.dataset.id] = el.value; });

$('forgot').addEventListener('click', async () => {
  const err = $('loginErr'); err.textContent = '';
  if (!configured) { err.textContent = 'لم يتم ربط Firebase بعد.'; return; }
  const u = $('lUser').value.trim().toLowerCase();
  if (!u) { err.textContent = 'اكتب إيميلك في الخانة فوق، ثم اضغط «نسيت كلمة السر».'; return; }
  if (!u.includes('@')) { err.textContent = 'حسابك باسم مستخدم بدون إيميل. اطلب من المدير يغيّر لك كلمة السر.'; return; }
  try { await sendPasswordResetEmail(auth, u); } catch (ex) { console.error(ex); if (!(ex.code || '').includes('user-not-found')) { err.textContent = errText(ex); return; } }
  toast('إذا كان الإيميل مسجل، وصله رابط تغيير كلمة السر. شيّك على الرسائل والبريد المزعج.');
});
$('toSetup').addEventListener('click', () => show('setup'));
$('toLogin').addEventListener('click', () => { if (auth.currentUser) signOut(auth); show('login'); });

$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('loginErr'); err.textContent = '';
  if (!configured) { err.textContent = 'لم يتم ربط Firebase بعد. راجع ملف SETUP.md.'; return; }
  const email = toEmail($('lUser').value);
  if (!email) { err.textContent = 'اسم المستخدم لازم يكون بحروف إنجليزية وأرقام فقط.'; return; }
  const btn = $('btnLogin'); btn.disabled = true;
  try { await signInWithEmailAndPassword(auth, email, $('lPass').value); }
  catch (ex) { err.textContent = errText(ex); }
  btn.disabled = false;
});

$('setupForm').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('setupErr'); err.textContent = '';
  if (!configured) { err.textContent = 'لم يتم ربط Firebase بعد. راجع ملف SETUP.md.'; return; }
  const btn = $('btnSetup'); btn.disabled = true;
  try {
    let user = auth.currentUser;
    if (!user) {
      const email = $('sEmail').value.trim().toLowerCase(), pass = $('sPass').value;
      if (!email || pass.length < 6) { err.textContent = 'اكتب إيميلك وكلمة سر من 6 أحرف على الأقل.'; btn.disabled = false; return; }
      user = (await createUserWithEmailAndPassword(auth, email, pass)).user;
    }
    try { await setDoc(doc(db, 'config', 'admin'), { uid: user.uid, code: $('sCode').value.trim() }); }
    catch (ex) {
      err.textContent = (ex.code || '').includes('permission-denied') ? 'الكود غلط، أو المكتب معدّ من قبل.' : errText(ex);
      btn.disabled = false; return;
    }
    await bootstrap(user);
  } catch (ex) {
    err.textContent = (ex.code || '').includes('email-already-in-use') ? 'هذا الإيميل مسجل. ارجع لتسجيل الدخول واستعمله.' : errText(ex);
  }
  btn.disabled = false;
});

$('projForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('fName').value.trim(); if (!name) { $('fName').focus(); return; }
  const clientSel = $('fClientSel').value, cObj = S.clients.find(c => c.id === clientSel);
  const clientName = cObj ? cObj.name : $('fClient').value.trim(), clientNotes = cObj ? (cObj.notes || '') : '';
  const link = $('fLink').value.trim();
  if (link && !/^https:\/\//.test(link)) { toast('الرابط لازم يبدأ بـ https://', true); return; }
  const data = {
    name, client: clientName, clientId: clientSel, clientNotes: clientNotes, type: $('fType').value, assignee: $('fAssignee').value,
    due: $('fDue').value, priority: $('fPrio').value, link, notes: $('fNotes').value.trim(), updatedAt: Date.now()
  };
  const editing = S.editing, btn = $('btnSave');
  const selfJob = isSelf(data.assignee);
  const value = Math.max(0, parseFloat($('fValue').value) || 0), pct = selfJob ? 0 : Math.min(100, Math.max(0, parseFloat($('fPct').value) || 0));
  if (!selfJob && value > 0 && !pct) { toast('اكتب نسبة الموظف من القيمة', true); $('fPct').focus(); return; }
  const old = editing !== 'new' ? S.projects.find(x => x.id === editing) : null;
  if (value > 0) data.fee = Math.round(value * pct * 10) / 1000;
  else data.fee = old && !S.fin[old.id] ? feeOf(old) : 0;
  if (pct) { S.lastPct = pct; try { localStorage.setItem('lastPct', String(pct)); } catch (x) { } }
  btn.disabled = true;
  const saveFin = async id => {
    if (value > 0) await setDoc(doc(db, 'finance', id), { value, pct });
    else if (S.fin[id]) await deleteDoc(doc(db, 'finance', id));
  };
  const job = editing === 'new'
    ? async () => { const r = doc(collection(db, 'projects')); await Promise.all([setDoc(r, { ...data, status: 'new', paid: false, createdAt: Date.now() }), saveFin(r.id)]); if (data.assignee && !selfJob) notifyAssignee(data.assignee, name, data.due); }
    : async () => { await Promise.all([updateDoc(doc(db, 'projects', editing), data), saveFin(editing)]); if (data.assignee && !selfJob && (!old || old.assignee !== data.assignee)) notifyAssignee(data.assignee, name, data.due); };
  run(job, editing === 'new' ? 'تمت إضافة المشروع' : 'تم حفظ التعديل').then(ok => { btn.disabled = false; if (ok) closeForm(); });
});

$('fClientSel').addEventListener('change', fillClients);
function finPrev() {
  const selfJob = isSelf($('fAssignee').value);
  $('fPct').parentElement.hidden = selfJob;
  const v = Math.max(0, parseFloat($('fValue').value) || 0), pc = Math.min(100, Math.max(0, parseFloat($('fPct').value) || 0));
  const fee = Math.round(v * pc * 10) / 1000;
  if (selfJob) { $('finPrev').innerHTML = v ? `المشروع عليك أنت: كامل القيمة <b>${lyd(v)}</b> تضاف لإيراد المكتب` : ''; return; }
  $('finPrev').innerHTML = v && pc ? `أتعاب الموظف: <b>${lyd(fee)}</b> · إيراد المكتب: <b>${lyd(v - fee)}</b>` : '';
}
$('fValue').addEventListener('input', finPrev);
$('fAssignee').addEventListener('change', finPrev);
$('fPct').addEventListener('input', finPrev);
try { S.lastPct = parseFloat(localStorage.getItem('lastPct')) || 0; } catch (x) { }
$('clientForm').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('cName').value.trim(), notes = $('cNotes').value.trim(), phone = $('cPhone').value.trim(); if (!name) return;
  const editing = S.editingClient, btn = $('btnClient'); btn.disabled = true;
  const ok = await run(async () => {
    if (!editing) { await addDoc(collection(db, 'clients'), { name, notes, phone, createdAt: Date.now() }); return; }
    await updateDoc(doc(db, 'clients', editing), { name, notes, phone });
    // حدّث المشاريع الحالية لهذا الزبون حتى تظهر الملاحظات الجديدة للموظف
    const batch = writeBatch(db); let n = 0;
    S.projects.filter(p => p.clientId === editing && p.status !== 'done').forEach(p => { batch.update(doc(db, 'projects', p.id), { client: name, clientNotes: notes }); n++; });
    if (n) await batch.commit();
  }, editing ? 'تم حفظ الزبون وتحديث مشاريعه الحالية' : 'تمت إضافة الزبون');
  btn.disabled = false;
  if (ok) { S.clForm = false; S.editingClient = null; $('clientForm').reset(); $('clientFormTitle').textContent = 'إضافة زبون'; }
});

let secAuth = null;
$('staffForm').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('staffErr'); err.textContent = '';
  const name = $('nName').value.trim(), login = $('nUser').value.trim().toLowerCase(), pass = $('nPass').value;
  const email = toEmail(login);
  if (!email) { err.textContent = 'اسم المستخدم لازم يكون بحروف إنجليزية وأرقام فقط، مثل: ali'; return; }
  if (pass.length < 6) { err.textContent = 'كلمة السر لازم تكون 6 أحرف على الأقل.'; return; }
  const btn = $('btnStaff'); btn.disabled = true;
  try {
    // نستعمل نسخة ثانية من Firebase لإنشاء الحساب، حتى لا يخرج المدير من حسابه.
    if (!secAuth) secAuth = getAuth(initializeApp(firebaseConfig, 'secondary'));
    const cred = await createUserWithEmailAndPassword(secAuth, email, pass);
    const uid = cred.user.uid;
    await signOut(secAuth);
    await setDoc(doc(db, 'users', uid), { name, login: login.endsWith(FAKE_DOMAIN) ? login.replace(FAKE_DOMAIN, '') : login, createdAt: Date.now() });
    $('staffForm').reset();
    toast('تمت إضافة ' + name);
  } catch (ex) { console.error(ex); err.textContent = errText(ex); }
  btn.disabled = false;
});

// ---------- refresh countdown when the day changes ----------
let lastDay = new Date().toDateString();
function refreshDay() { const d = new Date().toDateString(); if (d !== lastDay) { lastDay = d; render(); } }
setInterval(refreshDay, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshDay(); });

// ---------- init ----------
paintThemeBtn();
$('fType').innerHTML = TYPES.map(t => `<option>${esc(t)}</option>`).join('');
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });
if (!configured) {
  show('login');
  $('loginErr').textContent = 'لم يتم ربط Firebase بعد. راجع ملف SETUP.md.';
} else {
  show('login');
  onAuthStateChanged(auth, user => { if (user) bootstrap(user); else { resetState(); show('login'); } });
}

// ---------- حالة الاتصال ----------
function paintNet() { const b = $('offBar'); if (b) b.hidden = navigator.onLine; }
window.addEventListener('offline', paintNet);
window.addEventListener('online', () => { paintNet(); toast('عاد الاتصال — تتم مزامنة التغييرات'); });
paintNet();
