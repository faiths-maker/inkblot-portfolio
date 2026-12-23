const $ = (s) => document.querySelector(s);
const still = matchMedia('(prefers-reduced-motion: reduce)');
const ease = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

// Header
const bar = $('.bar');
let lastY = scrollY;
addEventListener('scroll', () => {
  bar.classList.toggle('set', scrollY > 60);
  if (Math.abs(scrollY - lastY) > 6) {
    bar.classList.toggle('away', scrollY > lastY && scrollY > 160);
    lastY = scrollY;
  }
}, { passive: true });

// One loop drives every blot: 30fps is plenty for ink, and only blots on screen are drawn.
const blots = [];
function addBlot(canvas, { resize, draw }) {
  const blot = { canvas, resize, draw, seen: false, since: 0, quality: 1, width: 0, height: 0 };
  blots.push(blot);
  new ResizeObserver(() => fit(blot)).observe(canvas);
  new IntersectionObserver(([e]) => {
    blot.on = e.isIntersecting;
    if (blot.on && !blot.seen) { blot.seen = true; blot.since = performance.now(); }
  }, { rootMargin: '0px 0px -12% 0px' }).observe(canvas);
  return blot;
}
function fit(b, force) {
  const ratio = Math.min(devicePixelRatio || 1, 1.5) * b.quality;
  const w = Math.round(b.canvas.clientWidth * ratio), h = Math.round(b.canvas.clientHeight * ratio);
  if (!w || !h || (!force && w === b.width && h === b.height)) return;
  b.canvas.width = b.width = w;
  b.canvas.height = b.height = h;
  b.ratio = ratio;
  b.resize?.(b);
  b.draw(b, 8, still.matches ? 1 : grown(b, performance.now()));
}
const grown = (b, now) => b.seen ? ease((now - b.since) / 2400) : 0;

let last = 0, slow = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const gap = now - last;
  if (still.matches || gap < 30) return;
  last = now;
  // Struggling GPU: render the blots at a lower resolution instead of dropping frames.
  slow = gap > 55 && gap < 400 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 12) {
    slow = 0;
    for (const b of blots) if (b.on && b.quality > .5) { b.quality *= .8; fit(b); }
  }
  for (const b of blots) if (b.on) b.draw(b, 8 + now / 1000, grown(b, now));
}
const drawStill = () => still.matches && blots.forEach((b) => b.width && b.draw(b, 8, 1));
still.addEventListener('change', drawStill);

// Hero: the name is printed in the ink
const heroCanvas = $('#hero-ink'), hero = $('.hero');
const heroInk = createInk(heroCanvas);
const pointer = { x: 0, y: 0, force: 0, on: false };
let seed = 5.45, goal = seed, layout;

function setName(b) {
  const box = hero.getBoundingClientRect(), r = b.ratio, W = b.width, H = b.height;
  const top = bar.offsetHeight * r, ask = $('.ask').offsetTop * r;
  // On wide screens the caption sits beside the blot, so the name may use a little more height.
  const wide = box.width > 900, middle = wide ? H * .455 : (top + ask) / 2;
  const word = document.createElement('canvas');
  word.width = W; word.height = H;
  const x = word.getContext('2d');
  const font = (size) => { x.font = `500 ${size}px "Bodoni Moda", Didot, serif`; };
  font(100);
  const widths = [...'FAITH'].map((c) => x.measureText(c).width);
  const total = widths.reduce((a, c) => a + c);
  const size = 100 * Math.min((W - (wide ? 80 : 28) * r) / total, H * .5 / 70);
  const tall = Math.min(2.1, Math.max(1, H * .25 / (size * .7))); // condensed on phones, so it still towers
  font(size);
  x.translate(0, middle + size * .35 * tall);
  x.scale(1, tall);
  const w = widths.map((v) => v * size / 100);
  let left = W / 2 - w[2] / 2 - w[1] - w[0]; // the I stands on the fold
  [...'FAITH'].forEach((c, i) => { x.fillText(c, left, 0); left += w[i]; });
  heroInk.word(word);

  const unit = Math.min(W * 1.5, H), cy = H - middle;
  layout = { unit, cy, scale: 1.1, clear: [(middle - ask) / unit + (wide ? .02 : .03), (middle - top) / unit, wide ? 1 : 0] };
}

if (heroInk) {
  heroCanvas.addEventListener('webglcontextlost', () => document.documentElement.classList.remove('gl'));
  hero.addEventListener('pointermove', (e) => {
    const b = hero.getBoundingClientRect();
    pointer.x = e.clientX - b.left - b.width / 2;
    pointer.y = e.clientY - b.top;
    pointer.on = e.pointerType === 'mouse';
  });
  hero.addEventListener('pointerleave', () => { pointer.on = false; });
  const font = document.fonts.load('500 100px "Bodoni Moda"', 'FAITH').catch(() => {});
  Promise.race([font, new Promise((r) => setTimeout(r, 2000))]).then(() => {
    document.documentElement.classList.add('gl');
    const blot = addBlot(heroCanvas, {
      resize: setName,
      draw(b, t, grow) {
        seed += (goal - seed) * .07;
        pointer.force += ((pointer.on ? 1 : 0) - pointer.force) * .08;
        heroInk.draw({ t, seed: seed + scrollY * .0004, grow, ...layout,
          pull: [pointer.x * b.ratio / layout.unit, (b.height - pointer.y * b.ratio - layout.cy) / layout.unit, pointer.force] });
      },
    });
    font.then(() => blot.width && fit(blot, true)); // a slow font still ends up in the ink
  });
}

const answer = $('#answer'), choices = [...document.querySelectorAll('.choices button')];
choices.forEach((button) => button.addEventListener('click', () => {
  choices.forEach((c) => c.setAttribute('aria-pressed', c === button));
  answer.textContent = button.dataset.say;
  answer.classList.remove('swap');
  void answer.offsetWidth; // restart the animation
  answer.classList.add('swap');
  goal = +button.dataset.seed;
  if (still.matches) { seed = goal; drawStill(); }
}));

// Plates share one WebGL context and copy the result, because browsers limit live contexts.
const press = document.createElement('canvas'), plateInk = createInk(press);
if (plateInk) document.querySelectorAll('.card canvas').forEach((canvas) => {
  const x = canvas.getContext('2d'), card = canvas.parentElement;
  let clock = 0, drawn = 0;
  addBlot(canvas, {
    resize() { drawn = 0; },
    draw(b, t, grow) {
      const live = card.matches(':hover') && !still.matches;
      if (drawn === 1 && !live) return; // dry ink costs nothing
      if (live) clock += .07;
      drawn = grow;
      if (press.width !== b.width || press.height !== b.height) { press.width = b.width; press.height = b.height; }
      plateInk.draw({ t: clock, seed: +canvas.dataset.seed, ink: +canvas.dataset.ink, grow, unit: Math.min(b.width * (b.width < b.height ? .86 : 1), b.height) });
      x.clearRect(0, 0, b.width, b.height);
      x.drawImage(press, 0, 0);
    },
  });
});

const endCanvas = $('#end-ink'), endInk = createInk(endCanvas);
if (endInk) addBlot(endCanvas, { draw: (b, t, grow) => endInk.draw({ t, seed: 14.2, ink: 3, grow, unit: Math.min(b.width * 1.3, b.height) }) });

// The address leans towards the pointer
const mail = $('.mail');
mail.addEventListener('pointermove', (e) => {
  if (still.matches || e.pointerType !== 'mouse') return;
  const b = mail.getBoundingClientRect();
  mail.style.transform = `translate(${(e.clientX - b.left - b.width / 2) * .15}px,${(e.clientY - b.top - b.height / 2) * .3}px)`;
});
mail.addEventListener('pointerleave', () => { mail.style.transform = ''; });

requestAnimationFrame(tick);

// Skills turn italic on hover, and the italic is narrower. Fix the upright line breaks in place,
// or a row loses a line, shrinks away from the cursor, and flickers.
const skills = document.querySelector('.skills ul');
const holdLines = () => skills.querySelectorAll('span').forEach((span) => {
  span.style.fontStyle = 'normal';
  span.textContent = span.textContent.replace(/\n/g, ' ');
  const node = span.firstChild, range = document.createRange();
  const top = (i) => { range.setStart(node, i); range.setEnd(node, i + 1); return range.getBoundingClientRect().top; };
  const text = [...node.data].map((c, i) => c === ' ' && top(i + 1) > top(i - 1) + 1 ? '\n' : c).join('');
  span.textContent = text;
  span.style.fontStyle = '';
});
document.fonts.ready.then(() => new ResizeObserver(holdLines).observe(skills));
