// Generates Chrome Web Store images into store/ using the real extension UI.
// Usage: node scripts/make_store_assets.js   (needs Playwright + Chromium)
// Video stills are free Mixkit stock (see scripts/fetch_stock.sh). No Pinterest logos or pins.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const OUT = path.join(ROOT, 'store');

// Single quotes only: these strings are placed inside style="…" attributes.
const FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
const ICON = 'data:image/png;base64,' + fs.readFileSync(path.join(EXT, 'icons', 'icon-128.png')).toString('base64');
const CONTENT_CSS = fs.readFileSync(path.join(EXT, 'content', 'content.css'), 'utf8');
const DL_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M11 3h2v9.17l3.59-3.58L18 10l-6 6-6-6 1.41-1.41L11 12.17V3zM5 19h14v2H5z"/></svg>';
const X_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M18.3 5.71 12 12.01l-6.3-6.3-1.41 1.41 6.3 6.3-6.3 6.3 1.41 1.41 6.3-6.3 6.3 6.3 1.41-1.41-6.3-6.3 6.3-6.3z"/></svg>';

// Free stock stills/clips from Mixkit (Stock Video Free License), fetched by scripts/fetch_stock.sh.
const STOCK = path.join(__dirname, 'assets', 'stock');
if (!fs.existsSync(path.join(STOCK, 'preview.mp4'))) {
  console.error('Missing stock assets. Run scripts/fetch_stock.sh first.');
  process.exit(1);
}
const img = (id) => 'data:image/jpeg;base64,' + fs.readFileSync(path.join(STOCK, `${id}.jpg`)).toString('base64');
const CLIP = {
  coffee: { src: img(100343), title: 'Pour-over coffee at home, step by step', len: '0:14', size: '5.1 MB' },
  flowers: { src: img(1168), title: 'Bougainvillea in full bloom', len: '0:20', size: '6.5 MB' },
  waterfall: { src: img(100174), title: 'Hidden waterfall hike', len: '0:15', size: '5.8 MB' },
  skincare: { src: img(51185), title: '5-minute evening skincare routine', len: '0:23', size: '8.7 MB' },
  pie: { src: img(101576), title: 'Cozy autumn table with pumpkin pie', len: '0:14', size: '5.0 MB' },
  beach: { src: img(1213), title: 'Golden hour beach walk', len: '0:10', size: '3.0 MB' },
  gift: { src: img(101674), title: 'Gift wrapping ideas for the holidays', len: '0:13', size: '5.3 MB' },
  kitchen: { src: img(101072), title: 'Sunday morning kitchen vibes', len: '0:11', size: '4.2 MB' }
};
const PREVIEW_MP4 = 'data:video/mp4;base64,' + fs.readFileSync(path.join(STOCK, 'preview.mp4')).toString('base64');
const MB = 1048576;
const FAKE_RESULT = {
  ok: true,
  pinId: '1234567890',
  title: CLIP.flowers.title,
  thumbnail: CLIP.flowers.src,
  pinUrl: 'https://www.pinterest.com/pin/1234567890/',
  videos: [{ url: PREVIEW_MP4, quality: '720p', size: 6.5 * MB, duration: 18000 }]
};
const now = Date.now();
const RECENT = [
  { downloadId: 1, pinId: '1', title: CLIP.flowers.title, thumbnail: CLIP.flowers.src, quality: '720p', size: 6.5 * MB, time: now - 60000 },
  { downloadId: 6, pinId: '6', title: CLIP.pie.title, thumbnail: CLIP.pie.src, quality: '720p', size: 5.0 * MB, time: now - 40 * 60000 },
  { downloadId: 2, pinId: '2', title: CLIP.coffee.title, thumbnail: CLIP.coffee.src, quality: '720p', size: 5.1 * MB, time: now - 3 * 3600000 },
  { downloadId: 3, pinId: '3', title: CLIP.skincare.title, thumbnail: CLIP.skincare.src, quality: '720p', size: 8.7 * MB, time: now - 86400000 },
  { downloadId: 4, pinId: '4', title: CLIP.gift.title, thumbnail: CLIP.gift.src, quality: '720p', size: 5.3 * MB, time: now - 3 * 86400000 },
  { downloadId: 5, pinId: '5', title: CLIP.beach.title, thumbnail: CLIP.beach.src, quality: '720p', size: 3.0 * MB, time: now - 5 * 86400000 }
];

// A video pin card with a stock still. `hovered` adds the glowing color frame
// that marks the video the download bar belongs to.
function videoCard(w, h, clip, extra, hovered, dark) {
  const ring = hovered
    ? `padding:4px;background:linear-gradient(135deg,#e60023,#ff4f7b 30%,#ff9a3d 55%,#8b5cf6 80%,#e60023);
       box-shadow:0 0 0 1px rgba(230,0,35,.25),0 18px 50px rgba(230,0,35,.35)`
    : `padding:0;box-shadow:0 18px 40px rgba(${dark ? '0,0,0,.5' : '60,0,10,.18'})`;
  return `<div style="position:relative;width:${w}px;height:${h}px;border-radius:22px;box-sizing:border-box;${ring}">
    <div style="position:relative;width:100%;height:100%;border-radius:${hovered ? 18 : 22}px;overflow:hidden;
      background:#ddd url('${clip.src}') center/cover no-repeat">
      <div style="position:absolute;left:12px;bottom:12px;display:flex;align-items:center;gap:6px;background:rgba(0,0,0,.55);color:#fff;font:600 12px ${FONT};padding:4px 9px;border-radius:9px">
        <svg viewBox="0 0 24 24" width="11" height="11"><path fill="#fff" d="M8 5v14l11-7z"/></svg>${clip.len}</div>
      ${extra || ''}
    </div>
  </div>`;
}

function pinCaption(clip, dark) {
  return `<div style="font:600 14px/1.3 ${FONT};margin:8px 4px 0;color:${dark ? '#eee' : '#222'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${clip.title}</div>`;
}

// The real hover bar markup + CSS from the extension.
function hoverBar(theme, clip, compact) {
  return `<div class="pvd-pop pvd-pop--show ${compact ? 'pvd-pop--compact' : ''}" data-theme="${theme}" style="position:absolute;top:12px;right:12px;left:auto">
    <button type="button" class="pvd-pop__main">${DL_SVG}<span>Download video</span></button>
    <span class="pvd-pop__meta">720p · ${clip.size} · ${clip.len}</span>
    <button type="button" class="pvd-pop__close">${X_SVG}</button></div>`;
}

// Mouse pointer resting on the hovered video.
const CHECK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>';

// A pin card in select mode, using the extension's real selection CSS.
function selectCard(w, h, clip, on) {
  return `<div style="position:relative;width:${w}px;height:${h}px;border-radius:16px;overflow:hidden;
      background:#ddd url('${clip.src}') center/cover no-repeat;box-shadow:0 14px 34px rgba(60,0,10,.16)">
    <span class="pvd-sel-layer" data-theme="light" style="display:block;position:absolute;inset:0">
      <button type="button" class="pvd-sel-mark ${on ? 'pvd-sel-mark--on' : ''}" style="position:absolute;inset:0;width:100%;height:100%">
        <span class="pvd-sel-mark__check">${CHECK_SVG}</span></button></span>
  </div>`;
}

function selectBar(n) {
  return `<div class="pvd-sel-bar pvd-sel-bar--show" data-theme="light" style="position:absolute;left:auto;right:60px;bottom:56px;transform:none">
    <span class="pvd-sel-bar__text">${n} pins selected</span>
    <button type="button" class="pvd-sel-bar__btn">Select all visible</button>
    <button type="button" class="pvd-sel-bar__btn">Clear</button>
    <button type="button" class="pvd-sel-bar__btn pvd-sel-bar__btn--primary">${DL_SVG}<span>Download ZIP</span></button>
    <button type="button" class="pvd-sel-bar__close">${X_SVG}</button></div>`;
}

const CURSOR = `<svg viewBox="0 0 24 24" width="28" height="28" style="position:absolute;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))"><path d="M4 2l16 11.5-7 1 4 7.5-3 1.5-4-7.5-6 5z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>`;

function shell(width, height, inner, dark) {
  const bg = dark ? 'linear-gradient(135deg,#1a1a1a 0%,#2a0d12 100%)' : 'linear-gradient(135deg,#fff5f6 0%,#ffe1e6 100%)';
  return `<!doctype html><html><head><style>${CONTENT_CSS}</style></head><body style="margin:0;width:${width}px;height:${height}px;overflow:hidden;font-family:${FONT};
    background:${bg};color:${dark ? '#f2f2f2' : '#111'}">${inner}</body></html>`;
}

function headline(title, sub, dark) {
  return `<div style="display:flex;align-items:center;gap:14px;margin-bottom:26px">
      <img src="${ICON}" width="56" height="56"><div style="font:700 24px/1.15 ${FONT}">Downloader for Pinterest<div style="font:500 16px ${FONT};color:${dark ? '#b3b3b3' : '#5f5f5f'}">Videos, Photos &amp; Pins</div></div></div>
    <h1 style="margin:0 0 16px;font:800 46px/1.12 ${FONT};letter-spacing:-.02em">${title}</h1>
    <p style="margin:0;font:400 21px/1.5 ${FONT};color:${dark ? '#c9c9c9' : '#4a4a4a'}">${sub}</p>`;
}

(async () => {
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-assets-'));
  const ctx = await chromium.launchPersistentContext(userDir, {
    channel: 'chromium', headless: true, deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`]
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const extId = sw.url().split('/')[2];
  await sw.evaluate((recent) => chrome.storage.local.set({ recentDownloads: recent }), RECENT);

  async function shoot(url, w, h, theme, file, full, scrollSel) {
    await sw.evaluate((t) => chrome.storage.sync.set({ theme: t }), theme);
    const p = await ctx.newPage();
    await p.setViewportSize({ width: w, height: h });
    await p.addInitScript((fake) => {
      const install = () => {
        if (!globalThis.chrome || !chrome.runtime) return setTimeout(install, 0);
        chrome.runtime.sendMessage = async (m) => (m.type === 'pvd:resolve' ? fake : { ok: true, count: 1 });
        chrome.tabs.query = async () => [{ id: 1, url: 'https://www.pinterest.com/pin/1234567890/' }];
        chrome.downloads.search = async ({ id }) => [{ id, state: 'complete', exists: true }];
      };
      install();
    }, FAKE_RESULT);
    await p.goto(url);
    await p.waitForTimeout(700);
    await p.evaluate(async () => {
      const v = document.getElementById('preview');
      if (!v) return;
      if (v.readyState < 2) await new Promise((r) => { v.addEventListener('loadeddata', r, { once: true }); setTimeout(r, 3000); });
      await new Promise((r) => { v.addEventListener('seeked', r, { once: true }); v.currentTime = 6; setTimeout(r, 3000); });
      await new Promise((r) => setTimeout(r, 600));
    });
    if (scrollSel) await p.evaluate((sel) => { document.querySelector(sel).scrollIntoView({ block: 'start' }); window.scrollBy(0, -12); }, scrollSel);
    const png = path.join(userDir, file);
    await p.screenshot({ path: png, fullPage: !!full });
    await p.close();
    return 'data:image/png;base64,' + fs.readFileSync(png).toString('base64');
  }

  const popupLight = await shoot(`chrome-extension://${extId}/popup/popup.html`, 380, 600, 'light', 'popup-light.png');
  const popupDark = await shoot(`chrome-extension://${extId}/popup/popup.html`, 380, 600, 'dark', 'popup-dark.png');
  const optionsLight = await shoot(`chrome-extension://${extId}/options/options.html`, 660, 680, 'light', 'options-light.png', false, 'section[aria-labelledby="h-downloads"]');

  const page = await ctx.newPage();
  async function render(file, w, h, html) {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(html, { waitUntil: 'load' });
    await page.screenshot({ path: path.join(OUT, file), scale: 'css' });
    console.log('wrote', file);
  }
  const frame = (src, w, top, left) => `<img src="${src}" style="position:absolute;left:${left}px;top:${top}px;width:${w}px;border-radius:18px;box-shadow:0 24px 60px rgba(60,0,10,.28)">`;

  const col = (items, dark) => `<div style="display:grid;gap:18px">${items.map(([w, h, c, extra, hov]) =>
    `<div>${videoCard(w, h, c, extra, hov, dark)}${pinCaption(c, dark)}</div>`).join('')}</div>`;

  await render('screenshot-1-hover.png', 1280, 800, shell(1280, 800, `
    <div style="position:absolute;left:80px;top:180px;width:440px">
      ${headline('Hover a video. Click download.', 'A small download bar appears on every Pinterest video you point at, with quality, size and length. One click saves the MP4. Turn it on for photos too.')}
    </div>
    <div style="position:absolute;left:560px;top:36px;display:grid;grid-template-columns:360px 250px;gap:22px;align-items:start">
      ${col([[360, 560, CLIP.coffee, hoverBar('light', CLIP.coffee) + `<div style="position:absolute;left:150px;top:300px">${CURSOR}</div>`, true], [360, 300, CLIP.waterfall]])}
      <div style="margin-top:-90px">${col([[250, 380, CLIP.kitchen], [250, 380, CLIP.skincare]])}</div>
    </div>`));

  await render('screenshot-2-preview.png', 1280, 800, shell(1280, 800, `
    <div style="position:absolute;left:80px;top:200px;width:520px">
      ${headline('Paste a link, preview, save', 'Paste any pinterest.com/pin/… or pin.it/… link into the toolbar popup. Watch the video or view the photo first, then save it.')}
    </div>
    ${frame(popupLight, 400, (800 - 632) / 2, 760)}`));

  await render('screenshot-3-zip.png', 1280, 800, shell(1280, 800, `
    <div style="position:absolute;left:80px;top:190px;width:420px">
      ${headline('Select pins, get one ZIP', 'Pick up to 50 pins on any Pinterest page and save all their videos and photos in a single ZIP file.')}
    </div>
    <div style="position:absolute;left:560px;top:40px;display:grid;grid-template-columns:repeat(3,210px);gap:16px;align-items:start">
      <div style="display:grid;gap:16px">${selectCard(210, 300, CLIP.coffee, true)}${selectCard(210, 280, CLIP.beach, false)}</div>
      <div style="display:grid;gap:16px;margin-top:40px">${selectCard(210, 260, CLIP.flowers, true)}${selectCard(210, 320, CLIP.skincare, true)}</div>
      <div style="display:grid;gap:16px;margin-top:-20px">${selectCard(210, 330, CLIP.pie, true)}${selectCard(210, 250, CLIP.waterfall, false)}</div>
    </div>
    ${selectBar(4)}`));

  await render('screenshot-4-dark.png', 1280, 800, shell(1280, 800, `
    <div style="position:absolute;left:80px;top:200px;width:430px">
      ${headline('Light and dark mode', 'Follows your system, or pick a theme yourself. Your recent downloads are always one click away.', true)}
    </div>
    ${frame(popupDark, 360, 100, 540)}
    <div style="position:absolute;left:940px;top:130px">${videoCard(280, 500, CLIP.gift, hoverBar('dark', CLIP.gift, true), true, true)}${pinCaption(CLIP.gift, true)}</div>`, true));

  await render('screenshot-5-settings.png', 1280, 800, shell(1280, 800, `
    <div style="position:absolute;left:80px;top:200px;width:430px">
      ${headline('Your folder, your rules', 'Choose the download folder, ask where to save each file, turn the hover buttons for videos and photos on or off, and manage your recent list.')}
    </div>
    ${frame(optionsLight, 660, 60, 560)}`));

  await render('promo-small-440x280.png', 440, 280, shell(440, 280, `
    <div style="position:absolute;inset:0;display:flex;align-items:center;gap:20px;padding:0 30px">
      <img src="${ICON}" width="100" height="100">
      <div><div style="font:800 30px/1.08 ${FONT};letter-spacing:-.02em">Downloader<br>for Pinterest</div>
      <div style="font:500 17px/1.35 ${FONT};color:#5f5f5f;margin-top:8px">Videos, Photos &amp; Pins</div></div>
    </div>`));

  await render('promo-marquee-1400x560.png', 1400, 560, shell(1400, 560, `
    <div style="position:absolute;left:100px;top:120px;width:600px">
      ${headline('Pinterest videos and photos, saved', 'MP4 videos, full-size photos, and many pins at once as one ZIP.')}
    </div>
    <div style="position:absolute;left:790px;top:50px;display:flex;align-items:flex-start;gap:22px">
      ${videoCard(260, 440, CLIP.pie, hoverBar('light', CLIP.pie, true), true)}<div style="margin-top:70px">${videoCard(240, 360, CLIP.flowers)}</div>
    </div>`));

  await ctx.close();
  fs.rmSync(userDir, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exit(1); });
