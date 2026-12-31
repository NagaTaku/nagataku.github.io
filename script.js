const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* はじまり：見ている人の時刻に合わせて、朝・昼・夜のどれかを広く開く */
{
  const h = new Date().getHours();
  $('.panels').dataset.now = h >= 4 && h < 11 ? 'asa' : h >= 11 && h < 17 ? 'hiru' : 'yoru';
}

/* 一日の時計：各セクションの data-time のあいだを、スクロール量でつなぐ */
{
  const minutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const stops = $$('[data-time]').map(el => ({ el, at: minutes(el.dataset.time) }));
  const links = $$('.clock a:not(.now)');
  const time = $('#time'), sun = $('#sun');
  let waiting = false;

  const draw = () => {
    waiting = false;
    const y = scrollY, end = document.documentElement.scrollHeight - innerHeight;
    const tops = stops.map(s => s.el.getBoundingClientRect().top + y);
    let i = 0;
    while (i < stops.length - 1 && y >= tops[i + 1] - 2) i++;
    const from = tops[i], to = Math.min(tops[i + 1] ?? end, end);
    const next = stops[i + 1]?.at ?? stops[i].at;
    const p = to > from ? Math.min(1, Math.max(0, (y - from) / (to - from))) : 0;
    let now = stops[i].at + (next - stops[i].at) * p;
    if (y >= end - 2) now = stops.at(-1).at;
    now = Math.floor(now / 5) * 5;
    time.textContent = `${Math.floor(now / 60)}:${String(now % 60).padStart(2, '0')}`;

    // 6時に左端、18時に右端。日が沈んだら月になってもう一度のぼる
    const night = now >= 1080;
    const a = Math.PI * (1 - (night ? (now - 1080) / 720 : (now - 360) / 720));
    sun.setAttribute('cx', (24 + 21 * Math.cos(a)).toFixed(1));
    sun.setAttribute('cy', (23 - 21 * Math.sin(a) * .93).toFixed(1));
    sun.setAttribute('fill', night ? '#cfe0ff' : now < 600 ? '#ff8a6e' : now < 960 ? '#ffd36b' : '#ff9a4d');

    const mid = y + innerHeight / 2;
    for (const a of links) {
      const r = $(a.getAttribute('href')).getBoundingClientRect();
      const on = r.top + y <= mid && r.bottom + y > mid;
      on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
    }
  };
  const ask = () => { if (!waiting) { waiting = true; requestAnimationFrame(draw); } };
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', ask);
  addEventListener('load', ask);
  draw();
}

/* 朝：目を閉じている → 開ける → 撮れて止まる。画面に入ったら一度だけ流し、押されたら任せる */
{
  const box = $('.wake'), buttons = $$('.steps button');
  let timers = [];
  const go = n => {
    const before = box.dataset.step;
    box.dataset.step = n;
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.go === String(n))));
    box.classList.remove('snap');
    if (String(n) === '3' && before !== '3') { void box.offsetWidth; box.classList.add('snap'); }
  };
  const stop = () => { timers.forEach(clearTimeout); timers = []; };
  buttons.forEach(b => b.addEventListener('click', () => { stop(); watch.disconnect(); go(b.dataset.go); }));
  const watch = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    watch.disconnect();
    timers = [setTimeout(go, 1800, 2), setTimeout(go, 3800, 3)];
  }, { threshold: .6 });
  if (!still) watch.observe($('.phone', box));
}

/* 昼：使うと残りが減り、なくなると「使用済」になって次のカードが前に出る */
{
  const deck = $('.deck'), button = $('.use'), cards = $$('.card', deck);
  const first = cards.map(c => Number(c.dataset.left));
  const show = n => n.toLocaleString('ja-JP');
  let left, i;

  const paint = c => {
    const n = left[cards.indexOf(c)], { all, unit } = c.dataset;
    $('b', c).textContent = show(n) + unit;
    $('.gauge i', c).style.width = `${n / all * 100}%`;
    c.classList.toggle('used', n === 0);
  };
  const place = () => {
    cards.forEach((c, k) => { c.dataset.pos = k < i ? 'out' : k - i; });
    deck.classList.toggle('empty', i === cards.length);
    const c = cards[i];
    button.textContent = c ? `${show(Number(c.dataset.step))}${c.dataset.unit}使う` : 'はじめに戻す';
    button.disabled = false;
  };
  const reset = () => { left = [...first]; i = 0; cards.forEach(paint); place(); };

  button.addEventListener('click', () => {
    if (i === cards.length) return reset();
    left[i] -= Number(cards[i].dataset.step);
    paint(cards[i]);
    if (left[i] > 0) return;
    button.disabled = true;
    setTimeout(() => { i++; place(); }, 900);
  });
  reset();
}

/* 夜：着順を押すと、点数をポイントと収支に直して積み上げる
   25,000点持ち30,000点返し（オカ20）、ウマ10-20、端数は五捨六入、1,000点50円 */
{
  const points = { 1: 45200, 2: 30500, 3: 18600, 4: 5700 };
  const bonus = { 1: 20 + 20, 2: 10, 3: -10, 4: -20 };
  const toPt = r => Math.ceil(points[r] / 1000 - .5) - 30 + bonus[r];
  const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '±');
  const games = [1, 2, 1, 1, 3];
  const total = $('#total'), bars = $('#bars');
  const KEEP = 9;
  let shown = 0, frame;

  const money = n => `${sign(n)}¥${Math.abs(n).toLocaleString('ja-JP')}`;
  const roll = to => {
    cancelAnimationFrame(frame);
    const from = shown, start = performance.now();
    const tick = t => {
      const p = still ? 1 : Math.min(1, (t - start) / 450);
      shown = Math.round((from + (to - from) * (1 - (1 - p) ** 3)) / 50) * 50;
      total.textContent = money(shown);
      total.classList.toggle('minus', shown < 0);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };
  const bar = r => {
    const d = document.createElement('div'), i = document.createElement('i'), b = document.createElement('b'), pt = toPt(r);
    i.style.setProperty('--h', `${Math.abs(pt) / (pt > 0 ? 55 : 44) * 100}%`);
    if (pt < 0) i.className = 'minus';
    b.dataset.rank = r; b.textContent = r;
    d.append(i, b);
    bars.append(d);
    if (bars.children.length > KEEP) bars.firstChild.remove();
  };
  const sum = () => {
    const pt = games.reduce((s, r) => s + toPt(r), 0);
    $('#games').textContent = games.length;
    $('#points').textContent = sign(pt) + Math.abs(pt);
    $('#average').textContent = (games.reduce((s, r) => s + r, 0) / games.length).toFixed(2);
    return pt * 50;
  };

  games.forEach(bar);
  shown = sum();
  total.textContent = money(shown);
  $$('.ranks button').forEach(b => b.addEventListener('click', () => {
    const r = Number(b.dataset.rank);
    games.push(r); bar(r); roll(sum());
  }));
}
