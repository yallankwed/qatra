const GOVS = ['القاهرة', 'الجيزة', 'الإسكندرية', 'الدقهلية', 'الشرقية', 'المنيا', 'أسيوط', 'سوهاج', 'أسوان'];

// الفصائل اللي صاحب الطلب يقدر يستقبل منها
const CAN_RECEIVE = {
  'O-': ['O-'],
  'O+': ['O-', 'O+'],
  'A-': ['O-', 'A-'],
  'A+': ['O-', 'O+', 'A-', 'A+'],
  'B-': ['O-', 'B-'],
  'B+': ['O-', 'O+', 'B-', 'B+'],
  'AB-': ['O-', 'A-', 'B-', 'AB-'],
  'AB+': ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'],
};

const SEED = [
  { name: 'أ. محمود سعيد', blood: 'O-', gov: 'القاهرة', hospital: 'مستشفى القصر العيني', note: '3 أكياس، الحالة مستقرة', phone: '01000000001', urgent: true, minsAgo: 18 },
  { name: 'م. سارة حسن', blood: 'A+', gov: 'الجيزة', hospital: 'مستشفى الشيخ زايد التخصصي', note: 'كيسين قبل عملية', phone: '01000000002', urgent: false, minsAgo: 55 },
  { name: 'أ. كريم فؤاد', blood: 'B+', gov: 'الإسكندرية', hospital: 'مستشفى الجامعة الرئيسي', note: 'حالة طارئة، محتاج متبرعين', phone: '01000000003', urgent: true, minsAgo: 120 },
  { name: 'أ. هدى عبد الله', blood: 'AB+', gov: 'القاهرة', hospital: 'مستشفى دار الفؤاد', note: 'كيس واحد، بعد الولادة', phone: '01000000004', urgent: false, minsAgo: 240 },
  { name: 'أ. عمر الشريف', blood: 'A-', gov: 'المنيا', hospital: 'مستشفى المنيا الجامعي', note: 'كيسين، الحالة عاجلة', phone: '01000000005', urgent: true, minsAgo: 320 },
  { name: 'أ. نور الهدى', blood: 'O+', gov: 'الدقهلية', hospital: 'مستشفى المنصورة الدولي', note: 'كيس واحد، متابعة', phone: '01000000006', urgent: false, minsAgo: 700 },
];


const SUPA_URL = 'https://csuspnpjdwyymwwjtjcr.supabase.co';
const SUPA_KEY = 'sb_publishable_CFD8ycA9Kb3MSLN141raTQ_ZSggDnyv';
const sb = (window.supabase && window.supabase.createClient) ? window.supabase.createClient(SUPA_URL, SUPA_KEY) : null;

let requests = [];
let online = false;
let session = null;
let sessionReadyResolve;
const sessionReady = new Promise((res) => { sessionReadyResolve = res; });
let mine = [];

function seedLocal() {
  const now = Date.now();
  return SEED.map((r, i) => ({ id: 'seed-' + i, patient_name: r.name, blood_type: r.blood, gov: r.gov, hospital: r.hospital,
    note: r.note, urgent: r.urgent, verified: false, is_demo: true, pledges: 0, ts: now - r.minsAgo * 60000 }));
}

async function loadRequests() {
  if (sb) {
    try {
      const { data, error } = await sb.from('public_requests').select('*').order('created_at', { ascending: false }).limit(200);
      if (!error && Array.isArray(data)) {
        requests = data.map((r) => ({ ...r, ts: new Date(r.created_at).getTime() }));
        online = true;
        return;
      }
    } catch (e) {}
  }
  online = false;
  requests = seedLocal();
}

const $ = (id) => document.getElementById(id);
const el = {
  list: $('list'), empty: $('empty'), count: $('count'), fBlood: $('fBlood'), fGov: $('fGov'), fCity: $('fCity'), fSearch: $('fSearch'),
  dialog: $('form'), form: $('requestForm'), toast: $('toast'),
  authBtn: $('authBtn'), authDlg: $('authDlg'), authForm: $('authForm'),
  pledgeDlg: $('pledgeDlg'), pledgeForm: $('pledgeForm'), pledgeResult: $('pledgeResult'),
};

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fillCities() {
  const g = el.fGov.value;
  const list = (typeof CITIES !== 'undefined' && CITIES[g]) || [];
  el.fCity.innerHTML = '<option value="">كل المدن</option>' + list.map((v) => `<option>${v}</option>`).join('');
  el.fCity.disabled = !g;
}

function fillGovs() {
  const opts = GOVS.map((g) => `<option>${g}</option>`).join('');
  el.fGov.insertAdjacentHTML('beforeend', opts);
  el.form.gov.insertAdjacentHTML('beforeend', `<option value="">اختار</option>${opts}`);
}

function ago(ts) {
  const m = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (m < 60) return `من ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `من ${h} ساعة`;
  return `من ${Math.round(h / 24)} يوم`;
}

function waLink(phone, text) {
  const d = phone.replace(/\D/g, '').replace(/^0/, '');
  return `https://wa.me/20${d}?text=${encodeURIComponent(text)}`;
}

function compatible(blood) { return CAN_RECEIVE[blood] || []; }

function unitsLabel(u) {
  const n = Math.max(1, Number(u) || 1);
  return n === 1 ? 'وحدة واحدة' : n === 2 ? 'وحدتين' : n <= 10 ? `${n} وحدات` : `${n} وحدة`;
}

function render() {
  const b = el.fBlood.value;
  const g = el.fGov.value;
  const c = el.fCity ? el.fCity.value : '';
  const q = el.fSearch.value.trim();

  const rows = requests
    .filter((r) => (!b || r.blood_type === b) && (!g || r.gov === g) && (!c || (r.hospital + ' ' + (r.note || '')).includes(c)) && (!q || (r.hospital + ' ' + r.gov + ' ' + (r.note || '')).includes(q)))
    .sort((x, y) => (y.urgent - x.urgent) || (y.ts - x.ts));

  const urgent = requests.filter((r) => r.urgent).length;
  el.count.textContent = `${rows.length} طلب ظاهر من ${requests.length} — منهم ${urgent} حالة عاجلة.` + (online ? '' : ' (وضع تجريبي: مفيش اتصال بالسيرفر)');

  el.list.innerHTML = rows.map((r) => `
    <article class="card">
      <div class="card-head">
        <span class="badge">${esc(r.blood_type)}</span>
        <h3>${esc(r.hospital)}</h3>
        ${r.urgent ? '<span class="urgent">عاجل</span>' : ''}
      </div>
      <p>${esc(r.note || 'محتاج متبرع')} — ${esc(r.patient_name)}</p>
      <div class="meta">
        <span>${esc(r.gov)}</span>
        <span>${unitsLabel(r.units)}</span>
        <span>${ago(r.ts)}</span>
        ${r.is_demo ? '<span class="badge-demo">تجريبي</span>' : r.verified ? '<span class="badge-ver">موثّق</span>' : '<span class="badge-unv">غير موثّق</span>'}
      </div>
      <div class="donors">
        <span>ينفع يتبرع له:</span>
        ${compatible(r.blood_type).map((t) => `<b class="chip">${t}</b>`).join('')}
      </div>
      <div class="card-foot">
        <span class="pledges">${r.pledges ? `${r.pledges} متبرع جاهز` : ''}</span>
        <span class="card-acts">
          ${r.is_demo ? '' : `<button class="btn-report" data-report="${esc(r.id)}" type="button" title="بلّغ عن الطلب">🚩 بلّغ</button>`}
          <button class="btn primary small" data-pledge="${esc(r.id)}" type="button">أقدر أتبرع</button>
        </span>
      </div>
    </article>
  `).join('');

  el.empty.hidden = rows.length > 0;
  el.empty.textContent = requests.length
    ? 'مفيش طلبات مطابقة للفلتر ده. جرّب محافظة تانية أو شيل الفلتر.'
    : 'لسه مفيش طلبات منشورة على المنصة. أول ما حد يطلب دم هيظهر هنا فورًا — ولو انت محتاج، دوس «اطلب دم».';
}

function toast(msg) {
  el.toast.textContent = msg;
  el.toast.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.toast.hidden = true; }, 3200);
}

// ---------- auth ----------
function renderAuth() {
  el.authBtn.textContent = session ? 'حسابي' : 'دخول';
  renderMine();
  renderAdminLink();
}

async function renderAdminLink() {
  let a = $('adminLink');
  if (!session || !online) { if (a) a.remove(); return; }
  const { data } = await sb.rpc('admin_me');
  if (!(data && data.is_admin)) { if (a) a.remove(); return; }
  if (!a) {
    a = document.createElement('a');
    a.id = 'adminLink'; a.className = 'btn ghost'; a.href = 'admin.html'; a.textContent = 'الإدارة';
    el.authBtn.parentNode.insertBefore(a, el.authBtn);
  }
}

el.authBtn.addEventListener('click', async () => {
  if (!sb) return toast('الخدمة مش متاحة دلوقتي');
  await sessionReady; // wait for the session check so a click during load never shows the login form to a signed-in user
  if (session) { location.href = 'admin.html'; return; }
  el.authDlg.showModal();
});
$('closeAuth').addEventListener('click', () => el.authDlg.close());
el.authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(el.authForm);
  const email = String(fd.get('email')).trim();
  const password = String(fd.get('password') || '');
  if (password) {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return toast('الإيميل أو الباسورد غلط');
    el.authDlg.close();
    return toast('أهلاً بيك');
  }
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
  el.authDlg.close();
  toast(error ? 'مقدرناش نبعت اللينك، جرّب كمان شوية' : 'بعتنالك لينك الدخول على الإيميل');
});
$('authSignup').addEventListener('click', async () => {
  const fd = new FormData(el.authForm);
  const email = String(fd.get('email')).trim();
  const password = String(fd.get('password') || '');
  if (!email) return toast('اكتب الإيميل الأول');
  if (password.length < 8) return toast('الباسورد لازم ٨ حروف على الأقل');
  const { error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  el.authDlg.close();
  toast(error ? 'مقدرناش نفتح الحساب، جرّب كمان شوية' : 'بعتنالك إيميل تأكيد، افتحه وكمّل');
});

// ---------- my requests ----------
async function renderMine() {
  let box = $('mine');
  if (!session || !online) { if (box) box.remove(); return; }
  const { data } = await sb.rpc('my_requests');
  mine = data || [];
  if (!box) {
    box = document.createElement('section');
    box.id = 'mine';
    box.className = 'mine';
    document.querySelector('main').appendChild(box);
  }
  if (!mine.length) { box.innerHTML = ''; return; }
  box.innerHTML = '<h2>طلباتي</h2>' + mine.map((r) => `
    <article class="card">
      <div class="card-head"><span class="badge">${esc(r.blood_type)}</span><h3>${esc(r.hospital)}</h3></div>
      <p>${esc(r.patient_name)} — ${r.status === 'open' ? 'مفتوح' : 'اتقفل'} — ${r.pledges} متبرع</p>
      <div class="card-foot">
        <button class="btn ghost small" data-resp="${esc(r.id)}" type="button">شوف المتبرعين</button>
        ${r.status === 'open' ? `<button class="btn ghost small" data-close="${esc(r.id)}" type="button">اتغطى الطلب</button>` : ''}
      </div>
      <div class="result" id="resp-${esc(r.id)}" hidden></div>
    </article>`).join('');
}

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.resp) {
    const { data, error } = await sb.rpc('my_request_responses', { p_request: t.dataset.resp });
    const out = $('resp-' + t.dataset.resp);
    out.hidden = false;
    out.innerHTML = error ? 'حصلت مشكلة' : (data.length ? data.map((d) => `${esc(d.donor_name)} — <a href="${waLink(d.donor_phone, 'السلام عليكم، شفت إنك جاهز تتبرع على منقذ.')}" target="_blank" rel="noopener">واتساب</a>`).join('<br>') : 'لسه حد ما ضغطش «أقدر أتبرع».');
  } else if (t.dataset.close) {
    await sb.rpc('close_request', { p_request: t.dataset.close });
    await loadRequests(); render(); renderMine();
  } else if (t.dataset.pledge) {
    openPledge(t.dataset.pledge);
  } else if (t.dataset.report) {
    openReport(t.dataset.report);
  }
});

// ---------- report ----------
const REPORT_REASONS = [
  ['fake', 'الطلب وهمي أو مش حقيقي'],
  ['wrong_info', 'بيانات غلط (مستشفى / فصيلة / مكان)'],
  ['fulfilled', 'الحالة اتغطت خلاص'],
  ['spam', 'إعلان أو إزعاج'],
  ['other', 'سبب تاني'],
];
let reportId = null;
function ensureReportDlg() {
  let d = $('reportDlg');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'reportDlg';
  d.className = 'sheet';
  d.innerHTML = `<form method="dialog" id="reportForm">
    <h2>بلّغ عن الطلب</h2>
    <p class="hint">البلاغ بيوصل للإدارة بس، وصاحب الطلب مش هيشوف اسمك.</p>
    <div class="reasons">${REPORT_REASONS.map(([v, l], i) => `<label class="reason"><input type="radio" name="reason" value="${v}" ${i === 0 ? 'checked' : ''} /><span>${l}</span></label>`).join('')}</div>
    <div class="actions"><button class="btn primary" type="submit">إرسال البلاغ</button><button class="btn ghost" type="button" id="closeReport">إلغاء</button></div>
    <div id="reportResult" class="result" hidden></div>
  </form>`;
  document.body.appendChild(d);
  $('closeReport').addEventListener('click', () => d.close());
  $('reportForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const reason = new FormData($('reportForm')).get('reason');
    const out = $('reportResult');
    const { error } = await sb.rpc('report_request', { p_request: reportId, p_reason: String(reason) });
    out.hidden = false;
    if (error) { out.textContent = error.message.includes('own') ? 'ده طلبك انت.' : 'مقدرناش نبعت البلاغ، جرّب تاني.'; return; }
    out.textContent = 'شكرًا، البلاغ وصل للإدارة وهنراجع الطلب.';
    setTimeout(() => d.close(), 1600);
  });
  return d;
}
function openReport(id) {
  const r = requests.find((x) => x.id === id);
  if (!online) return toast('ده وضع تجريبي. البلاغات بتشتغل لما السيرفر يتصل.');
  if (!session) { toast('سجّل دخول الأول عشان تبلّغ'); el.authDlg.showModal(); return; }
  if (r && r.is_demo) return toast('ده طلب تجريبي.');
  reportId = id;
  const d = ensureReportDlg();
  $('reportResult').hidden = true;
  d.showModal();
}

// ---------- pledge ----------
let pledgeId = null;
function openPledge(id) {
  const r = requests.find((x) => x.id === id);
  if (!online) return toast('ده وضع تجريبي. التبرع بيشتغل لما السيرفر يتصل.');
  if (!session) { toast('سجّل دخول الأول'); el.authDlg.showModal(); return; }
  if (r && r.is_demo) return toast('ده طلب تجريبي، مفيش رقم حقيقي ليه.');
  pledgeId = id;
  el.pledgeResult.hidden = true;
  el.pledgeDlg.showModal();
}
$('closePledge').addEventListener('click', () => el.pledgeDlg.close());
el.pledgeForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(el.pledgeForm);
  const phone = String(f.get('phone')).replace(/\s/g, '');
  if (!/^01\d{9}$/.test(phone)) return toast('رقم الموبايل لازم يبدأ بـ 01 ويكون 11 رقم');
  const { data, error } = await sb.rpc('pledge_request', { p_request: pledgeId, p_name: String(f.get('name')), p_phone: phone });
  el.pledgeResult.hidden = false;
  if (error) { el.pledgeResult.textContent = 'مقدرناش نسجل التبرع: ' + (error.message.includes('own') ? 'ده طلبك انت.' : 'جرّب تاني.'); return; }
  el.pledgeResult.innerHTML = data.contact_phone
    ? `شكرًا. تواصل مع صاحب الطلب (${esc(data.hospital)}): <a href="${waLink(data.contact_phone, 'السلام عليكم، شفت طلب الدم على منقذ. أقدر أتبرع.')}" target="_blank" rel="noopener">واتساب</a>`
    : 'شكرًا. صاحب الطلب هيشوف بياناتك.';
  await loadRequests(); render();
});

// ---------- new request ----------
el.fBlood.addEventListener('change', render);
el.fGov.addEventListener('change', () => { fillCities(); render(); });
el.fCity.addEventListener('change', render);
el.fSearch.addEventListener('input', render);

$('openForm').addEventListener('click', () => {
  if (!online) return toast('ده وضع تجريبي. نشر الطلبات بيشتغل لما السيرفر يتصل.');
  if (!session) { toast('سجّل دخول الأول عشان تنشر طلب'); el.authDlg.showModal(); return; }
  el.dialog.showModal();
});
$('closeForm').addEventListener('click', () => el.dialog.close());

el.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(el.form);
  const phone = String(f.get('phone') || '').replace(/\s/g, '');
  if (!/^01\d{9}$/.test(phone)) return toast('رقم الموبايل لازم يبدأ بـ 01 ويكون 11 رقم');
  const { error } = await sb.from('requests').insert({
    requester_id: session.user.id,
    patient_name: String(f.get('name')).slice(0, 80),
    contact_phone: phone,
    blood_type: String(f.get('blood')),
    gov: String(f.get('gov')),
    hospital: String(f.get('hospital')).slice(0, 120),
    note: String(f.get('note') || '').slice(0, 200),
    urgent: f.get('urgent') === 'on',
    units: Math.min(50, Math.max(1, parseInt(f.get('units'), 10) || 1)),
  });
  if (error) return toast('مقدرناش ننشر الطلب، جرّب تاني');
  el.dialog.close();
  el.form.reset();
  await loadRequests(); render(); renderMine();
  toast('تم نشر الطلب (غير موثّق لحد المراجعة)');
});

(async function init() {
  fillGovs();

async function loadStats() {
  const box = $('heroStats');
  if (!box) return;
  const res = await sb.rpc('public_stats');
  if (res.error || !res.data) return;
  $('stDonors').textContent = res.data.donors;
  $('stAvail').textContent = res.data.available;
  $('stGovs').textContent = res.data.govs;
  box.hidden = false;
}
loadStats();
  if (sb) {
    try { ({ data: { session } } = await sb.auth.getSession()); } catch (e) {}
    sessionReadyResolve();
    sb.auth.onAuthStateChange((_ev, s) => { session = s; renderAuth(); });
  }
  await loadRequests();
  render();
  renderAuth();
})();

/* ---------- لينكات السوشيال في الفوتر ---------- */
// footer quick-action buttons reuse the header dialog openers
document.querySelectorAll('[data-foot]').forEach((b) => {
  b.addEventListener('click', () => {
    const t = document.getElementById(b.getAttribute('data-foot'));
    if (t) t.click();
  });
});

async function loadSocialLinks() {
  const box = document.getElementById('socialLinks');
  if (!box || !sb || !window.SOCIAL_META) return;
  try {
    const res = await sb.from('social_links').select('platform,url');
    (res.data || []).forEach((r) => {
      const meta = window.SOCIAL_META[r.platform];
      if (!meta || !r.url) return;
      const a = document.createElement('a');
      a.href = r.url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.title = meta.label;
      a.setAttribute('aria-label', meta.label);
      a.innerHTML = meta.svg;
      box.appendChild(a);
    });
    box.hidden = !box.children.length;
  } catch (e) { /* لو الشبكة وقعت، الفوتر يفضل من غير أيقونات */ }
}
loadSocialLinks();

/* ---- install prompt (PWA) ---- */
(function () {
  var DISMISS_KEY = 'munqez-install-dismissed';
  var deferredPrompt = null;
  var card = null;

  function isIos() { return /iphone|ipad|ipod/i.test(navigator.userAgent); }
  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }
  function dismissedRecently() {
    try {
      var t = Number(localStorage.getItem(DISMISS_KEY) || 0);
      return t && (Date.now() - t) < 7 * 24 * 60 * 60 * 1000; /* أسبوع */
    } catch (e) { return false; }
  }

  function showCard(mode) {
    if (card || dismissedRecently() || isStandalone()) return;
    card = document.createElement('div');
    card.className = 'install-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'تثبيت تطبيق منقذ');
    var text = mode === 'ios'
      ? 'على الآيفون: من سفاري دوس مشاركة وبعدين «إضافة إلى الشاشة الرئيسية»'
      : 'ثبّته على موبايلك ووصّل ليه بسرعة من الشاشة الرئيسية';
    card.innerHTML =
      '<img src="./icon-96.png" width="44" height="44" alt="" />' +
      '<div class="install-text"><b>ثبّت تطبيق منقذ</b><span>' + text + '</span></div>' +
      '<div class="install-actions">' +
      (mode === 'ios'
        ? '<button type="button" class="install-dismiss">فهمت</button>'
        : '<button type="button" class="install-go">تثبيت</button>' +
          '<button type="button" class="install-dismiss">ليس دلوقتي</button>') +
      '</div>';
    document.body.appendChild(card);
    requestAnimationFrame(function () { card.classList.add('show'); });

    card.querySelector('.install-dismiss').addEventListener('click', function () { closeCard(true); });
    var go = card.querySelector('.install-go');
    if (go) go.addEventListener('click', function () {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      deferredPrompt.userChoice.finally(function () {
        deferredPrompt = null;
        closeCard(false);
      });
    });
  }

  function closeCard(remember) {
    if (remember) { try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (e) {} }
    if (!card) return;
    card.classList.remove('show');
    var c = card;
    card = null;
    setTimeout(function () { c.remove(); }, 250);
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    showCard('android');
  });

  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    closeCard(false);
  });

  /* iOS مبيطلعش beforeinstallprompt — نوريه الطريقة لواقفة */
  if (isIos() && !isStandalone()) {
    window.addEventListener('load', function () {
      setTimeout(function () { showCard('ios'); }, 2500);
    });
  }
})();
