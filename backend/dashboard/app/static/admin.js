// UrbanShop · Painel — pequenos comportamentos das telas (sem bibliotecas externas)
(function () {
  'use strict';
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  // Menu lateral no celular
  var menu = $('[data-menu]');
  if (menu) menu.addEventListener('click', function () { document.body.classList.toggle('menu-open'); });

  // Confirmação antes de excluir
  $$('form[data-confirm]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (!window.confirm(form.getAttribute('data-confirm'))) e.preventDefault();
    });
  });

  // Evita envio duplo
  $$('form[method="post"]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (e.defaultPrevented) return;
      var btn = form.querySelector('button[type="submit"]');
      setTimeout(function () { if (btn) btn.disabled = true; }, 0);
    });
  });

  // ---------------------------------------------- produto
  function slugify(text) {
    return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  }
  var source = $('[data-slug-source]');
  var target = $('[data-slug-target]');
  var preview = $('[data-slug-preview]');
  if (source && target && preview) {
    var update = function () { preview.textContent = slugify(target.value || source.value) || '…'; };
    source.addEventListener('input', update);
    target.addEventListener('input', update);
    update();
  }

  var category = $('[data-category]');
  if (category) {
    var syncSizes = function () {
      var opt = category.options[category.selectedIndex];
      var group = opt ? opt.getAttribute('data-group') : null;
      $$('[data-size-group]').forEach(function (el) {
        var show = !group || el.getAttribute('data-size-group') === group;
        el.hidden = !show;
        $$('input', el).forEach(function (input) { input.disabled = !show; });
      });
    };
    category.addEventListener('change', syncSizes);
    syncSizes();
  }

  var saleToggle = $('[data-sale-toggle]');
  var saleField = $('[data-sale-field]');
  if (saleToggle && saleField) {
    var syncSale = function () {
      saleField.hidden = !saleToggle.checked;
      $('input', saleField).disabled = !saleToggle.checked;
    };
    saleToggle.addEventListener('change', syncSale);
    syncSale();
  }

  function thumb(src, label) {
    var fig = document.createElement('figure');
    var img = document.createElement('img');
    img.src = src;
    img.alt = '';
    img.loading = 'lazy';
    fig.appendChild(img);
    if (label) {
      var cap = document.createElement('figcaption');
      cap.textContent = label;
      fig.appendChild(cap);
    }
    return fig;
  }

  var images = $('[data-images]');
  var previews = $('[data-previews]');
  if (images && previews) {
    var renderUrls = function () {
      previews.textContent = '';
      images.value.split(/\n/).map(function (s) { return s.trim(); })
        .filter(function (s) { return /^https?:\/\//.test(s); })
        .slice(0, 8)
        .forEach(function (url, i) { previews.appendChild(thumb(url, i === 0 ? 'CAPA' : '')); });
    };
    images.addEventListener('input', renderUrls);
    renderUrls();
  }

  var files = $('[data-files]');
  var filePreviews = $('[data-file-previews]');
  if (files && filePreviews) {
    files.addEventListener('change', function () {
      filePreviews.textContent = '';
      Array.prototype.slice.call(files.files, 0, 8).forEach(function (file) {
        filePreviews.appendChild(thumb(URL.createObjectURL(file), 'NOVA'));
      });
    });
  }

  // ---------------------------------------------- recompensa
  var rewardType = $('[data-reward-type]');
  var rewardValue = $('[data-reward-value]');
  if (rewardType && rewardValue) {
    var label = $('[data-value-label]', rewardValue);
    var input = $('input', rewardValue);
    var syncReward = function () {
      var t = rewardType.value;
      var needs = t === 'DESCONTO_PERCENTUAL' || t === 'DESCONTO_FIXO';
      rewardValue.hidden = !needs;
      input.disabled = !needs;
      label.textContent = t === 'DESCONTO_PERCENTUAL' ? 'Desconto (%)' : 'Desconto (R$)';
      input.placeholder = t === 'DESCONTO_PERCENTUAL' ? '10' : '30,00';
    };
    rewardType.addEventListener('change', syncReward);
    syncReward();
  }
  var couponType = $('[data-coupon-type]');
  var couponValue = $('[data-coupon-value]');
  if (couponType && couponValue) {
    var cLabel = $('[data-value-label]', couponValue);
    var cInput = $('input', couponValue);
    var syncCoupon = function () {
      var t = couponType.value;
      var needs = t === 'PERCENT' || t === 'FIXED';
      couponValue.hidden = !needs;
      cInput.disabled = !needs;
      cLabel.textContent = t === 'PERCENT' ? 'Desconto (%)' : 'Desconto (R$)';
      cInput.placeholder = t === 'PERCENT' ? '10' : '20,00';
    };
    couponType.addEventListener('change', syncCoupon);
    syncCoupon();
  }
  // ---------------------------------------------- aviso de novo pedido
  var badge = $('[data-orders-badge]');
  var toast = $('[data-toast]');
  var baseTitle = document.title;
  var lastUnseen = null;
  var lastNumber = null;

  function chime() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      [880, 1318.5].forEach(function (freq, i) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.frequency.value = freq;
        osc.type = 'sine';
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.18 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.5);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.18);
        osc.stop(ctx.currentTime + i * 0.18 + 0.55);
      });
    } catch (e) { /* som indisponível */ }
  }

  function showToast(latest) {
    if (!toast || !latest) return;
    toast.textContent = '';
    var title = document.createElement('b');
    title.textContent = 'Novo pedido ' + latest.number;
    var text = document.createElement('div');
    text.className = 'small';
    text.textContent = (latest.customer ? latest.customer + ' · ' : '') + latest.total;
    var link = document.createElement('a');
    link.href = '/vendas/' + encodeURIComponent(latest.number);
    link.textContent = 'Abrir pedido →';
    toast.appendChild(title);
    toast.appendChild(text);
    toast.appendChild(link);
    toast.hidden = false;
    setTimeout(function () { toast.hidden = true; }, 12000);
  }

  function notify(latest) {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !latest) return;
    try {
      var n = new Notification('UrbanShop · Novo pedido', {
        body: latest.number + ' — ' + (latest.customer || 'Cliente') + ' · ' + latest.total,
        tag: latest.number
      });
      n.onclick = function () { window.focus(); window.location.href = '/vendas/' + encodeURIComponent(latest.number); };
    } catch (e) { /* alguns navegadores bloqueiam */ }
  }

  function poll() {
    fetch('/vendas/novos.json', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok && r.headers.get('content-type').indexOf('json') >= 0 ? r.json() : null; })
      .then(function (data) {
        if (!data) return;
        var unseen = data.unseen || 0;
        if (badge) {
          badge.textContent = unseen > 99 ? '99+' : String(unseen);
          badge.hidden = unseen === 0;
        }
        document.title = unseen ? '(' + unseen + ') ' + baseTitle : baseTitle;
        var number = data.latest ? data.latest.number : null;
        if (lastUnseen !== null && unseen > lastUnseen && number && number !== lastNumber) {
          chime();
          showToast(data.latest);
          notify(data.latest);
        }
        lastUnseen = unseen;
        lastNumber = number;
      })
      .catch(function () { /* sem conexão: tenta de novo depois */ });
  }

  if (badge) {
    poll();
    setInterval(poll, 20000);
  }

  var enableAlerts = $('[data-enable-alerts]');
  if (enableAlerts) {
    var syncAlertsButton = function () {
      if (!('Notification' in window)) { enableAlerts.hidden = true; return; }
      if (Notification.permission === 'granted') {
        enableAlerts.textContent = 'Alertas ativados';
        enableAlerts.disabled = true;
      }
    };
    enableAlerts.addEventListener('click', function () {
      chime(); // libera o som no navegador
      if ('Notification' in window) Notification.requestPermission().then(syncAlertsButton);
    });
    syncAlertsButton();
  }

  // ---------------------------------------------- pizza: destaca a fatia da legenda
  $$('[data-pie]').forEach(function (pie) {
    var clear = function () {
      pie.classList.remove('focus');
      $$('.on', pie).forEach(function (el) { el.classList.remove('on'); });
    };
    var focus = function (id) {
      clear();
      var slice = pie.querySelector('[data-slice="' + id + '"]');
      var row = pie.querySelector('[data-slice-ref="' + id + '"]');
      if (!slice || !row) return;
      pie.classList.add('focus');
      slice.classList.add('on');
      row.classList.add('on');
    };
    $$('[data-slice-ref]', pie).forEach(function (row) {
      var id = row.getAttribute('data-slice-ref');
      row.addEventListener('mouseenter', function () { focus(id); });
      row.addEventListener('focus', function () { focus(id); });
      row.addEventListener('mouseleave', clear);
      row.addEventListener('blur', clear);
    });
    $$('[data-slice]', pie).forEach(function (slice) {
      var id = slice.getAttribute('data-slice');
      slice.addEventListener('mouseenter', function () { focus(id); });
      slice.addEventListener('mouseleave', clear);
    });
  });

  // ---------------------------------------------- total do estoque por tamanho
  var totalEl = $('[data-stock-total]');
  if (totalEl) {
    var sumStock = function () {
      var total = 0;
      $$('[data-stock-input]').forEach(function (input) {
        if (!input.disabled && input.value !== '') total += Math.max(0, parseInt(input.value, 10) || 0);
      });
      totalEl.textContent = 'Total: ' + total + ' un.';
    };
    $$('[data-stock-input]').forEach(function (input) { input.addEventListener('input', sumStock); });
    var cat = $('[data-category]');
    if (cat) cat.addEventListener('change', sumStock);
    sumStock();
  }
})();
