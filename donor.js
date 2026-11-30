// دم مصر: صفحة المتبرع (المرحلة ٢). بتعتمد على sb و session و toast و GOVS من app.js
(function () {
  if (typeof sb === 'undefined' || !sb) return;
  var BLOODS = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
  var top = document.querySelector('.top-actions');
  if (!top) return;

  var btn = document.createElement('button');
  btn.className = 'btn ghost';
  btn.type = 'button';
  btn.id = 'donorBtn';
  btn.textContent = 'كن متبرع';
  top.insertBefore(btn, top.firstChild);

  var dlg = document.createElement('dialog');
  dlg.id = 'donorDlg';
  dlg.className = 'sheet';
  dlg.innerHTML =
    '<form method="dialog" id="donorForm">' +
    '<h2>ملف المتبرع</h2>' +
    '<p class="hint">لما يظهر طلب مناسب لفصيلتك وفي محافظتك هنبعتلك إيميل. رقمك مش بيظهر لأي حد غير صاحب الطلب بعد ما تضغط «أقدر أتبرع».</p>' +
    '<div class="grid2">' +
    '<label><span>الاسم</span><input name="name" required maxlength="80" /></label>' +
    '<label><span>فصيلة الدم</span><select name="blood" required><option value="">اختار</option>' +
    BLOODS.map(function (b) { return '<option>' + b + '</option>'; }).join('') + '</select></label>' +
    '<label><span>المحافظة</span><select name="gov" required><option value="">اختار</option>' +
    GOVS.map(function (g) { return '<option>' + g + '</option>'; }).join('') + '</select></label>' +
    '<label><span>آخر مرة اتبرعت (لو فاكر)</span><input name="last" type="date" /></label>' +
    '</div>' +
    '<label class="check"><input name="available" type="checkbox" checked /> متاح للتبرع دلوقتي</label>' +
    '<p class="hint">بنراعي مرور ٩٠ يوم من آخر تبرع قبل ما نرشحك لأي طلب.</p>' +
    '<div class="actions"><button class="btn primary" type="submit">احفظ</button>' +
    '<button class="btn ghost" type="button" id="closeDonor">إلغاء</button></div>' +
    '<div id="donorResult" class="result" hidden></div>' +
    '</form>';
  document.body.appendChild(dlg);

  var form = dlg.querySelector('#donorForm');
  var result = dlg.querySelector('#donorResult');
  dlg.querySelector('#closeDonor').addEventListener('click', function () { dlg.close(); });

  btn.addEventListener('click', async function () {
    if (!session) { toast('سجّل دخول الأول'); var a = document.getElementById('authDlg'); if (a) a.showModal(); return; }
    result.hidden = true;
    form.reset();
    var res = await sb.rpc('my_donor');
    var d = res.data && res.data[0];
    if (d) {
      form.blood.value = d.blood_type;
      form.gov.value = d.gov;
      form.available.checked = !!d.available;
      form.last.value = d.last_donation || '';
    }
    dlg.showModal();
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var f = new FormData(form);
    var res = await sb.rpc('save_my_donor', {
      p_name: String(f.get('name') || '').trim(),
      p_blood: String(f.get('blood')),
      p_gov: String(f.get('gov')),
      p_available: f.get('available') === 'on',
      p_last: f.get('last') ? String(f.get('last')) : null
    });
    result.hidden = false;
    if (res.error) { result.textContent = 'مقدرناش نحفظ البيانات. راجع الحقول وجرّب تاني.'; return; }
    result.textContent = 'اتحفظ. هنرشحك للطلبات المناسبة لفصيلتك ومحافظتك.';
    setTimeout(function () { if (dlg.open) dlg.close(); }, 1400);
  });
})();
