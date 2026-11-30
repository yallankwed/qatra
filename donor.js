// قطره: تسجيل المتبرع بدون حساب + اللينك الشخصي (بتعتمد على sb و toast و GOVS و CITIES)
(function () {
  if (typeof sb === 'undefined' || !sb) return;
  var BLOODS = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
  var LS_KEY = 'qatra_donor_token';
  var CONSENT_TEXT = 'أوافق إن رقم تليفوني يظهر للمحتاجين اللي بحاول أساعدهم عشان يقدروا يتواصلوا معايا. أقدر أسحب الموافقة دي في أي وقت، ومن غيرها رقمي مش بيظهر لأي حد.';

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function opts(arr, sel) { return arr.map(function (v) { return '<option' + (v === sel ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join(''); }
  function cityOpts(gov, sel) {
    var list = (typeof CITIES !== 'undefined' && CITIES[gov]) || [];
    return '<option value="">اختار</option>' + opts(list, sel || '');
  }
  function savedToken() { try { return localStorage.getItem(LS_KEY) || ''; } catch (e) { return ''; } }
  function saveToken(t) { try { localStorage.setItem(LS_KEY, t); } catch (e) {} }
  function donorLink(t) { return location.origin + location.pathname + '#donor=' + t; }

  var top = document.querySelector('.top-actions');
  if (!top) return;
  var btn = document.createElement('button');
  btn.className = 'btn ghost'; btn.type = 'button'; btn.id = 'donorBtn'; btn.textContent = 'كن متبرع';
  top.insertBefore(btn, top.firstChild);

  /* ---- تسجيل جديد ---- */
  var reg = document.createElement('dialog');
  reg.id = 'donorDlg'; reg.className = 'sheet';
  reg.innerHTML =
    '<form method="dialog" id="donorForm">' +
    '<h2>سجّل كمتبرع</h2>' +
    '<p class="hint">مفيش حساب ولا إيميل: سجّل بياناتك وهنرشحك للطلبات المناسبة لفصيلتك ومحافظتك. رقمك مش بيظهر لأي حد من غير موافقتك.</p>' +
    '<div class="grid2">' +
    '<label><span>الاسم</span><input name="name" required maxlength="80" /></label>' +
    '<label><span>رقم الموبايل</span><input name="phone" required inputmode="tel" placeholder="01xxxxxxxxx" maxlength="11" /></label>' +
    '<label><span>فصيلة الدم</span><select name="blood" required><option value="">اختار</option>' + opts(BLOODS) + '</select></label>' +
    '<label><span>المحافظة</span><select name="gov" required><option value="">اختار</option>' + opts(GOVS) + '</select></label>' +
    '<label><span>المدينة / المنطقة</span><select name="city" disabled><option value="">اختار المحافظة الأول</option></select></label>' +
    '<label><span>آخر مرة اتبرعت (لو فاكر)</span><input name="last" type="date" /></label>' +
    '</div>' +
    '<label class="check"><input name="available" type="checkbox" checked /> متاح للتبرع دلوقتي</label>' +
    '<label class="check"><input name="consent" type="checkbox" /> ' + esc(CONSENT_TEXT) + '</label>' +
    '<p class="hint">بنراعي مرور ٩٠ يوم من آخر تبرع قبل ما نرشحك لأي طلب.</p>' +
    '<div class="actions"><button class="btn primary" type="submit">سجّل</button>' +
    '<button class="btn ghost" type="button" id="closeDonor">إلغاء</button></div>' +
    '<div id="donorResult" class="result" hidden></div>' +
    '</form>' +
    '<div id="donorDone" hidden>' +
    '<h2>اتسجلت ✓</h2>' +
    '<p class="hint">ده اللينك الشخصي بتاعك. احفظه كويس (اعمله Bookmark أو ابعته لنفسك): منه تقدر تغيّر حالة اتاحتك أو تسحب موافقتك في أي وقت.</p>' +
    '<p class="linkbox" id="donorLink" dir="ltr"></p>' +
    '<div class="actions"><button class="btn primary" type="button" id="copyDonorLink">انسخ اللينك</button>' +
    '<button class="btn ghost" type="button" id="openMyDonor">افتح صفحتي</button></div>' +
    '<div id="copyResult" class="result" hidden></div>' +
    '</div>';
  document.body.appendChild(reg);

  var regForm = $('donorForm'), regDone = $('donorDone'), regResult = $('donorResult');
  $('closeDonor').addEventListener('click', function () { reg.close(); });
  regForm.gov.addEventListener('change', function () {
    regForm.city.innerHTML = cityOpts(regForm.gov.value);
    regForm.city.disabled = !regForm.gov.value;
  });

  /* ---- صفحتي (باللينك الشخصي) ---- */
  var me = document.createElement('dialog');
  me.id = 'donorMeDlg'; me.className = 'sheet';
  me.innerHTML =
    '<form method="dialog" id="donorMeForm">' +
    '<h2>صفحتي كمتبرع</h2>' +
    '<p class="hint" id="meSummary"></p>' +
    '<label class="check"><input name="available" type="checkbox" /> متاح للتبرع دلوقتي</label>' +
    '<label class="check"><input name="consent" type="checkbox" /> ' + esc(CONSENT_TEXT) + '</label>' +
    '<div class="grid2">' +
    '<label><span>المدينة / المنطقة</span><select name="city"></select></label>' +
    '<label><span>آخر مرة اتبرعت</span><input name="last" type="date" /></label>' +
    '</div>' +
    '<p class="hint">لتغيير الاسم أو رقم الموبايل ابعتلنا من صفحة <a href="feedback.html">اقتراح أو مشكلة</a>.</p>' +
    '<div class="actions"><button class="btn primary" type="submit">احفظ</button>' +
    '<button class="btn ghost" type="button" id="closeMe">قفل</button></div>' +
    '<div id="meResult" class="result" hidden></div>' +
    '</form>';
  document.body.appendChild(me);
  var meForm = $('donorMeForm'), meResult = $('meResult');
  $('closeMe').addEventListener('click', function () { me.close(); });
  var meToken = '';

  async function openMe(token) {
    meToken = token;
    meResult.hidden = true;
    $('meSummary').textContent = 'بنحمل بياناتك...';
    me.showModal();
    var res = await sb.rpc('donor_by_token', { p_token: token });
    var d = res.data && res.data[0];
    if (res.error || !d) {
      $('meSummary').textContent = 'اللينك ده مش شغال أو اتلغى. لو ده لينكك، ابعتلنا من صفحة «اقتراح أو مشكلة» في فوتر الموقع.';
      meForm.querySelector('button[type=submit]').disabled = true;
      return;
    }
    meForm.querySelector('button[type=submit]').disabled = false;
    $('meSummary').textContent = d.full_name + ' — ' + d.blood_type + ' — ' + d.gov + ' — ' + d.phone;
    meForm.available.checked = !!d.available;
    meForm.consent.checked = !!d.phone_public_consent;
    meForm.city.innerHTML = cityOpts(d.gov, d.city || '');
    meForm.last.value = d.last_donation || '';
  }

  meForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    var res = await sb.rpc('update_donor_by_token', {
      p_token: meToken,
      p_available: meForm.available.checked,
      p_consent: meForm.consent.checked,
      p_city: meForm.city.value || null,
      p_last: meForm.last.value || null
    });
    meResult.hidden = false;
    meResult.textContent = res.error ? 'مقدرناش نحفظ. جرّب تاني.' : 'اتحفظ ✓';
    if (!res.error) setTimeout(function () { if (me.open) me.close(); }, 1200);
  });

  regForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    var f = new FormData(regForm);
    var phone = String(f.get('phone') || '').trim();
    if (!/^01[0-9]{9}$/.test(phone)) { regResult.hidden = false; regResult.textContent = 'رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 01.'; return; }
    var res = await sb.rpc('register_donor', {
      p_name: String(f.get('name') || '').trim(),
      p_phone: phone,
      p_blood: String(f.get('blood')),
      p_gov: String(f.get('gov')),
      p_city: String(f.get('city') || '') || null,
      p_last: f.get('last') ? String(f.get('last')) : null,
      p_consent: f.get('consent') === 'on'
    });
    if (res.error) {
      regResult.hidden = false;
      regResult.textContent = /already registered/.test(res.error.message || '')
        ? 'الرقم ده متسجل قبل كده. لو ده رقمك وانت ضيّعت اللينك الشخصي، ابعتلنا من صفحة «اقتراح أو مشكلة» في فوتر الموقع.'
        : 'مقدرناش نسجل. راجع الحقول وجرّب تاني.';
      return;
    }
    var token = res.data;
    saveToken(token);
    regForm.hidden = true;
    regDone.hidden = false;
    $('donorLink').textContent = donorLink(token);
    $('copyDonorLink').onclick = async function () {
      var ok = false;
      try { await navigator.clipboard.writeText(donorLink(token)); ok = true; } catch (e2) {}
      var cr = $('copyResult'); cr.hidden = false;
      cr.textContent = ok ? 'اتنسخ ✓ احفظه في مكان أمين.' : 'مقدرناش ننسخ تلقائي — ظلل اللينك وانسخه بنفسك.';
    };
    $('openMyDonor').onclick = function () { reg.close(); openMe(token); };
  });

  btn.addEventListener('click', function () {
    var t = savedToken();
    if (t) { openMe(t); return; }
    regForm.hidden = false; regDone.hidden = true; regResult.hidden = true;
    reg.showModal();
  });

  // فتح باللينك الشخصي #donor=TOKEN
  var m = location.hash.match(/#donor=([0-9a-fA-F-]{36})/);
  if (m) { saveToken(m[1]); openMe(m[1]); }
})();
