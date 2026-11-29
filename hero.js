/* Qatra hero: "رحلة القطرة" scroll scene (canvas 2D, no libraries) */
(function () {
  'use strict';
  var sec = document.getElementById('journey');
  if (!sec) return;
  var stage = sec.querySelector('.j-stage');
  var cv = sec.querySelector('canvas');
  var ctx = cv.getContext('2d');
  var caps = [].slice.call(sec.querySelectorAll('.j-cap'));
  var dots = [].slice.call(sec.querySelectorAll('.j-dot'));
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var weak = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
  if (reduced) sec.classList.add('is-static');

  var W = 0, H = 0, dpr = 1, layers = [], stars = [];
  var target = reduced ? 0.97 : 0, cur = target, raf = 0, visible = true, idleT = 0;

  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function smooth(x) { x = clamp(x); return x * x * (3 - 2 * x); }

  function build() {
    var r = rng(11);
    var cfg = [
      { s: 0.7, hmin: 0.16, hmax: 0.32, col: '#eadfda', win: 0, w: [48, 92] },
      { s: 1.0, hmin: 0.2, hmax: 0.4, col: '#dccfc9', win: 0.22, w: [44, 82] },
      { s: 1.3, hmin: 0.24, hmax: 0.46, col: '#cbbcb5', win: 0.38, w: [40, 76] }
    ];
    layers = cfg.map(function (c) {
      var b = [], x = -16;
      while (x < W + 16) {
        var w = c.w[0] + r() * (c.w[1] - c.w[0]);
        var h = (c.hmin + r() * (c.hmax - c.hmin)) * H;
        var wins = [];
        if (c.win) {
          var cols = Math.floor((w - 12) / 14), rows = Math.floor((h - 16) / 18);
          for (var i = 0; i < cols; i++) for (var j = 0; j < rows; j++) if (r() < c.win) wins.push([6 + i * 14, 10 + j * 18, r() < 0.12 ? 1 : 0]);
        }
        b.push({ x: x, w: w, h: h, wins: wins });
        x += w + r() * 6;
      }
      return { c: c, b: b };
    });
    stars = [];
    for (var k = 0; k < 70; k++) stars.push([r() * W, r() * H * 0.8, r() * 1.3 + 0.3, r() * 6.28]);
  }

  function resize() {
    W = stage.clientWidth; H = stage.clientHeight;
    dpr = weak ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    build();
    target = reduced ? 0.97 : progress();
    cur = target;
    req();
  }

  function progress() {
    var total = sec.offsetHeight - stage.offsetHeight;
    if (total <= 0) return 0;
    var top = sec.getBoundingClientRect().top - (parseFloat(getComputedStyle(stage).top) || 0);
    return clamp(-top / total);
  }

  function dropPath(x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - 1.7 * r);
    ctx.bezierCurveTo(x + 0.5 * r, y - 0.9 * r, x + r, y - 0.3 * r, x + r, y + 0.35 * r);
    ctx.arc(x, y + 0.35 * r, r, 0, Math.PI, false);
    ctx.bezierCurveTo(x - r, y - 0.3 * r, x - 0.5 * r, y - 0.9 * r, x, y - 1.7 * r);
    ctx.closePath();
  }
  function drop(x, y, r, a, trail) {
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha *= a;
    if (trail > 0) {
      var g = ctx.createLinearGradient(0, y - 1.7 * r - trail, 0, y - 1.7 * r);
      g.addColorStop(0, 'rgba(179,38,30,0)'); g.addColorStop(1, 'rgba(179,38,30,.35)');
      ctx.fillStyle = g; ctx.fillRect(x - 1.5, y - 1.7 * r - trail, 3, trail);
    }
    if (!weak) { ctx.shadowColor = 'rgba(179,38,30,.35)'; ctx.shadowBlur = r * 1.6; }
    dropPath(x, y, r);
    var rg = ctx.createRadialGradient(x - r * 0.35, y - r * 0.1, r * 0.1, x, y + 0.2 * r, r * 1.5);
    rg.addColorStop(0, '#ff7a73'); rg.addColorStop(0.45, '#d8352d'); rg.addColorStop(1, '#8c1d18');
    ctx.fillStyle = rg; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.ellipse(x - r * 0.38, y + 0.05 * r, r * 0.13, r * 0.28, 0.4, 0, 6.3); ctx.fill();
    ctx.restore();
  }

  function rrect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function hospital(p) {
    var e = smooth((p - 0.42) / 0.3);
    var hw = Math.min(W * 0.78, 360), hh = H * 0.56;
    var top = H * (1.15 - 0.78 * e), x = (W - hw) / 2;
    ctx.fillStyle = '#fffdfc'; rrect(x, top, hw, hh + 40, 10); ctx.fill(); ctx.strokeStyle = '#d9cdc7'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#e9e3e0'; ctx.fillRect(x + 1, top + 1, hw - 2, 9);
    var cols = 5, rows = 4, gx = hw / (cols + 1), gy = (hh - 90) / rows;
    for (var i = 0; i < cols; i++) for (var j = 0; j < rows; j++) {
      var on = ((i * 7 + j * 3) % 5) !== 0;
      ctx.fillStyle = on ? '#f6d9d6' : '#efe7e3';
      ctx.fillRect(x + gx * (i + 1) - 9, top + 38 + j * gy, 18, 22);
    }
    var cx = W / 2, cy = top + 18;
    ctx.fillStyle = '#fffdfc'; ctx.beginPath(); ctx.arc(cx, cy, 16, 0, 6.3); ctx.fill(); ctx.strokeStyle = '#d9cdc7'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#b3261e'; ctx.fillRect(cx - 3.5, cy - 10, 7, 20); ctx.fillRect(cx - 10, cy - 3.5, 20, 7);
    var dy = top + hh - 34;
    ctx.fillStyle = '#b3261e'; rrect(cx - 18, dy, 36, 50, 6); ctx.fill();
    return { x: cx, y: dy + 10 };
  }

  function interior(p, t) {
    var ia = smooth((p - 0.8) / 0.07);
    if (ia <= 0) return;
    ctx.save(); ctx.globalAlpha = ia;
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#f6f1ee'); g.addColorStop(1, '#f6f1ee');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var bw = Math.min(W * 0.46, 190), bh = bw * 1.35, bx = (W - bw) / 2, by = H * 0.5 - bh / 2;
    var f = clamp((p - 0.88) / 0.1);
    // hanger + tube
    ctx.strokeStyle = 'rgba(92,85,87,.55)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(W / 2, by - 34); ctx.lineTo(W / 2, by - 6); ctx.stroke();
    ctx.fillStyle = '#b3261e'; rrect(W / 2 - 12, by - 14, 24, 14, 5); ctx.fill();
    ctx.beginPath(); ctx.moveTo(W / 2, by + bh); ctx.lineTo(W / 2, by + bh + 36); ctx.stroke();
    // bag
    ctx.save(); rrect(bx, by, bw, bh, bw * 0.2); ctx.clip();
    ctx.fillStyle = 'rgba(255,253,252,.9)'; ctx.fillRect(bx, by, bw, bh);
    var lvl = by + bh - (bh - 8) * f;
    ctx.beginPath(); ctx.moveTo(bx, by + bh);
    for (var x = 0; x <= bw; x += 6) ctx.lineTo(bx + x, lvl + (f > 0 && f < 1 ? Math.sin(x * 0.07 + t * 3) * 3 : 0));
    ctx.lineTo(bx + bw, by + bh); ctx.closePath();
    var rg = ctx.createLinearGradient(0, lvl, 0, by + bh);
    rg.addColorStop(0, '#e0443b'); rg.addColorStop(1, '#8c1d18');
    ctx.fillStyle = rg; ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#5c5557'; ctx.lineWidth = 3; rrect(bx, by, bw, bh, bw * 0.2); ctx.stroke();
    // falling drop into the bag
    var q = clamp((p - 0.82) / 0.08);
    if (q > 0 && q < 1) drop(W / 2, H * 0.1 + (by - 4 - H * 0.1) * q * q, 9, 1 - q * 0.3, 18);
    // done badge
    var bd = smooth((f - 0.93) / 0.07);
    if (bd > 0) {
      var s = 0.6 + 0.4 * bd, bxc = bx + bw - 4, byc = by + 8;
      ctx.save(); ctx.translate(bxc, byc); ctx.scale(s, s); ctx.globalAlpha = ia * bd;
      ctx.fillStyle = '#1f7a4d'; ctx.beginPath(); ctx.arc(0, 0, 24, 0, 6.3); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-10, 1); ctx.lineTo(-3, 8); ctx.lineTo(11, -8); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function draw(p, t) {
    ctx.clearRect(0, 0, W, H);
    // stars
    var sa = 1 - smooth((p - 0.4) / 0.3);
    if (sa > 0) {
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i], tw = weak || reduced ? 0.7 : 0.55 + 0.45 * Math.sin(t * 1.6 + s[3]);
        ctx.fillStyle = 'rgba(179,38,30,' + (0.35 * sa * tw).toFixed(3) + ')';
        ctx.fillRect(s[0], s[1] - p * H * 0.12, s[2], s[2]);
      }
    }
    // city layers (parallax)
    for (var li = 0; li < layers.length; li++) {
      var L = layers[li], bl = H * 1.5 - Math.max(0, p - 0.05) * H * 2.6 * L.c.s;
      if (bl - H * 0.6 > H || bl < 0) continue;
      ctx.fillStyle = L.c.col;
      for (var bi = 0; bi < L.b.length; bi++) {
        var b = L.b[bi]; ctx.fillRect(b.x, bl - b.h, b.w, b.h + 2);
        for (var wi = 0; wi < b.wins.length; wi++) {
          var w = b.wins[wi];
          ctx.fillStyle = w[2] ? 'rgba(179,38,30,.5)' : 'rgba(255,253,252,.95)';
          ctx.fillRect(b.x + w[0], bl - b.h + w[1], 7, 9);
        }
        ctx.fillStyle = L.c.col;
      }
    }
    var door = hospital(p);
    var fg = ctx.createLinearGradient(0, 0, 0, H * 0.3);
    fg.addColorStop(0, '#f6f1ee'); fg.addColorStop(0.65, '#f6f1ee'); fg.addColorStop(1, 'rgba(246,241,238,0)');
    ctx.fillStyle = fg; ctx.fillRect(0, 0, W, H * 0.3);
    var bg2 = ctx.createLinearGradient(0, H * 0.82, 0, H);
    bg2.addColorStop(0, 'rgba(246,241,238,0)'); bg2.addColorStop(1, '#f6f1ee');
    ctx.fillStyle = bg2; ctx.fillRect(0, H * 0.82, W, H * 0.18);
    // main drop
    var r = Math.min(W, H) * 0.045 + 6;
    var x = W / 2 + (weak || reduced ? 0 : Math.sin(t * 1.3) * 3), y, a = 1, rr = r, trail = 0;
    if (p < 0.62) {
      y = H * (0.3 + 0.12 * smooth(p / 0.2));
      trail = (1 - smooth(p / 0.2)) * 0 + 22 * (p > 0.02 ? 1 : 0);
    } else {
      var e = smooth((p - 0.62) / 0.18);
      y = H * 0.42 + (door.y - H * 0.42) * e; x = W / 2 + (x - W / 2) * (1 - e);
      rr = r * (1 - 0.55 * e); a = 1 - smooth((p - 0.76) / 0.05); trail = 22 * (1 - e);
    }
    drop(x, y, rr, a, trail);
    interior(p, t);
  }

  function upd(p) {
    var idx = p < 0.25 ? 0 : p < 0.55 ? 1 : p < 0.82 ? 2 : 3;
    if (reduced) idx = 3;
    caps.forEach(function (c, i) { c.classList.toggle('on', i === idx); });
    dots.forEach(function (d, i) { d.classList.toggle('on', i <= idx); });
  }

  function tick(ts) {
    raf = 0;
    cur += (target - cur) * 0.16;
    if (Math.abs(target - cur) < 0.0005) cur = target;
    draw(cur, ts / 1000); upd(cur);
    if (visible && cur !== target) raf = requestAnimationFrame(tick);
    else if (visible && !weak && !reduced) { clearTimeout(idleT); idleT = setTimeout(req, 40); }
  }
  function req() { if (!raf) raf = requestAnimationFrame(tick); }

  window.addEventListener('scroll', function () { if (!reduced) { target = progress(); req(); } }, { passive: true });
  window.addEventListener('resize', resize);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) req(); }, { rootMargin: '80px' }).observe(sec);
  }
  resize();
})();
