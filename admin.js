/* ============ Dam Masr admin dashboard ============ */
(function () {
  'use strict';

  var SUPA_URL = 'https://csuspnpjdwyymwwjtjcr.supabase.co';
  var SUPA_KEY = 'sb_publishable_CFD8ycA9Kb3MSLN141raTQ_ZSggDnyv';
  var sb = window.supabase.createClient(SUPA_URL, SUPA_KEY);

  var BLOODS = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
  var GOVS = ['القاهرة', 'الجيزة', 'الإسكندرية', 'الدقهلية', 'الشرقية', 'المنيا', 'أسيوط', 'سوهاج', 'أسوان'];
  var STATUS = { open: 'مفتوح', fulfilled: 'مكتمل', expired: 'منتهي', cancelled: 'ملغي' };
  var ROLE = { admin: 'مدير', moderator: 'مشرف', viewer: 'مشاهد', requester: 'طالب دم', donor: 'متبرع' };
  var STAFF_ROLES = ['admin', 'moderator', 'viewer'];
  var PLEDGE = { pledged: 'متعهد', donated: 'تبرّع', cancelled: 'ملغي' };

  var state = {
    me: null,
    view: 'overview',
    stats: null,
    requests: [],
    matches: {},
    people: [],
    loadedPeople: false,
    feedback: [],
    loadedFeedback: false,
    fbFilter: 'no',
    busy: false,
    reqFilters: { status: '', blood: '', gov: '', verified: '', q: '', urgent: '', pledged: '' },
    peopleFilters: { q: '', role: '' }
  };

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(n) { return new Intl.NumberFormat('en-US').format(Number(n) || 0); }
  function ago(ts) {
    var m = Math.max(1, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
    if (m < 60) return 'من ' + m + ' دقيقة';
    var h = Math.round(m / 60);
    if (h < 24) return 'من ' + h + ' ساعة';
    var d = Math.round(h / 24);
    if (d < 30) return 'من ' + d + ' يوم';
    return 'من ' + Math.round(d / 30) + ' شهر';
  }
  function unitsLabel(u) {
    var n = Math.max(1, Number(u) || 1);
    return n === 1 ? 'وحدة واحدة' : n === 2 ? 'وحدتين' : n <= 10 ? n + ' وحدات' : n + ' وحدة';
  }
  function fmtDate(ts) {
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }).format(new Date(ts));
    } catch (e) { return String(ts).slice(0, 10); }
  }
  function fmtTime(d) {
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' }).format(d);
    } catch (e) { return ''; }
  }
  function waLink(phone, text) {
    var d = String(phone || '').replace(/\D/g, '').replace(/^0/, '');
    return 'https://wa.me/20' + d + '?text=' + encodeURIComponent(text);
  }
  function effStatus(r) {
    if (r.status === 'open' && r.expires_at && new Date(r.expires_at).getTime() < Date.now()) return 'expired';
    return r.status;
  }
  function statusBadge(r) {
    var s = effStatus(r);
    var cls = s === 'open' ? 'b green' : s === 'fulfilled' ? 'b blue' : s === 'cancelled' ? 'b red' : 'b';
    return '<span class="' + cls + '">' + STATUS[s] + '</span>';
  }
  function verifiedBadge(r) {
    return r.verified ? '<span class="b green">موثّق</span>' : '<span class="b amber">غير موثّق</span>';
  }

  /* ---------- toast ---------- */
  var toastT;
  function toast(msg, kind) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast' + (kind ? ' ' + kind : '');
    t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.hidden = true; }, 3200);
  }

  /* ---------- confirm ---------- */
  var confirmResolve = null;
  function ask(title, text, yesLabel) {
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text || '';
    $('confirmYes').textContent = yesLabel || 'تأكيد';
    $('confirmDlg').showModal();
    return new Promise(function (res) { confirmResolve = res; });
  }
  $('confirmYes').addEventListener('click', function () { $('confirmDlg').close(); if (confirmResolve) confirmResolve(true); });
  $('confirmNo').addEventListener('click', function () { $('confirmDlg').close(); if (confirmResolve) confirmResolve(false); });
  $('confirmDlg').addEventListener('close', function () {
    var fn = confirmResolve;
    confirmResolve = null;
    if (fn) fn(false);
  });

  /* ---------- gate ---------- */
  function gateLoading() {
    $('gate').hidden = false; $('app').hidden = true;
    $('gateBody').innerHTML =
      '<div class="sk sk-line w60"></div><div class="sk sk-line w40"></div><div class="sk sk-block"></div>';
  }
  function gateLogin(msg) {
    $('gate').hidden = false; $('app').hidden = true;
    $('gateBody').innerHTML =
      '<h2>دخول الإدارة</h2>' +
      '<p>اللوحة دي للأدمن بس. ادخل بالإيميل والباسورد، أو سيب الباسورد فاضي وهنبعتلك لينك دخول.</p>' +
      (msg ? '<p class="b amber" style="padding:6px 10px;border-radius:9px">' + esc(msg) + '</p>' : '') +
      '<form id="loginForm"><label class="field"><span>الإيميل</span>' +
      '<input name="email" type="email" required dir="ltr" placeholder="name@example.com" autocomplete="email" /></label>' +
      '<label class="field"><span>الباسورد (اختياري)</span>' +
      '<input name="password" type="password" dir="ltr" autocomplete="current-password" /></label>' +
      '<div class="gate-actions"><button class="btn primary" type="submit">دخول</button>' +
      '<a class="btn ghost" href="/">الموقع العام</a></div></form>';
    $('loginForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var email = String(fd.get('email') || '').trim();
      var pw = String(fd.get('password') || '');
      var btn = e.target.querySelector('button[type=submit]');
      if (pw) {
        btn.disabled = true; btn.textContent = 'بندخّلك…';
        var pr = await sb.auth.signInWithPassword({ email: email, password: pw });
        if (pr.error) { btn.disabled = false; btn.textContent = 'دخول'; return gateLogin('الإيميل أو الباسورد غلط.'); }
        return boot();
      }
      btn.disabled = true; btn.textContent = 'بنبعت…';
      var res = await sb.auth.signInWithOtp({
        email: email,
        options: { emailRedirectTo: location.origin + '/admin' }
      });
      if (res.error && /redirect/i.test(res.error.message || '')) {
        res = await sb.auth.signInWithOtp({ email: email });
      }
      btn.disabled = false; btn.textContent = 'دخول';
      if (res.error) return toast('مقدرناش نبعت اللينك، جرّب تاني', 'err');
      gateLogin('بعتنالك لينك على ' + email + '. افتحه من نفس المتصفح وهتدخل على طول.');
    });
  }
  function gateSetPassword() {
    $('gate').hidden = false; $('app').hidden = true;
    $('gateBody').innerHTML =
      '<h2>ضبط الباسورد</h2>' +
      '<p>اختار باسورد (٨ حروف على الأقل) تدخل بيه اللوحة من غير لينك.</p>' +
      '<form id="pwForm"><label class="field"><span>الباسورد الجديد</span>' +
      '<input name="pw" type="password" required minlength="8" dir="ltr" autocomplete="new-password" /></label>' +
      '<div class="gate-actions"><button class="btn primary" type="submit">احفظ</button>' +
      '<button class="btn ghost" type="button" id="pwCancel">إلغاء</button></div></form>';
    $('pwCancel').addEventListener('click', function () { history.replaceState(null, '', location.pathname); boot(); });
    $('pwForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var pw = String(new FormData(e.target).get('pw') || '');
      var r = await sb.auth.updateUser({ password: pw });
      if (r.error) { toast('مقدرناش نحفظ الباسورد: ' + (r.error.message || ''), 'err'); return; }
      history.replaceState(null, '', location.pathname);
      toast('الباسورد اتحفظ', 'ok');
      boot();
    });
  }
  function gateForbidden(me) {
    $('gate').hidden = false; $('app').hidden = true;
    $('gateBody').innerHTML =
      '<h2>الحساب ده مش أدمن</h2>' +
      '<p>دخلت بحساب <b dir="ltr">' + esc((me && me.email) || '') + '</b> ومفيش صلاحية إدارة على دم مصر.</p>' +
      '<div class="gate-actions"><button class="btn ghost" id="gateOut" type="button">خروج ودخول بحساب تاني</button>' +
      '<a class="btn ghost" href="/">الموقع العام</a></div>';
    $('gateOut').addEventListener('click', function () { sb.auth.signOut(); });
  }
  function gateError(err) {
    $('gate').hidden = false; $('app').hidden = true;
    $('gateBody').innerHTML =
      '<h2>حصلت مشكلة في التحميل</h2>' +
      '<p>' + esc((err && err.message) || 'السيرفر مش رادّ.') + '</p>' +
      '<div class="gate-actions"><button class="btn primary" id="gateRetry" type="button">جرّب تاني</button></div>';
    $('gateRetry').addEventListener('click', boot);
  }

  function canMod() { return state.me && (state.me.role === 'admin' || state.me.role === 'moderator'); }
  function isAdmin() { return state.me && state.me.role === 'admin'; }

  function showApp() {
    $('gate').hidden = true; $('app').hidden = false;
    var name = (state.me && state.me.full_name) || 'أدمن';
    $('meName').textContent = name;
    $('meMail').textContent = (state.me && state.me.email) || '';
    $('meAvatar').textContent = name.trim().charAt(0) || 'ق';
    if (!$('pwLink')) {
      var pl = document.createElement('a');
      pl.id = 'pwLink'; pl.href = '#set-password'; pl.textContent = 'ضبط الباسورد';
      pl.style.cssText = 'font-size:12px;margin-inline-start:10px';
      pl.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); history.replaceState(null, '', '#set-password'); gateSetPassword(); });
      $('meMail').parentNode.appendChild(pl);
      var roleChip = document.createElement('span');
      roleChip.className = 'b ' + (isAdmin() ? 'red' : state.me.role === 'moderator' ? 'amber' : 'outline');
      roleChip.style.cssText = 'font-size:11px;margin-inline-start:8px';
      roleChip.textContent = ROLE[state.me.role] || state.me.role;
      $('meMail').parentNode.appendChild(roleChip);
      if (!isAdmin()) {
        var socNav = document.querySelector('.nav-item[data-view="social"]');
        if (socNav) socNav.hidden = true;
      }
      if (!isAdmin()) return;
      var sb2 = document.createElement('button');
      sb2.id = 'sendQueueBtn'; sb2.type = 'button'; sb2.className = 'btn primary';
      sb2.textContent = 'ابعت الإيميلات المجهّزة';
      sb2.addEventListener('click', doSendQueue);
      var anchor = $('pageSub').parentNode;
      anchor.appendChild(sb2);
    }
  }

  /* ---------- boot ---------- */
  async function boot() {
    gateLoading();
    var sess = await sb.auth.getSession();
    var session = sess && sess.data && sess.data.session;
    if (!session) { gateLogin(); return; }
    var res = await sb.rpc('admin_me');
    if (res.error) { gateError(res.error); return; }
    if (!res.data || !(res.data.is_staff || res.data.is_admin)) { gateForbidden(res.data); return; }
    state.me = res.data;
    if (location.hash === '#set-password') { gateSetPassword(); return; }
    showApp();
    await refreshAll();
    applyAdminQuery();
  }

  async function refreshAll() {
    $('banner').hidden = true;
    $('pageSub').textContent = 'بيحمّل…';
    var r = await Promise.all([loadStats(), loadRequests()]);
    if (state.view === 'people' || state.loadedPeople) await loadPeople();
    if (state.view === 'feedback' || state.loadedFeedback) await loadFeedback();
    if (r[0] === false || r[1] === false) {
      $('banner').hidden = false;
      $('bannerText').textContent = 'مش قادرين نجيب البيانات من السيرفر.';
    }
    $('pageSub').textContent = 'آخر تحديث ' + fmtTime(new Date());
  }

  async function loadStats() {
    var res = await sb.rpc('admin_dashboard');
    if (res.error) return false;
    state.stats = res.data || {};
    renderKpis(); renderCharts(); renderPeek(); renderNavBadges();
    return true;
  }
  async function loadRequests() {
    var res = await sb.rpc('admin_requests');
    if (res.error) return false;
    state.requests = Array.isArray(res.data) ? res.data : [];
    await loadMatches();
    await loadReports();
    renderRequests(); renderReview(); renderPeek(); renderNavBadges();
    return true;
  }
  var REPORT_LABELS = { fake: 'وهمي', wrong_info: 'بيانات غلط', fulfilled: 'اتغطى', spam: 'إزعاج', other: 'تاني' };
  async function loadReports() {
    state.reports = {};
    var res = await sb.rpc('admin_reports');
    if (res.error) return;
    (res.data || []).forEach(function (x) { state.reports[x.request_id] = { n: Number(x.reports) || 0, reasons: x.reasons || [] }; });
  }
  function reportBadge(r) {
    var x = (state.reports || {})[r.id];
    if (!x || !x.n) return '';
    var why = x.reasons.map(function (k) { return REPORT_LABELS[k] || k; }).join('، ');
    return '<span class="b red" title="' + esc(why) + '">🚩 ' + num(x.n) + ' بلاغ · ' + esc(why) + '</span>';
  }
  async function loadMatches() {
    try {
      var m = await sb.rpc('admin_match_counts');
      state.matches = {};
      (m.data || []).forEach(function (x) { state.matches[x.request_id] = { matches: Number(x.matches) || 0, queued: Number(x.queued) || 0 }; });
    } catch (e) { state.matches = {}; }
  }
  function matchBadge(r) {
    var m = state.matches[r.id];
    if (!m) return '';
    return '<span class="b outline" title="متبرعين مناسبين (فصيلة + محافظة + متاح + مرور ٩٠ يوم)">مطابقين ' + num(m.matches) +
      (m.queued ? ' · إشعارات متجهزة ' + num(m.queued) : '') + '</span>';
  }
  async function loadPeople() {
    var res = await sb.rpc('admin_people');
    if (res.error) return false;
    state.people = Array.isArray(res.data) ? res.data : [];
    state.loadedPeople = true;
    renderPeople();
    loadStaff();
    return true;
  }

  /* ---------- nav ---------- */
  var TITLES = { overview: 'نظرة عامة', requests: 'الطلبات', review: 'المراجعة', people: 'الأشخاص', social: 'السوشيال', feedback: 'الاقتراحات', account: 'حسابي' };
  function buildAdminQuery() {
    var p = new URLSearchParams();
    var v = state.view;
    if (v && v !== 'overview') p.set('view', v);
    if (v === 'requests') {
      var f = state.reqFilters;
      ['status', 'blood', 'gov', 'verified', 'q', 'urgent', 'pledged'].forEach(function (k) {
        if (f[k]) p.set(k, f[k]);
      });
    }
    if (v === 'people' && state.peopleFilters.role) p.set('role', state.peopleFilters.role);
    var s = p.toString();
    return s ? '?' + s : location.pathname;
  }
  function writeAdminQuery(mode) {
    var url = buildAdminQuery();
    if (mode === 'push') history.pushState(null, '', url);
    else history.replaceState(null, '', url);
  }
  function applyAdminQuery() {
    var p = new URLSearchParams(location.search);
    var v = p.get('view');
    if (!v || !TITLES[v]) return;
    if (v === 'requests') {
      state.reqFilters = {
        status: p.get('status') || '', blood: p.get('blood') || '', gov: p.get('gov') || '',
        verified: p.get('verified') || '', q: p.get('q') || '',
        urgent: p.get('urgent') || '', pledged: p.get('pledged') || ''
      };
      syncReqFilters();
      renderRequests();
    }
    if (v === 'people' && p.get('role')) {
      state.peopleFilters.role = p.get('role');
      $('pRole').value = state.peopleFilters.role;
      if (state.loadedPeople) renderPeople();
    }
    setView(v, 'replace');
  }
  window.addEventListener('popstate', function () {
    if ($('app').hidden) return;
    applyAdminQuery();
  });
  function setView(v, urlMode) {
    state.view = v;
    document.querySelectorAll('.nav-item').forEach(function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-view') === v);
    });
    ['overview', 'requests', 'review', 'people', 'social', 'feedback', 'account'].forEach(function (k) {
      $('view-' + k).hidden = k !== v;
    });
    $('pageTitle').textContent = TITLES[v];
    if (v === 'people' && !state.loadedPeople) {
      $('peopleBody').innerHTML = skeletonRows(3);
      loadPeople();
    }
    if (v === 'social' && !state.loadedSocial) loadSocial();
    if (v === 'feedback' && !state.loadedFeedback) { $('fbBody').innerHTML = skeletonRows(3); loadFeedback(); }
    if (v === 'account') loadAccount();
    writeAdminQuery(urlMode === 'push' ? 'push' : 'replace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  $('meChip').addEventListener('click', function () { setView('account'); });

  /* ---------- my account ---------- */
  async function loadAccount() {
    var f = $('acctProfileForm');
    f.full_name.value = (state.me && state.me.full_name) || '';
    $('acctEmail').textContent = (state.me && state.me.email) || '';
    f.phone.value = '';
    var r = await sb.from('profiles').select('phone').eq('id', state.me.id).single();
    if (!r.error && r.data) f.phone.value = r.data.phone || '';
  }
  $('acctProfileForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var fd = new FormData(e.target);
    var name = String(fd.get('full_name') || '').trim();
    var phone = String(fd.get('phone') || '').trim();
    if (!name) { toast('اكتب الاسم', 'err'); return; }
    if (phone && !/^01[0-9]{9}$/.test(phone)) { toast('رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 01', 'err'); return; }
    var r = await sb.from('profiles').update({ full_name: name, phone: phone || null }).eq('id', state.me.id);
    if (r.error) { toast('مقدرناش نحفظ البيانات: ' + (r.error.message || ''), 'err'); return; }
    state.me.full_name = name;
    $('meName').textContent = name;
    $('meAvatar').textContent = name.trim().charAt(0) || 'ق';
    toast('بياناتك اتحفظت', 'ok');
  });
  $('acctEmailForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var email = String(new FormData(e.target).get('email') || '').trim();
    if (!email) return;
    var r = await sb.auth.updateUser({ email: email });
    if (r.error) { toast('مقدرناش نغيّر الإيميل: ' + (r.error.message || ''), 'err'); return; }
    e.target.reset();
    toast('بعّتنا لينك تأكيد على الإيميل الجديد. التغيير بيتم بعد ما تدوس عليه', 'ok');
  });
  $('acctPwForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var fd = new FormData(e.target);
    var cur = String(fd.get('cur') || '');
    var pw = String(fd.get('pw') || '');
    var pw2 = String(fd.get('pw2') || '');
    if (pw.length < 8) { toast('الباسورد الجديد لازم يكون ٨ حروف على الأقل', 'err'); return; }
    if (pw !== pw2) { toast('الباسورد الجديد مش مطابق للتأكيد', 'err'); return; }
    var chk = await sb.auth.signInWithPassword({ email: state.me.email, password: cur });
    if (chk.error) { toast('الباسورد الحالي غلط', 'err'); return; }
    var r = await sb.auth.updateUser({ password: pw });
    if (r.error) { toast('مقدرناش نحفظ الباسورد: ' + (r.error.message || ''), 'err'); return; }
    e.target.reset();
    toast('الباسورد اتغيّر', 'ok');
  });
  document.querySelectorAll('.nav-item').forEach(function (b) {
    b.addEventListener('click', function () { setView(b.getAttribute('data-view')); });
  });
  $('goReview').addEventListener('click', function (e) {
    e.preventDefault();
    setView('requests');
    state.reqFilters = { status: 'open', blood: '', gov: '', verified: 'no', q: '' };
    syncReqFilters();
    renderRequests();
  });

  function renderNavBadges() {
    var c = (state.stats && state.stats.counts) || {};
    var open = c.open || 0, rev = c.unverified_open || 0;
    var nr = $('navRequests'), nv = $('navReview');
    nr.textContent = num(open); nr.hidden = !open;
    nv.textContent = num(rev); nv.hidden = !rev;
  }


  /* ---------- social links ---------- */
  var SOCIAL_PLATFORMS = [
    { key: 'facebook', label: 'فيسبوك' },
    { key: 'instagram', label: 'إنستجرام' },
    { key: 'tiktok', label: 'تيك توك' },
    { key: 'youtube', label: 'يوتيوب' },
    { key: 'x', label: 'إكس (تويتر)' },
    { key: 'whatsapp', label: 'واتساب' },
    { key: 'telegram', label: 'تليجرام' },
  ];
  async function loadSocial() {
    var body = $('socialBody');
    body.innerHTML = skeletonRows(3);
    var res = await sb.rpc('admin_social_links');
    if (res.error) { body.innerHTML = ''; toast('مقدرناش نجيب اللينكات', 'err'); return false; }
    var byKey = {};
    (res.data || []).forEach(function (r) { byKey[r.platform] = r; });
    body.innerHTML = SOCIAL_PLATFORMS.map(function (p) {
      var r = byKey[p.key] || {};
      return '<div class="social-row">' +
        '<div class="social-name"><span class="social-ic" data-p="' + p.key + '"></span><span>' + p.label + '</span></div>' +
        '<input class="soc-url" type="text" dir="ltr" id="soc-' + p.key + '" value="' + esc(r.url || '') + '" placeholder="https://" aria-label="لينك ' + esc(p.label) + '" />' +
        '<label class="sw"><input type="checkbox" id="soc-on-' + p.key + '"' + (r.enabled ? ' checked' : '') + ' /><span class="sw-track"></span><span class="sw-label">ظاهر في الموقع</span></label>' +
        '</div>';
    }).join('');
    SOCIAL_PLATFORMS.forEach(function (p) {
      var ic = body.querySelector('.social-ic[data-p="' + p.key + '"]');
      if (ic && window.SOCIAL_META && window.SOCIAL_META[p.key]) ic.innerHTML = window.SOCIAL_META[p.key].svg;
    });
    state.loadedSocial = true;
    return true;
  }
  $('saveSocial').addEventListener('click', async function () {
    var btn = this;
    btn.disabled = true;
    var failed = 0;
    for (var i = 0; i < SOCIAL_PLATFORMS.length; i++) {
      var p = SOCIAL_PLATFORMS[i];
      var res = await sb.rpc('admin_save_social_link', {
        p_platform: p.key,
        p_url: $('soc-' + p.key).value.trim(),
        p_enabled: $('soc-on-' + p.key).checked,
      });
      if (res.error) failed++;
    }
    btn.disabled = false;
    if (failed) toast('في لينكات ماتحفظتش — اتأكد إن اللينك مكتوب صح ويبدأ بـ https', 'err');
    else toast('اللينكات اتحفظت وشغالة على الموقع', 'ok');
  });

  /* ---------- overview ---------- */
  function renderKpis() {
    var c = (state.stats && state.stats.counts) || {};
    var p = (state.stats && state.stats.people) || {};
    var items = [
      { cls: '', label: 'طلبات مفتوحة', value: c.open, sub: 'من إجمالي ' + num(c.total) + ' طلب', go: 'open' },
      { cls: 'red', label: 'حالات عاجلة', value: c.urgent_open, sub: 'مفتوحة وبتعليم «عاجل»', go: 'urgent' },
      { cls: 'amber', label: 'في انتظار التوثيق', value: c.unverified_open, sub: 'محتاجة مراجعة قبل ما تبان', go: 'review' },
      { cls: 'blue', label: 'تعهدات نشطة', value: p.pledged, sub: num(p.donated) + ' تبرّع مكتمل', go: 'pledged' },
      { cls: '', label: 'متبرعون مسجلون', value: p.donors, sub: num(p.available_donors) + ' متاحين دلوقتي', go: 'donors' },
      { cls: 'green', label: 'طلبات مكتملة', value: c.fulfilled, sub: num(c.expired) + ' منتهي · ' + num(c.cancelled) + ' ملغي', go: 'fulfilled' }
    ];
    $('kpis').innerHTML = items.map(function (k) {
      return '<button type="button" class="kpi ' + k.cls + '" data-go="' + k.go + '" title="افتح القسم مفلتر">' +
        '<div class="k-label">' + k.label + '</div>' +
        '<div class="k-value num">' + num(k.value) + '</div>' +
        '<div class="k-sub">' + k.sub + '</div></button>';
    }).join('');
  }

  /* KPI cards jump to their section with the matching filter pre-applied */
  var KPI_GO = {
    open:      { view: 'requests', req: { status: 'open' } },
    urgent:    { view: 'requests', req: { status: 'open', urgent: '1' } },
    review:    { view: 'review' },
    pledged:   { view: 'requests', req: { status: 'open', pledged: '1' } },
    donors:    { view: 'people', people: { role: 'donor' } },
    fulfilled: { view: 'requests', req: { status: 'fulfilled' } }
  };
  function applyKpi(go, push) {
    var g = KPI_GO[go];
    if (!g) return;
    if (g.req) {
      state.reqFilters = Object.assign({ status: '', blood: '', gov: '', verified: '', q: '', urgent: '', pledged: '' }, g.req);
      syncReqFilters();
      renderRequests();
    }
    if (g.people) {
      state.peopleFilters = Object.assign({ q: '', role: '' }, g.people);
      $('pRole').value = state.peopleFilters.role;
      if (state.loadedPeople) renderPeople();
    }
    setView(g.view, push === false ? 'replace' : 'push');
  }
  $('kpis').addEventListener('click', function (e) {
    var b = e.target.closest('.kpi[data-go]');
    if (b) applyKpi(b.getAttribute('data-go'));
  });

  function bars(rows, labelKey, maxOpen) {
    if (!rows.length) return emptyInline('مفيش بيانات لسه');
    var max = maxOpen || 1;
    return rows.map(function (r) {
      var open = Number(r.open) || 0, total = Number(r.total) || 0;
      var pct = Math.max(open > 0 ? 4 : 0, Math.round((open / max) * 100));
      return '<div class="bar-row">' +
        '<span class="bar-label">' + esc(r[labelKey]) + '</span>' +
        '<span class="bar-track"><span class="bar-fill' + (open ? '' : ' soft') + '" style="width:' + pct + '%"></span></span>' +
        '<span class="bar-val"><b>' + num(open) + '</b> / ' + num(total) + '</span></div>';
    }).join('');
  }

  function renderCharts() {
    var s = state.stats || {};
    var byBlood = (s.by_blood || []).slice().sort(function (a, b) { return (b.open - a.open) || (b.total - a.total); });
    var byGov = (s.by_gov || []).slice().sort(function (a, b) { return (b.open - a.open) || (b.total - a.total); }).slice(0, 6);
    var maxOpen = Math.max(1, Math.max.apply(null, byBlood.map(function (r) { return Number(r.open) || 0; }).concat([0])));
    $('chartBlood').innerHTML = bars(byBlood, 'blood_type', maxOpen);
    var maxGov = Math.max(1, Math.max.apply(null, byGov.map(function (r) { return Number(r.open) || 0; }).concat([0])));
    $('chartGov').innerHTML = bars(byGov, 'gov', maxGov);

    var trend = s.trend || [];
    var total = trend.reduce(function (a, b) { return a + (Number(b.count) || 0); }, 0);
    $('trendTotal').textContent = num(total) + ' طلب في الفترة';
    var max = Math.max(1, Math.max.apply(null, trend.map(function (d) { return Number(d.count) || 0; }).concat([0])));
    $('chartTrend').innerHTML = trend.map(function (d, i) {
      var c = Number(d.count) || 0;
      var h = c ? Math.max(6, Math.round((c / max) * 100)) : 2;
      var label = i % 2 === 0 ? fmtDate(d.day + 'T00:00:00') : '';
      return '<div class="trend-col">' +
        '<div class="trend-bar' + (c ? '' : ' zero') + '" style="height:' + h + '%" data-tip="' + esc(fmtDate(d.day + 'T00:00:00') + ' · ' + c) + '"></div>' +
        '<span class="trend-day">' + esc(label) + '</span></div>';
    }).join('');
  }

  function renderPeek() {
    var rows = state.requests.filter(function (r) { return !r.verified && effStatus(r) === 'open'; }).slice(0, 4);
    if (!rows.length) {
      $('reviewPeek').innerHTML = emptyInline('كل الطلبات المفتوحة موثّقة 👌');
      return;
    }
    $('reviewPeek').innerHTML = rows.map(function (r) {
      return '<div class="peek-row">' +
        '<span class="b blood">' + esc(r.blood_type) + '</span>' +
        '<div class="grow"><div class="p-name">' + esc(r.patient_name) + '</div>' +
        '<div class="p-meta">' + esc(r.hospital) + ' · ' + esc(r.gov) + ' · ' + ago(r.created_at) + '</div></div>' +
        '<button class="btn tiny" type="button" data-verify="' + esc(r.id) + '">توثيق</button></div>';
    }).join('');
  }

  /* ---------- requests ---------- */
  function fillSelect(el, values, allLabel) {
    if (!el || el.options.length > 1) return;
    el.insertAdjacentHTML('beforeend', values.map(function (v) {
      return '<option value="' + esc(v) + '">' + esc(v) + '</option>';
    }).join(''));
  }
  fillSelect($('fBlood'), BLOODS);
  fillSelect($('fGov'), GOVS);

  function filteredRequests() {
    var f = state.reqFilters;
    var q = (f.q || '').trim().toLowerCase();
    return state.requests.filter(function (r) {
      if (f.status && effStatus(r) !== f.status) return false;
      if (f.blood && r.blood_type !== f.blood) return false;
      if (f.gov && r.gov !== f.gov) return false;
      if (f.urgent === '1' && !r.urgent) return false;
      if (f.pledged === '1' && !(Number(r.pledges) > 0)) return false;
      if (f.verified === 'yes' && !r.verified) return false;
      if (f.verified === 'no' && r.verified) return false;
      if (q) {
        var hay = [r.patient_name, r.hospital, r.gov, r.note, r.contact_phone, r.requester_name, r.requester_email]
          .join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).sort(function (a, b) {
      return (Number(b.urgent) - Number(a.urgent)) || (new Date(b.created_at) - new Date(a.created_at));
    });
  }

  function skeletonRows(n) {
    var out = '';
    for (var i = 0; i < n; i++) {
      out += '<div class="tbl-row"><div class="sk sk-line"></div><div class="sk sk-line"></div>' +
        '<div class="sk sk-line"></div><div class="sk sk-line"></div><div class="sk sk-line"></div>' +
        '<div class="sk sk-line"></div><div class="sk sk-line"></div><div class="sk sk-line"></div>' +
        '<div class="sk sk-line"></div></div>';
    }
    return out;
  }
  function emptyInline(text) {
    return '<p class="muted small" style="margin:6px 0">' + esc(text) + '</p>';
  }
  function emptyBlock(title, text, actionLabel, actionId) {
    return '<div class="empty"><div class="e-ico"><svg viewBox="0 0 24 24"><path d="M9 13h6M9 17h4"/><path d="M6 3h9l4 4v14a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z"/></svg></div>' +
      '<strong>' + esc(title) + '</strong><p>' + esc(text) + '</p>' +
      (actionLabel ? '<button class="btn small" type="button" id="' + actionId + '">' + esc(actionLabel) + '</button>' : '') +
      '</div>';
  }

  function renderRequests() {
    var rows = filteredRequests();
    var f = state.reqFilters;
    var hasFilter = f.status || f.blood || f.gov || f.verified || f.q || f.urgent || f.pledged;
    $('requestsCount').textContent = rows.length + ' طلب' + (hasFilter ? ' مطابق للفلاتر' : '') +
      ' — إجمالي ' + state.requests.length + ' على المنصة.';

    if (!state.requests.length) {
      $('requestsBody').innerHTML = emptyBlock('مفيش طلبات لسه', 'أول ما حد ينشر طلب دم هيظهر هنا فورًا، وتقدر توثّقه أو تتابع المتبرعين.');
      return;
    }
    if (!rows.length) {
      $('requestsBody').innerHTML = emptyBlock('مفيش نتايج للفلتر ده', 'جرّب تشيل الفلاتر أو تغيّر الحالة.', 'مسح الفلاتر', 'clearFilters');
      var b = $('clearFilters');
      if (b) b.addEventListener('click', resetReqFilters);
      return;
    }

    var head = '<div class="tbl-head"><span>الحالة</span><span>المريض</span><span>الفصيلة</span>' +
      '<span>المحافظة</span><span>المستشفى</span><span>الجوال</span><span>تعهدات</span>' +
      '<span>التاريخ</span><span style="text-align:left">إجراءات</span></div>';

    var body = rows.map(function (r) {
      var phone = r.contact_phone
        ? '<span class="cell-phone">' + esc(r.contact_phone) + '</span>'
        : '<span class="cell-phone muted">—</span>';
      return '<div class="tbl-row" data-id="' + esc(r.id) + '">' +
        '<div class="cell-status" data-label="الحالة"><div style="display:flex;gap:4px;flex-wrap:wrap">' +
        statusBadge(r) + verifiedBadge(r) + (r.urgent ? '<span class="b red">عاجل</span>' : '') +
        (r.is_demo ? '<span class="b demo">تجريبي</span>' : '') + reportBadge(r) + '</div></div>' +
        '<div class="cell-name" data-label="المريض"><strong>' + esc(r.patient_name) + '</strong>' +
        '<small>' + ago(r.created_at) + (r.requester_email ? ' · ' + esc(r.requester_email) : '') + '</small></div>' +
        '<div data-label="الفصيلة"><span class="b blood">' + esc(r.blood_type) + '</span>' +
        '<small class="muted" style="display:block">' + esc(unitsLabel(r.units)) + '</small></div>' +
        '<div data-label="المحافظة">' + esc(r.gov) + '</div>' +
        '<div data-label="المستشفى" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(r.hospital) + '</div>' +
        '<div data-label="الجوال">' + phone + '</div>' +
        '<div data-label="تعهدات"><div style="display:flex;gap:8px;flex-wrap:wrap"><span class="b outline">' + num(r.pledges) + '</span>' + matchBadge(r) + '</div></div>' +
        '<div class="cell-date" data-label="التاريخ">' + fmtDate(r.created_at) + '</div>' +
        '<div class="row-actions">' +
        (canMod() ? '<button class="iconbtn ' + (r.verified ? 'no' : 'ok') + '" data-verify="' + esc(r.id) + '" title="' + (r.verified ? 'إلغاء التوثيق' : 'توثيق الطلب') + '">' +
        '<svg viewBox="0 0 24 24"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="' + (r.verified ? 'M9 15l6-6' : 'M9 12l2 2 4-4') + '"/></svg></button>' +
        '<button class="iconbtn" data-edit="' + esc(r.id) + '" title="تعديل بيانات الطلب">' +
        '<svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 00-3-3L5 17z"/><path d="M13.5 6.5l3 3"/></svg></button>' : '') +
        '<button class="iconbtn" data-pledges="' + esc(r.id) + '" title="المتبرعون">' +
        '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 20c.6-3.3 2.8-5 5.5-5s4.9 1.7 5.5 5"/><path d="M16 5.5a3 3 0 010 5.8"/></svg></button>' +
        (isAdmin() && r.verified && r.status === 'open' && state.matches[r.id] && state.matches[r.id].matches > 0 ?
          '<button class="iconbtn" data-queue="' + esc(r.id) + '" title="جهّز إشعارات المتبرعين المناسبين (من غير إرسال)">' +
          '<svg viewBox="0 0 24 24"><path d="M4 6h16v12H4z"/><path d="M4 7l8 6 8-6"/></svg></button>' : '') +
        '<button class="iconbtn" data-more="' + esc(r.id) + '" title="إجراءات تانية">' +
        '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/></svg></button>' +
        '</div></div>';
    }).join('');

    $('requestsBody').innerHTML = head + body;
  }

  function syncReqFilters() {
    $('fStatus').value = state.reqFilters.status;
    $('fBlood').value = state.reqFilters.blood;
    $('fGov').value = state.reqFilters.gov;
    $('fVerified').value = state.reqFilters.verified;
    $('fSearch').value = state.reqFilters.q;
  }
  function resetReqFilters() {
    state.reqFilters = { status: '', blood: '', gov: '', verified: '', q: '', urgent: '', pledged: '' };
    syncReqFilters();
    renderRequests();
  }
  $('fStatus').addEventListener('change', function (e) { state.reqFilters.status = e.target.value; renderRequests(); });
  $('fBlood').addEventListener('change', function (e) { state.reqFilters.blood = e.target.value; renderRequests(); });
  $('fGov').addEventListener('change', function (e) { state.reqFilters.gov = e.target.value; renderRequests(); });
  $('fVerified').addEventListener('change', function (e) { state.reqFilters.verified = e.target.value; renderRequests(); });
  var searchT;
  $('fSearch').addEventListener('input', function (e) {
    clearTimeout(searchT);
    var v = e.target.value;
    searchT = setTimeout(function () { state.reqFilters.q = v; renderRequests(); }, 120);
  });
  $('fReset').addEventListener('click', resetReqFilters);

  /* ---------- review queue ---------- */
  function renderReview() {
    var rows = state.requests.filter(function (r) { return !r.verified && effStatus(r) === 'open'; });
    $('reviewCount').textContent = rows.length
      ? rows.length + ' طلب مستني توثيق قبل ما يبان للناس بعلامة موثّق.'
      : 'مفيش طلبات مستنية مراجعة.';
    if (!rows.length) {
      $('reviewBody').innerHTML = emptyBlock('قايمة المراجعة فاضية', 'كل الطلبات المفتوحة اتوثّقت. أي طلب جديد هيظهر هنا أول ما ينشر.');
      return;
    }
    $('reviewBody').innerHTML = rows.map(function (r) {
      return '<article class="q-card" data-id="' + esc(r.id) + '">' +
        '<div class="q-top">' +
        '<span class="b blood">' + esc(r.blood_type) + '</span>' +
        (r.urgent ? '<span class="b red">عاجل</span>' : '') +
        (r.is_demo ? '<span class="b demo">تجريبي</span>' : '') +
        '<div class="grow"><strong>' + esc(r.patient_name) + '</strong> · ' + esc(r.hospital) + '</div>' +
        '<span class="muted small">' + ago(r.created_at) + '</span></div>' +
        '<p class="q-note">' + esc(r.note || 'مفيش ملاحظات') + ' — ' + esc(r.gov) +
        ' · <span class="cell-phone" style="display:inline">' + esc(r.contact_phone || 'مفيش رقم') + '</span></p>' +
        '<div class="q-actions">' +
        (canMod() ? '<button class="btn small primary" data-verify="' + esc(r.id) + '">توثيق الطلب</button>' : '') +
        (canMod() ? '<button class="btn small" data-edit="' + esc(r.id) + '">تعديل</button>' : '') +
        '<button class="btn small" data-pledges="' + esc(r.id) + '">المتبرعون (' + num(r.pledges) + ')</button>' +
        matchBadge(r) +
        (canMod() ? '<button class="btn small danger" data-status="cancelled" data-id="' + esc(r.id) + '">إلغاء الطلب</button>' : '') +
        '</div></article>';
    }).join('');
  }

  /* ---------- feedback ---------- */
  async function loadFeedback() {
    var res = await sb.rpc('admin_feedback', {});
    if (res.error) { $('fbBody').innerHTML = emptyBlock('مشكلة في التحميل', 'مقدرناش نجيب الاقتراحات: ' + esc(res.error.message || '')); return false; }
    state.feedback = res.data || [];
    state.loadedFeedback = true;
    renderFeedback();
    return true;
  }
  function updateFeedbackBadge() {
    var open = state.feedback.filter(function (x) { return !x.handled; }).length;
    $('navFeedback').hidden = open === 0;
    $('navFeedback').textContent = open;
  }
  function renderFeedback() {
    updateFeedbackBadge();
    var rows = state.feedback.filter(function (x) {
      if (state.fbFilter === 'no') return !x.handled;
      if (state.fbFilter === 'yes') return x.handled;
      return true;
    });
    $('fbCount').textContent = rows.length
      ? rows.length + ' رسالة.'
      : 'مفيش رسايل في القايمة دي.';
    if (!rows.length) {
      $('fbBody').innerHTML = emptyBlock('مفيش اقتراحات هنا', 'أي اقتراح أو مشكلة بتتبعت من صفحة الموقع بتظهر هنا.');
      return;
    }
    $('fbBody').innerHTML = rows.map(function (x) {
      return '<article class="q-card" data-id="' + esc(x.id) + '">' +
        '<div class="q-top">' +
        (x.handled ? '<span class="b green">اتراجعت</span>' : '<span class="b red">جديدة</span>') +
        '<div class="grow"><strong>' + esc(x.name || 'مجهول') + '</strong>' +
        (x.contact ? ' · <span class="cell-phone" style="display:inline">' + esc(x.contact) + '</span>' : '') + '</div>' +
        '<span class="muted small">' + ago(x.created_at) + '</span></div>' +
        '<p class="q-note">' + esc(x.message) + '</p>' +
        '<div class="q-actions">' +
        (canMod()
          ? (x.handled
            ? '<button class="btn small" data-fbmark="' + esc(x.id) + '" data-fbvalue="0">إرجاعها كجديدة</button>'
            : '<button class="btn small primary" data-fbmark="' + esc(x.id) + '" data-fbvalue="1">اتراجعت ✓</button>')
          : '') +
        '</div></article>';
    }).join('');
  }
  $('fbFilter').addEventListener('change', function () {
    state.fbFilter = $('fbFilter').value;
    renderFeedback();
  });
  $('fbBody').addEventListener('click', async function (e) {
    var t = e.target.closest('[data-fbmark]');
    if (!t || state.busy) return;
    state.busy = true;
    t.disabled = true;
    var res = await sb.rpc('admin_mark_feedback', { p_id: t.getAttribute('data-fbmark'), p_handled: t.getAttribute('data-fbvalue') === '1' });
    state.busy = false;
    if (res.error) { t.disabled = false; toast('مقدرناش نحدّث الحالة: ' + (res.error.message || ''), 'err'); return; }
    var row = state.feedback.find(function (x) { return x.id === t.getAttribute('data-fbmark'); });
    if (row) row.handled = t.getAttribute('data-fbvalue') === '1';
    toast('اتحدّثت', 'ok');
    renderFeedback();
  });

  /* ---------- people ---------- */
  function filteredPeople() {
    var f = state.peopleFilters;
    var q = (f.q || '').trim().toLowerCase();
    return state.people.filter(function (p) {
      if (f.role && p.role !== f.role) return false;
      if (q) {
        var hay = [p.full_name, p.phone, p.email, p.gov].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }
  function renderPeople() {
    var rows = filteredPeople();
    $('peopleCount').textContent = rows.length + ' حساب' + (rows.length !== state.people.length ? ' من ' + state.people.length : '');
    if (!state.people.length) {
      $('peopleBody').innerHTML = emptyBlock('مفيش حسابات لسه', 'أول ما حد يسجل دخول أو يتعهد بالتبرع هيظهر هنا.');
      return;
    }
    if (!rows.length) {
      $('peopleBody').innerHTML = emptyBlock('مفيش نتايج', 'جرّب تشيل فلتر الدور أو تغيّر كلمة البحث.');
      return;
    }
    var head = '<div class="tbl-head people-head"><span>الاسم</span><span>الدور</span><span>الجوال</span>' +
      '<span>المحافظة</span><span>الفصيلة</span><span>طلبات</span><span>تعهدات</span><span>انضم</span></div>';
    var body = rows.map(function (p) {
      return '<div class="tbl-row people-row">' +
        '<div class="cell-name" data-label="الاسم"><strong>' + esc(p.full_name || 'بدون اسم') + '</strong>' +
        (isAdmin() && p.blood_type ? ' <button class="iconbtn" data-donor="' + esc(p.user_id) + '" title="تعديل بيانات المتبرع" style="width:26px;height:26px;vertical-align:middle">' +
          '<svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 00-3-3L5 17z"/><path d="M13.5 6.5l3 3"/></svg></button>' : '') +
        '<small dir="ltr" style="text-align:right">' + esc(p.email || '') + '</small></div>' +
        '<div data-label="الدور"><span class="b ' + (p.role === 'admin' ? 'red' : p.role === 'moderator' ? 'amber' : p.role === 'viewer' ? 'blue' : p.role === 'donor' ? 'green' : 'outline') + '">' +
        esc(ROLE[p.role] || p.role || '—') + '</span></div>' +
        '<div data-label="الجوال"><span class="cell-phone">' + esc(p.phone || '—') + '</span></div>' +
        '<div data-label="المحافظة">' + esc(p.gov || '—') + '</div>' +
        '<div data-label="الفصيلة">' + (p.blood_type ? '<span class="b blood">' + esc(p.blood_type) + '</span>' +
          ' <button class="b ' + (p.available !== false ? 'green' : 'outline') + '" data-avail="' + esc(p.user_id) + ':' + (p.available !== false ? '0' : '1') + '" title="تغيير حالة الاتاحة" style="cursor:pointer">' + (p.available !== false ? 'متاح' : 'مش متاح') + '</button>' : '<span class="muted">—</span>') + '</div>' +
        '<div data-label="طلبات">' + num(p.requests) + '</div>' +
        '<div data-label="تعهدات">' + num(p.pledges) + '</div>' +
        '<div class="cell-date" data-label="انضم">' + fmtDate(p.created_at) + '</div>' +
        '</div>';
    }).join('');
    $('peopleBody').innerHTML = head + body;
  }
  $('pRole').addEventListener('change', function (e) { state.peopleFilters.role = e.target.value; renderPeople(); });
  var pT;
  $('pSearch').addEventListener('input', function (e) {
    clearTimeout(pT);
    var v = e.target.value;
    pT = setTimeout(function () { state.peopleFilters.q = v; renderPeople(); }, 120);
  });

  /* ---------- row clicks ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('button') : null;
    if (!t) return;
    if (t.dataset.verify) { e.preventDefault(); doVerify(t.dataset.verify); }
    else if (t.dataset.edit) { e.preventDefault(); openEditReq(t.dataset.edit); }
    else if (t.dataset.donor) { e.preventDefault(); openDonorEdit(t.dataset.donor); }
    else if (t.dataset.avail) { e.preventDefault(); var av = t.dataset.avail.split(':'); doAvail(av[0], av[1] === '1'); }
    else if (t.dataset.pledges) { e.preventDefault(); openPledges(t.dataset.pledges); }
    else if (t.dataset.queue) { e.preventDefault(); doQueue(t.dataset.queue); }
    else if (t.dataset.more) { e.preventDefault(); openActions(t.dataset.more); }
    else if (t.dataset.status) { e.preventDefault(); doStatus(t.dataset.id, t.dataset.status); }
  });

  async function doAvail(id, next) {
    var res = await sb.rpc('admin_set_donor_availability', { p_user: id, p_available: next });
    if (res.error) { toast('مقدرناش نغيّر حالة الاتاحة', 'err'); return; }
    state.people.forEach(function (p) { if (p.user_id === id) p.available = next; });
    renderPeople();
    toast(next ? 'المتبرع بقى متاح' : 'المتبرع بقى غير متاح', 'ok');
  }

  function findReq(id) {
    return state.requests.filter(function (r) { return r.id === id; })[0];
  }

  async function doQueue(id) {
    var r = findReq(id);
    if (!r) return;
    var m = state.matches[id] || { matches: 0 };
    var ok = await ask('تجهيز الإشعارات', 'هنجهّز ' + num(m.matches) + ' إشعار للمتبرعين المناسبين لطلب ' + r.patient_name + '. ده بيسجلهم في قايمة الانتظار بس، ومفيش إيميل بيتبعت دلوقتي.', 'جهّز');
    if (!ok) return;
    var res = await sb.rpc('admin_queue_matches', { p_request: id });
    if (res.error) { toast('مقدرناش نجهّز الإشعارات', 'err'); return; }
    toast('اتجهز ' + num(res.data) + ' إشعار (لسه ما اتبعتوش)', 'ok');
    await loadMatches();
    renderRequests();
  }

  async function doSendQueue() {
    var ok = await ask('إرسال الإيميلات', 'هيتبعت دلوقتي إيميل فعلي للمتبرعين المجهّزين على طلبات موثّقة ومفتوحة، بحد أقصى ٢٠ إيميل كل ٢٤ ساعة. متأكد؟', 'ابعت');
    if (!ok) return;
    var res = await sb.functions.invoke('send-notifications', { body: {} });
    if (res.error || !res.data) { toast('الإرسال فشل', 'err'); return; }
    if (res.data.error) { toast('الإرسال فشل: ' + res.data.error, 'err'); return; }
    toast('اتبعت ' + num(res.data.sent || 0) + ' إيميل' + (res.data.failed ? '، وفشل ' + num(res.data.failed) : ''), res.data.failed ? 'err' : 'ok');
    await loadMatches();
    renderRequests();
  }

  async function doVerify(id) {
    var r = findReq(id);
    if (!r) return;
    var next = !r.verified;
    r.verified = next;
    renderRequests(); renderReview(); renderPeek();
    var res = await sb.rpc('admin_verify_request', { p_id: id, p_verified: next });
    if (res.error) {
      r.verified = !next;
      renderRequests(); renderReview(); renderPeek();
      toast('مقدرناش نحدّث التوثيق', 'err');
      return;
    }
    toast(next ? 'تم توثيق الطلب' : 'اتلغى توثيق الطلب', next ? 'ok' : '');
    loadStats();
  }

  async function doStatus(id, status) {
    var r = findReq(id);
    if (!r) return;
    if (status === 'cancelled') {
      var ok = await ask('إلغاء الطلب؟', 'الطلب هيختفي من الموقع العام ومش هيتحسب في الطلبات المفتوحة.', 'إلغاء الطلب');
      if (!ok) return;
    }
    var prev = r.status;
    r.status = status;
    renderRequests(); renderReview(); renderPeek();
    var res = await sb.rpc('admin_set_request_status', { p_id: id, p_status: status });
    if (res.error) {
      r.status = prev;
      renderRequests(); renderReview(); renderPeek();
      toast('مقدرناش نغيّر حالة الطلب', 'err');
      return;
    }
    toast('الحالة بقت: ' + (STATUS[status] || status), 'ok');
    loadStats();
  }

  async function doDelete(id) {
    var r = findReq(id);
    if (!r) return;
    var ok = await ask('حذف الطلب نهائيًا؟', 'هيتشال هو وكل تعهدات المتبرعين عليه. مفيش رجوع بعد كده.', 'حذف نهائي');
    if (!ok) return;
    var res = await sb.rpc('admin_delete_request', { p_id: id });
    if (res.error) { toast('مقدرناش نحذف الطلب', 'err'); return; }
    state.requests = state.requests.filter(function (x) { return x.id !== id; });
    renderRequests(); renderReview(); renderPeek();
    toast('تم حذف الطلب', 'ok');
    loadStats();
  }

  /* ---------- actions dialog ---------- */
  function openActions(id) {
    var r = findReq(id);
    if (!r) return;
    var items = [];
    if (canMod()) items.push('<button class="btn" data-act="verify">' + (r.verified ? 'إلغاء التوثيق' : 'توثيق الطلب') + '</button>');
    if (canMod()) items.push('<button class="btn" data-act="edit">تعديل بيانات الطلب</button>');
    items.push('<button class="btn" data-act="pledges">عرض المتبرعين (' + num(r.pledges) + ')</button>');
    if (canMod() && effStatus(r) !== 'fulfilled') items.push('<button class="btn" data-act="fulfilled">تحديد كمكتمل</button>');
    if (canMod() && effStatus(r) !== 'open') items.push('<button class="btn" data-act="open">إعادة فتح الطلب</button>');
    if (canMod() && effStatus(r) !== 'cancelled') items.push('<button class="btn danger" data-act="cancelled">إلغاء الطلب</button>');
    if (isAdmin()) items.push('<button class="btn danger" data-act="delete">حذف الطلب نهائيًا</button>');

    $('actTitle').textContent = r.patient_name;
    $('actSub').innerHTML = '<span class="b blood">' + esc(r.blood_type) + '</span> ' + esc(r.hospital) +
      ' · ' + esc(r.gov) + ' · <span class="cell-phone" style="display:inline">' + esc(r.contact_phone || 'مفيش رقم') + '</span>';
    $('actBody').innerHTML = items.join('');
    $('actBody').querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-act');
        $('actionsDlg').close();
        if (act === 'verify') doVerify(id);
        else if (act === 'edit') openEditReq(id);
        else if (act === 'pledges') openPledges(id);
        else if (act === 'delete') doDelete(id);
        else doStatus(id, act);
      });
    });
    $('actionsDlg').showModal();
  }
  $('actClose').addEventListener('click', function () { $('actionsDlg').close(); });

  /* ---------- pledges ---------- */
  async function openPledges(id) {
    var r = findReq(id);
    $('pledgesSub').textContent = r ? (r.patient_name + ' · ' + r.hospital + ' · ' + r.blood_type) : '';
    $('pledgesBody').innerHTML = '<div class="sk sk-block"></div><div class="sk sk-block"></div>';
    $('pledgesDlg').showModal();
    var res = await sb.rpc('admin_request_pledges', { p_request: id });
    if (res.error) {
      $('pledgesBody').innerHTML = '<p class="muted small">مقدرناش نجيب المتبرعين.</p>';
      return;
    }
    var rows = Array.isArray(res.data) ? res.data : [];
    if (!rows.length) {
      $('pledgesBody').innerHTML = emptyBlock('لسه مفيش متبرعين', 'أول ما حد يضغط «أقدر أتبرع» على الطلب ده هيظهر هنا برقمه.');
      return;
    }
    $('pledgesBody').innerHTML = rows.map(function (p) {
      var badge = p.status === 'donated' ? 'b green' : p.status === 'cancelled' ? 'b' : 'b amber';
      return '<div class="pledge-row">' +
        '<div class="grow"><strong>' + esc(p.donor_name || 'بدون اسم') + '</strong>' +
        '<small><span class="cell-phone" style="display:inline">' + esc(p.donor_phone || '') + '</span>' +
        (p.donor_gov ? ' · ' + esc(p.donor_gov) : '') + ' · ' + ago(p.created_at) + '</small></div>' +
        '<span class="' + badge + '">' + esc(PLEDGE[p.status] || p.status) + '</span>' +
        (p.donor_phone ? '<a class="btn tiny" href="' + waLink(p.donor_phone, 'السلام عليكم، بخصوص طلب الدم على دم مصر.') + '" target="_blank" rel="noopener">واتساب</a>' : '') +
        (canMod() && p.status !== 'donated' ? '<button class="btn tiny" data-pledge="' + esc(p.response_id) + '" data-pstatus="donated">تبرّع</button>' : '') +
        '</div>';
    }).join('');
  }
  $('closePledges').addEventListener('click', function () { $('pledgesDlg').close(); });
  document.addEventListener('click', async function (e) {
    var t = e.target.closest ? e.target.closest('button[data-pledge]') : null;
    if (!t) return;
    t.disabled = true;
    var res = await sb.rpc('admin_set_pledge_status', { p_id: t.getAttribute('data-pledge'), p_status: t.getAttribute('data-pstatus') });
    if (res.error) { t.disabled = false; toast('مقدرناش نحدّث التعهد', 'err'); return; }
    toast('تم تسجيل التبرع', 'ok');
    loadRequests(); loadStats();
    $('pledgesDlg').close();
  });

  /* ---------- edit request ---------- */
  var editSelectsFilled = false;
  function fillEditSelects() {
    if (editSelectsFilled) return;
    editSelectsFilled = true;
    var bf = $('editReqForm').blood_type;
    BLOODS.forEach(function (v) { bf.insertAdjacentHTML('beforeend', '<option value="' + esc(v) + '">' + esc(v) + '</option>'); });
    var gf = $('editReqForm').gov;
    GOVS.forEach(function (v) { gf.insertAdjacentHTML('beforeend', '<option value="' + esc(v) + '">' + esc(v) + '</option>'); });
    var df = $('donorForm');
    BLOODS.forEach(function (v) { df.blood_type.insertAdjacentHTML('beforeend', '<option value="' + esc(v) + '">' + esc(v) + '</option>'); });
    GOVS.forEach(function (v) { df.gov.insertAdjacentHTML('beforeend', '<option value="' + esc(v) + '">' + esc(v) + '</option>'); });
  }
  function openEditReq(id) {
    var r = findReq(id);
    if (!r) return;
    fillEditSelects();
    var f = $('editReqForm');
    f.req_id.value = r.id;
    f.patient_name.value = r.patient_name || '';
    f.blood_type.value = r.blood_type || '';
    f.gov.value = r.gov || '';
    f.hospital.value = r.hospital || '';
    f.units.value = r.units || 1;
    f.contact_phone.value = r.contact_phone || '';
    f.note.value = r.note || '';
    f.urgent.checked = !!r.urgent;
    $('editReqDlg').showModal();
  }
  $('editReqClose').addEventListener('click', function () { $('editReqDlg').close(); });
  $('editReqForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var f = e.target;
    var id = f.req_id.value;
    var btn = f.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'بيحفظ…';
    var res = await sb.rpc('admin_update_request', {
      p_id: id,
      p_patient_name: f.patient_name.value,
      p_blood_type: f.blood_type.value,
      p_gov: f.gov.value,
      p_hospital: f.hospital.value,
      p_note: f.note.value,
      p_contact_phone: f.contact_phone.value,
      p_urgent: f.urgent.checked,
      p_units: Number(f.units.value) || 1
    });
    btn.disabled = false; btn.textContent = 'احفظ التعديل';
    if (res.error) { toast('مقدرناش نحفظ التعديل — اتأكد من البيانات', 'err'); return; }
    var r = findReq(id);
    if (r) {
      r.patient_name = f.patient_name.value.trim();
      r.blood_type = f.blood_type.value;
      r.gov = f.gov.value;
      r.hospital = f.hospital.value.trim();
      r.note = f.note.value.trim() || null;
      r.contact_phone = f.contact_phone.value.trim() || null;
      r.urgent = f.urgent.checked;
      r.units = Number(f.units.value) || 1;
    }
    $('editReqDlg').close();
    renderRequests(); renderReview(); renderPeek();
    toast('تم حفظ التعديل', 'ok');
  });

  /* ---------- edit donor (admin only) ---------- */
  function openDonorEdit(userId) {
    if (!isAdmin()) return;
    var p = state.people.filter(function (x) { return x.user_id === userId; })[0];
    if (!p) return;
    fillEditSelects();
    var f = $('donorForm');
    f.user_id.value = p.user_id;
    f.full_name.value = p.full_name || '';
    f.phone.value = p.phone || '';
    f.gov.value = p.gov || '';
    f.city.value = p.city || '';
    f.blood_type.value = p.blood_type || '';
    f.last_donation.value = p.last_donation || '';
    f.available.checked = p.available !== false;
    f.dataset.anon = p.email ? '' : '1';
    $('donorSub').textContent = p.email || 'متبرع بدون حساب';
    $('donorDlg').showModal();
  }
  $('donorClose').addEventListener('click', function () { $('donorDlg').close(); });
  $('donorForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var f = e.target;
    var btn = f.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'بيحفظ…';
    var anon = f.dataset.anon === '1';
    var res = anon
      ? await sb.rpc('admin_update_donor_anon', {
      p_id: f.user_id.value,
      p_full_name: f.full_name.value,
      p_phone: f.phone.value || '',
      p_gov: f.gov.value,
      p_city: f.city.value,
      p_blood_type: f.blood_type.value,
      p_available: f.available.checked,
      p_last_donation: f.last_donation.value || null
    })
      : await sb.rpc('admin_update_donor', {
      p_user_id: f.user_id.value,
      p_full_name: f.full_name.value,
      p_phone: f.phone.value,
      p_gov: f.gov.value,
      p_city: f.city.value,
      p_blood_type: f.blood_type.value,
      p_available: f.available.checked,
      p_last_donation: f.last_donation.value || null
    });
    btn.disabled = false; btn.textContent = 'احفظ التعديل';
    if (res.error) { toast('مقدرناش نحفظ بيانات المتبرع', 'err'); return; }
    $('donorDlg').close();
    await loadPeople();
    toast('تم حفظ بيانات المتبرع', 'ok');
  });

  /* ---------- staff management (admin only) ---------- */
  async function loadStaff() {
    if (!isAdmin()) { $('staffPanel').hidden = true; return; }
    $('staffPanel').hidden = false;
    $('staffBody').innerHTML = skeletonRows(1);
    var res = await sb.rpc('admin_users');
    if (res.error) { $('staffBody').innerHTML = emptyInline('مقدرناش نجيب فريق الإدارة'); return; }
    var rows = Array.isArray(res.data) ? res.data : [];
    var head = '<div class="tbl-head staff-head"><span>الاسم</span><span>الإيميل</span><span>الدور</span><span>آخر دخول</span><span style="text-align:left">إجراءات</span></div>';
    $('staffBody').innerHTML = head + rows.map(function (u) {
      var isSelf = state.me && u.user_id === state.me.id;
      return '<div class="tbl-row staff-row">' +
        '<div class="cell-name" data-label="الاسم"><strong>' + esc(u.full_name || 'بدون اسم') + '</strong>' + (isSelf ? ' <span class="b outline">انت</span>' : '') + '</div>' +
        '<div data-label="الإيميل"><small dir="ltr">' + esc(u.email || '') + '</small></div>' +
        '<div data-label="الدور">' +
          (isSelf
            ? '<span class="b red">' + esc(ROLE[u.role] || u.role) + '</span>'
            : '<select class="staff-role" data-user="' + esc(u.user_id) + '">' +
              STAFF_ROLES.map(function (k) { return '<option value="' + k + '"' + (u.role === k ? ' selected' : '') + '>' + esc(ROLE[k]) + '</option>'; }).join('') +
              '</select>') +
        '</div>' +
        '<div class="cell-date" data-label="آخر دخول">' + (u.last_sign_in_at ? fmtDate(u.last_sign_in_at) : 'لسه') + '</div>' +
        '<div class="row-actions">' +
          (isSelf ? '' : '<button class="iconbtn no" data-remove-user="' + esc(u.user_id) + '" data-name="' + esc(u.full_name || u.email || '') + '" title="إزالة الحساب">' +
            '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m-9 0l1 13h8l1-13"/></svg></button>') +
        '</div></div>';
    }).join('');
  }
  document.addEventListener('change', async function (e) {
    var sel = e.target.closest ? e.target.closest('select.staff-role') : null;
    if (!sel) return;
    var res = await sb.rpc('admin_set_role', { p_user_id: sel.getAttribute('data-user'), p_role: sel.value });
    if (res.error) { toast('مقدرناش نغيّر الدور', 'err'); loadStaff(); return; }
    toast('الدور اتغيّر', 'ok');
    loadStaff();
  });
  document.addEventListener('click', async function (e) {
    var t = e.target.closest ? e.target.closest('button[data-remove-user]') : null;
    if (!t) return;
    var ok = await ask('إزالة الحساب؟', 'هيتشال حساب ' + (t.getAttribute('data-name') || '') + ' نهائيًا ومش هيقدر يدخل اللوحة تاني.', 'إزالة');
    if (!ok) return;
    var res = await sb.rpc('admin_remove_user', { p_user_id: t.getAttribute('data-remove-user') });
    if (res.error) { toast('مقدرناش نشيل الحساب', 'err'); return; }
    toast('الحساب اتشال', 'ok');
    loadStaff();
  });
  $('inviteBtn').addEventListener('click', function () { $('inviteDlg').showModal(); });
  $('inviteClose').addEventListener('click', function () { $('inviteDlg').close(); });
  $('inviteForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var f = e.target;
    var btn = f.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'بيضيف…';
    var res = await sb.rpc('admin_invite_user', {
      p_email: f.email.value,
      p_full_name: f.full_name.value,
      p_role: f.role.value
    });
    btn.disabled = false; btn.textContent = 'أضف الحساب';
    if (res.error) {
      var msg = /email exists/i.test(res.error.message || '') ? 'الإيميل ده مسجل قبل كده' : 'مقدرناش نضيف الحساب — اتأكد من الإيميل';
      toast(msg, 'err');
      return;
    }
    $('inviteDlg').close();
    f.reset();
    toast('الحساب اتعمل. الشخص يدخل /admin بالإيميل ويطلب لينك دخول', 'ok');
    loadStaff();
    state.loadedPeople = false;
  });

  /* ---------- misc wiring ---------- */
  $('refreshBtn').addEventListener('click', async function () {
    var b = $('refreshBtn');
    b.disabled = true;
    await refreshAll();
    b.disabled = false;
    toast('تم التحديث', 'ok');
  });
  $('bannerRetry').addEventListener('click', refreshAll);
  $('logoutBtn').addEventListener('click', function () { sb.auth.signOut(); });

  sb.auth.onAuthStateChange(function (ev) {
    if (ev === 'SIGNED_OUT') { state.me = null; gateLogin(); }
    else if (ev === 'SIGNED_IN' && !state.me) { boot(); }
  });

  boot();
})();
