/*
 * 小吃店線上菜單＋預訂自取模板
 * 每家店一個資料夾：index.html、shop.json（店家設定）、menu.csv（菜單）
 * menu.csv 欄位：分類,品項,規格,價格,備註
 *   - 同一品項多列 → 每列是一個可選規格（價格可不同，例：魯肉飯 小/大）
 *   - 規格用「／」分隔 → 同價可選規格（例：拉麵 乾／湯）
 *   - 備註寫「熱銷」「招牌」會顯示標籤
 *   - 選填欄位「適用」：有填的列是「加料」，會顯示在符合的品項底下讓客人勾選，不單獨列出
 *     寫分類名或品項名，用「／」分隔；前面加「-」表示排除（例：飯類／-白飯）
 */
(function () {
  'use strict';

  var app = document.getElementById('app');
  var shop, groups = [], cart = {}; // cart key: itemId|opt → { item, opt, price, n }
  var chosen = {}; // itemId → 目前選的規格
  var chosenAdd = {}; // itemId → { 加料索引: true }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function parseCSV(text) {
    var rows = [], row = [], cell = '', q = false;
    text = text.replace(/^﻿/, '');
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') q = false;
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row);
        row = [];
      } else cell += c;
    }
    row.push(cell);
    if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row);
    var head = rows.shift().map(function (h) { return h.trim(); });
    return rows.map(function (r) {
      var o = {};
      head.forEach(function (h, k) { o[h] = (r[k] || '').trim(); });
      return o;
    });
  }

  function buildMenu(rows) {
    var cats = [], byCat = {}, byKey = {}, id = 0, addons = [];
    rows.forEach(function (r) {
      var cat = r['分類'] || '其他', name = r['品項'], price = Number(r['價格']);
      if (!name || isNaN(price)) return;
      if (r['適用']) {
        var rules = r['適用'].split(/[／\/]/).map(function (s) { return s.trim(); }).filter(Boolean);
        addons.push({
          label: name, price: price,
          include: rules.filter(function (s) { return s[0] !== '-'; }),
          exclude: rules.filter(function (s) { return s[0] === '-'; }).map(function (s) { return s.slice(1); })
        });
        return;
      }
      if (!byCat[cat]) { byCat[cat] = { name: cat, items: [] }; cats.push(byCat[cat]); }
      var key = cat + '|' + name;
      var item = byKey[key];
      if (!item) {
        item = byKey[key] = { id: 'i' + (id++), name: name, rows: [], note: '' };
        byCat[cat].items.push(item);
      }
      item.rows.push({ spec: r['規格'], price: price });
      if (r['備註']) item.note = r['備註'];
    });
    cats.forEach(function (c) {
      c.items.forEach(function (it) {
        var opts = [];
        if (it.rows.length > 1) {
          it.rows.forEach(function (r) { opts.push({ label: r.spec || '一般', price: r.price }); });
        } else {
          var r = it.rows[0], parts = r.spec ? r.spec.split(/[／\/]/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
          if (parts.length > 1) parts.forEach(function (p) { opts.push({ label: p, price: r.price }); });
          else { it.unit = parts[0] || ''; opts.push({ label: '', price: r.price }); }
        }
        it.opts = opts;
        chosen[it.id] = 0;
        it.addons = addons.filter(function (a) {
          var hit = function (s) { return s === c.name || s === it.name; };
          return a.include.some(hit) && !a.exclude.some(hit);
        });
        chosenAdd[it.id] = {};
      });
    });
    return cats;
  }

  // ---------- 營業時間 ----------
  function toMin(hhmm) { var p = hhmm.split(':'); return Number(p[0]) * 60 + Number(p[1]); }
  function fmt(min) { var h = Math.floor(min / 60), m = min % 60; return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m; }
  function todayHours() {
    var h = shop.hours && shop.hours[String(new Date().getDay())];
    return h ? { open: toMin(h[0]), close: toMin(h[1]) } : null;
  }
  function nowMin() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  function isOpen() { var t = todayHours(), n = nowMin(); return !!t && n >= t.open && n < t.close; }
  function pickupSlots() {
    var t = todayHours(); if (!t) return [];
    var lead = shop.pickupLeadMinutes || 20, last = t.close - (shop.lastPickupBeforeCloseMinutes || 10);
    var start = Math.max(nowMin() + lead, t.open + lead);
    start = Math.ceil(start / 10) * 10;
    var slots = [];
    for (var m = start; m <= last; m += 10) slots.push(fmt(m));
    return slots;
  }

  // ---------- 畫面 ----------
  function render() {
    var th = shop.theme || {};
    var root = document.documentElement.style;
    if (th.primary) root.setProperty('--primary', th.primary);
    (th.stripes || []).forEach(function (c, i) { root.setProperty('--s' + (i + 1), c); });
    document.title = shop.name + '｜線上菜單・預訂自取';

    var open = isOpen();
    var html = '';
    html += '<header class="hero"><div class="stripes"><span style="background:var(--s1)"></span><span style="background:var(--s2)"></span><span style="background:var(--s3)"></span></div>';
    html += '<div class="wrap"><h1>' + esc(shop.name) + '</h1>';
    if (shop.tagline) html += '<p class="tagline">' + esc(shop.tagline) + '</p>';
    html += '<span class="status ' + (open ? 'open' : 'closed') + '">' + (open ? '營業中' : '休息中') + '</span>';
    html += '<ul class="info">';
    html += '<li>🕓<span>' + esc(shop.hoursText || '') + '</span></li>';
    html += '<li>📍<a href="' + esc(shop.mapUrl || '#') + '" target="_blank" rel="noopener">' + esc(shop.address) + '</a></li>';
    if (shop.payment) html += '<li>💵<span>' + esc(shop.payment) + '</span></li>';
    html += '</ul><div class="actions">';
    html += '<a class="btn" href="tel:' + esc(shop.phone.replace(/[^0-9+]/g, '')) + '">📞 撥打電話</a>';
    html += '<a class="btn" href="' + esc(shop.mapUrl || '#') + '" target="_blank" rel="noopener">🗺️ 導航</a>';
    html += '</div></div></header>';

    html += '<nav class="tabs" aria-label="菜單分類"><div class="wrap">';
    groups.forEach(function (c, i) { html += '<a href="#c' + i + '">' + esc(c.name) + '</a>'; });
    html += '</div></nav><main class="wrap">';

    groups.forEach(function (c, i) {
      html += '<section class="cat" id="c' + i + '"><h2>' + esc(c.name) + '</h2>';
      c.items.forEach(function (it) { html += itemHTML(it); });
      html += '</section>';
    });

    html += '<div class="notice">📌 線上預訂為<b>到店自取</b>，付款請於取餐時以現金支付。送出後請等店家回覆確認。</div>';
    html += '</main><footer>' + esc(shop.name) + ' · ' + esc(shop.phone) + '</footer>';

    html += '<div class="cartbar"><div class="wrap"><div class="sum" id="sum">尚未點餐</div>';
    html += '<button class="btn primary" id="checkout" disabled>查看訂單</button></div></div>';
    html += '<div class="sheet-bg" id="sheetBg"></div><div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-label="確認訂單"></div>';

    app.innerHTML = html;
    app.addEventListener('click', onClick);
    document.getElementById('sheetBg').addEventListener('click', closeSheet);
    updateBar();
  }

  // 目前勾選的加料清單，以及「規格＋加料」組合鍵（同品項不同加料分開算）
  function pickedAddons(it) {
    return it.addons.filter(function (a, k) { return chosenAdd[it.id][k]; });
  }
  function comboKey(it) {
    var ks = Object.keys(chosenAdd[it.id]).filter(function (k) { return chosenAdd[it.id][k]; }).sort();
    return it.id + '|' + chosen[it.id] + '|' + ks.join(',');
  }

  function itemHTML(it) {
    var sel = chosen[it.id], opt = it.opts[sel];
    var tag = /熱銷|招牌|推薦/.test(it.note) ? '<span class="tag">' + esc(it.note) + '</span>' : '';
    var priceText = it.opts.length > 1 && it.opts.some(function (o) { return o.price !== it.opts[0].price; })
      ? it.opts.map(function (o) { return o.label + ' $' + o.price; }).join('　')
      : '$' + opt.price + (it.unit ? '／' + esc(it.unit) : '');
    var h = '<div class="item" data-id="' + it.id + '"><div class="meta"><div class="name">' + esc(it.name) + tag + '</div>';
    h += '<div class="price">' + priceText + '</div>';
    if (it.opts.length > 1) {
      h += '<div class="opts" role="group" aria-label="選擇規格">';
      it.opts.forEach(function (o, k) {
        h += '<button class="opt" data-act="opt" data-k="' + k + '" aria-pressed="' + (k === sel) + '">' + esc(o.label) + '</button>';
      });
      h += '</div>';
    }
    if (it.addons.length) {
      h += '<div class="opts addons" role="group" aria-label="加料">';
      it.addons.forEach(function (a, k) {
        var on = !!chosenAdd[it.id][k];
        h += '<button class="opt add-on" data-act="addon" data-k="' + k + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '＋') + esc(a.label) + ' $' + a.price + '</button>';
      });
      h += '</div>';
    }
    var n = (cart[comboKey(it)] || {}).n || 0;
    h += '</div><div class="qty">';
    if (n > 0) h += '<button data-act="dec" aria-label="減少">−</button><span class="n">' + n + '</span>';
    h += '<button class="add" data-act="inc" aria-label="加入' + esc(it.name) + '">+</button></div></div>';
    return h;
  }

  function findItem(id) {
    for (var i = 0; i < groups.length; i++)
      for (var j = 0; j < groups[i].items.length; j++)
        if (groups[i].items[j].id === id) return groups[i].items[j];
  }

  function rerenderItem(it) {
    var el = app.querySelector('.item[data-id="' + it.id + '"]');
    if (el) el.outerHTML = itemHTML(it);
  }

  function onClick(e) {
    var b = e.target.closest('[data-act]');
    if (!b) {
      if (e.target.id === 'checkout') openSheet();
      return;
    }
    var act = b.getAttribute('data-act');
    var row = b.closest('.item');
    if (row) {
      var it = findItem(row.getAttribute('data-id'));
      if (act === 'opt') chosen[it.id] = Number(b.getAttribute('data-k'));
      else if (act === 'addon') {
        var ak = b.getAttribute('data-k');
        chosenAdd[it.id][ak] = !chosenAdd[it.id][ak];
      } else {
        var k = comboKey(it), o = it.opts[chosen[it.id]], adds = pickedAddons(it);
        var extra = adds.reduce(function (s, a) { return s + a.price; }, 0);
        var line = cart[k] || (cart[k] = { item: it, opt: o.label, addons: adds, price: o.price + extra, n: 0 });
        line.n += act === 'inc' ? 1 : -1;
        if (line.n <= 0) delete cart[k];
      }
      rerenderItem(it);
      updateBar();
    }
  }

  function cartLines() { return Object.keys(cart).map(function (k) { return cart[k]; }); }
  function cartTotal() { return cartLines().reduce(function (s, l) { return s + l.price * l.n; }, 0); }
  function cartCount() { return cartLines().reduce(function (s, l) { return s + l.n; }, 0); }

  function updateBar() {
    var c = cartCount();
    document.getElementById('sum').innerHTML = c ? '共 ' + c + ' 份　<b>$' + cartTotal() + '</b>' : '尚未點餐';
    document.getElementById('checkout').disabled = !c;
  }

  function lineName(l) {
    return l.item.name + (l.opt ? '（' + l.opt + '）' : '') +
      (l.addons || []).map(function (a) { return '＋' + a.label; }).join('');
  }

  function orderText(f) {
    var t = '【' + shop.name + ' 預訂自取】\n';
    t += '稱呼：' + f.name + '\n取餐時間：今天 ' + f.time + '\n\n';
    cartLines().forEach(function (l) { t += '・' + lineName(l) + ' ×' + l.n + '　$' + l.price * l.n + '\n'; });
    t += '\n合計：$' + cartTotal() + '（' + (shop.payment || '現場付款') + '）';
    if (f.note) t += '\n備註：' + f.note;
    return t;
  }

  function openSheet() {
    var slots = pickupSlots();
    var h = '<div class="wrap"><button class="close" aria-label="關閉" id="closeSheet">×</button><h3>確認訂單</h3><ul class="lines">';
    cartLines().forEach(function (l) {
      h += '<li><span>' + esc(lineName(l)) + ' ×' + l.n + '</span><span>$' + l.price * l.n + '</span></li>';
    });
    h += '</ul><div class="total">合計 $' + cartTotal() + '</div>';
    if (!slots.length) {
      h += '<div class="notice">今天已無可預訂的取餐時段（' + esc(shop.hoursText || '') + '）。歡迎營業時間再來預訂，或直接來電。</div>';
      h += '<a class="btn" href="tel:' + esc(shop.phone.replace(/[^0-9+]/g, '')) + '">📞 撥打 ' + esc(shop.phone) + '</a>';
    } else {
      h += '<label class="field">稱呼<input id="fName" autocomplete="name" placeholder="例：王小姐" maxlength="20"></label>';
      h += '<label class="field">取餐時間<select id="fTime">';
      slots.forEach(function (s) { h += '<option>' + s + '</option>'; });
      h += '</select></label>';
      h += '<label class="field">備註（選填）<textarea id="fNote" rows="2" maxlength="100" placeholder="例：不要辣、拉麵要湯的"></textarea></label>';
      h += '<div class="stack">';
      if (shop.lineId) {
        h += '<button class="btn line" id="sendLine">用 LINE 傳送訂單</button>';
        h += '<p class="hint">會開啟 LINE 並帶入訂單內容，按「傳送」即完成；店家回覆後才算預訂成功。</p>';
      } else {
        h += '<button class="btn primary" id="showOrder">產生訂單，打電話預訂</button>';
        h += '<p class="hint">會整理好訂單內容，撥電話時照著念即可，不怕講錯。</p>';
      }
      h += '</div><div id="result"></div>';
    }
    h += '</div>';
    var sheet = document.getElementById('sheet');
    sheet.innerHTML = h;
    document.getElementById('sheetBg').classList.add('show');
    sheet.classList.add('show');
    sheet.onclick = onSheetClick;
  }

  function closeSheet() {
    document.getElementById('sheetBg').classList.remove('show');
    document.getElementById('sheet').classList.remove('show');
  }

  function readForm() {
    var name = document.getElementById('fName').value.trim();
    if (!name) { document.getElementById('fName').focus(); alert('請填寫稱呼，方便店家叫號'); return null; }
    return { name: name, time: document.getElementById('fTime').value, note: document.getElementById('fNote').value.trim() };
  }

  function onSheetClick(e) {
    var id = e.target.id;
    if (id === 'closeSheet') return closeSheet();
    if (id === 'sendLine') {
      var f = readForm(); if (!f) return;
      location.href = 'https://line.me/R/oaMessage/' + encodeURIComponent(shop.lineId) + '/?' + encodeURIComponent(orderText(f));
    }
    if (id === 'showOrder') {
      var g = readForm(); if (!g) return;
      var t = orderText(g);
      document.getElementById('result').innerHTML =
        '<h3 style="margin-top:16px">您的訂單</h3><pre class="order">' + esc(t) + '</pre>' +
        '<div class="stack"><a class="btn primary" href="tel:' + esc(shop.phone.replace(/[^0-9+]/g, '')) + '">📞 撥打 ' + esc(shop.phone) + '</a>' +
        '<button class="btn" id="copyOrder">複製訂單文字</button></div>';
      document.getElementById('result').scrollIntoView({ behavior: 'smooth' });
      document.getElementById('result').dataset.text = t;
    }
    if (id === 'copyOrder') {
      var text = document.getElementById('result').dataset.text;
      var done = function () { e.target.textContent = '已複製 ✓'; };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
      else { fallbackCopy(text); done(); }
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (err) { /* 無法複製時忽略 */ }
    document.body.removeChild(ta);
  }

  // ---------- 啟動 ----------
  Promise.all([
    fetch('shop.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('shop.json'); return r.json(); }),
    fetch('menu.csv', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('menu.csv'); return r.text(); })
  ]).then(function (res) {
    shop = res[0];
    groups = buildMenu(parseCSV(res[1]));
    render();
  }).catch(function (err) {
    // 保留頁面原有的文字菜單，只在最上面加提示
    app.insertAdjacentHTML('afterbegin', '<p class="error">線上預訂暫時無法使用（' + esc(err.message) + '），請直接來電。</p>');
  });
})();
