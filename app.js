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

const KEY = 'qatra.requests.v1';

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (Array.isArray(saved) && saved.length) return saved;
  } catch (e) {}
  const now = Date.now();
  return SEED.map((r, i) => ({ ...r, id: 'seed-' + i, ts: now - r.minsAgo * 60000 }));
}

let requests = load();

const el = {
  list: document.getElementById('list'),
  empty: document.getElementById('empty'),
  count: document.getElementById('count'),
  fBlood: document.getElementById('fBlood'),
  fGov: document.getElementById('fGov'),
  fSearch: document.getElementById('fSearch'),
  dialog: document.getElementById('form'),
  form: document.getElementById('requestForm'),
  toast: document.getElementById('toast'),
};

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

function mask(phone) {
  const d = phone.replace(/\D/g, '');
  if (d.length < 7) return phone;
  return `${d.slice(0, 4)} ••• ${d.slice(-4)}`;
}

function waLink(r) {
  const d = r.phone.replace(/\D/g, '').replace(/^0/, '');
  const text = encodeURIComponent(`السلام عليكم، شفت طلب الدم على قطرة (${r.blood} — ${r.hospital}). أقدر أتبرع.`);
  return `https://wa.me/20${d}?text=${text}`;
}

function compatible(blood) {
  return CAN_RECEIVE[blood] || [];
}

function render() {
  const b = el.fBlood.value;
  const g = el.fGov.value;
  const q = el.fSearch.value.trim();

  const rows = requests
    .filter((r) => (!b || r.blood === b) && (!g || r.gov === g) && (!q || (r.hospital + ' ' + r.gov + ' ' + r.note).includes(q)))
    .sort((x, y) => (y.urgent - x.urgent) || (y.ts - x.ts));

  const urgent = requests.filter((r) => r.urgent).length;
  el.count.textContent = `${rows.length} طلب ظاهر من ${requests.length} — منهم ${urgent} حالة عاجلة.`;

  el.list.innerHTML = rows.map((r) => `
    <article class="card">
      <div class="card-head">
        <span class="badge">${r.blood}</span>
        <h3>${r.hospital}</h3>
        ${r.urgent ? '<span class="urgent">عاجل</span>' : ''}
      </div>
      <p>${r.note || 'محتاج متبرع'} — ${r.name}</p>
      <div class="meta">
        <span>${r.gov}</span>
        <span>${ago(r.ts)}</span>
      </div>
      <div class="donors">
        <span>ينفع يتبرع له:</span>
        ${compatible(r.blood).map((t) => `<b class="chip">${t}</b>`).join('')}
      </div>
      <div class="card-foot">
        <span class="phone">${mask(r.phone)}</span>
        <a class="btn primary small" href="${waLink(r)}" target="_blank" rel="noopener">تواصل واتساب</a>
      </div>
    </article>
  `).join('');

  el.empty.hidden = rows.length > 0;
}

function toast(msg) {
  el.toast.textContent = msg;
  el.toast.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.toast.hidden = true; }, 2600);
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(requests)); } catch (e) {}
}

el.fBlood.addEventListener('change', render);
el.fGov.addEventListener('change', render);
el.fSearch.addEventListener('input', render);

document.getElementById('openForm').addEventListener('click', () => el.dialog.showModal());
document.getElementById('closeForm').addEventListener('click', () => el.dialog.close());

el.form.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(el.form);
  const phone = String(f.get('phone') || '').replace(/\s/g, '');
  if (!/^01\d{9}$/.test(phone)) {
    toast('رقم الموبايل لازم يبدأ بـ 01 ويكون 11 رقم');
    return;
  }
  requests.unshift({
    id: 'u-' + Date.now(),
    name: String(f.get('name')),
    phone,
    blood: String(f.get('blood')),
    gov: String(f.get('gov')),
    hospital: String(f.get('hospital')),
    note: String(f.get('note') || ''),
    urgent: f.get('urgent') === 'on',
    ts: Date.now(),
  });
  save();
  el.dialog.close();
  el.form.reset();
  render();
  toast('تم نشر الطلب (نسخة تجريبية)');
});

fillGovs();
render();
