// Generates Chrome Web Store images into store/ using the real extension UI.
// Usage: node scripts/make_store_assets.js   (needs Playwright + Chromium)
// All artwork is mock content: no Pinterest logos or third-party videos.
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

function art(w, h, a, b, c) {
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>` +
    `<rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.5}" cy="${h * 0.58}" r="${w * 0.3}" fill="${c}" opacity=".85"/>` +
    `<circle cx="${w * 0.36}" cy="${h * 0.52}" r="${w * 0.08}" fill="#fff" opacity=".5"/></svg>`);
}

const POSTER = art(360, 640, '#f59e0b', '#be123c', '#fde68a');
// Tiny abstract clip (scripts/assets/sample-preview.mp4) so the preview player shows a real, loaded video.
const SAMPLE_MP4 = 'data:video/mp4;base64,' + fs.readFileSync(path.join(__dirname, 'assets', 'sample-preview.mp4')).toString('base64');
const FAKE_RESULT = {
  ok: true,
  pinId: '1234567890',
  title: 'Creamy tomato basil pasta in 15 minutes',
  thumbnail: POSTER,
  pinUrl: 'https://www.pinterest.com/pin/1234567890/',
  videos: [{ url: SAMPLE_MP4, quality: '720p', size: 9.4 * 1024 * 1024, duration: 47000 }]
};
const now = Date.now();
const RECENT = [
  { downloadId: 1, pinId: '1', title: 'Creamy tomato basil pasta in 15 minutes', thumbnail: POSTER, quality: '720p', size: 9.4 * 1048576, time: now - 60000 },
  { downloadId: 2, pinId: '2', title: 'Easy watercolor sunset for beginners', thumbnail: art(96, 128, '#60a5fa', '#7c3aed', '#fbcfe8'), quality: '720p', size: 21.7 * 1048576, time: now - 3 * 3600000 },
  { downloadId: 3, pinId: '3', title: '5-minute morning stretch routine', thumbnail: art(96, 128, '#34d399', '#0f766e', '#d9f99d'), quality: '720p', size: 6.1 * 1048576, time: now - 86400000 },
  { downloadId: 4, pinId: '4', title: 'DIY macramé plant hanger', thumbnail: art(96, 128, '#fbbf24', '#b45309', '#fff7ed'), quality: '720p', size: 14.2 * 1048576, time: now - 3 * 86400000 }
];

function videoCard(w, h, hue, extra) {
  return `<div style="position:relative;width:${w}px;height:${h}px;border-radius:20px;overflow:hidden;
    background:linear-gradient(160deg,hsl(${hue} 80% 62%),hsl(${hue + 40} 70% 38%));box-shadow:0 18px 40px rgba(60,0,10,.18)">
    <div style="position:absolute;right:12px;bottom:12px;background:rgba(0,0,0,.55);color:#fff;font:600 12px ${FONT};padding:3px 8px;border-radius:8px">0:${20 + (hue % 39)}</div>
    ${extra || ''}
  </div>`;
}

// The real hover bar markup + CSS from the extension.
function hoverBar(theme, compact) {
  return `<div class="pvd-pop pvd-pop--show ${compact ? 'pvd-pop--compact' : ''}" data-theme="${theme}" style="position:absolute;top:12px;right:12px;left:auto">
    <button type="button" class="pvd-pop__main">${DL_SVG}<span>Download video</span></button>
    <span class="pvd-pop__meta">720p · 9.4 MB · 0:47</span>
    <button type="button" class="pvd-pop__close">${X_SVG}</button></div>`;
}

function shell(width, height, inner, dark) {
  const bg = dark ? 'linear-gradient(135deg,#1a1a1a 0%,#2a0d12 100%)' : 'linear-gradient(135deg,#fff5f6 0%,#ffe1e6 100%)';
  return `<!doctype html><html><head><style>${CONTENT_CSS}</style></head><body style="margin:0;width:${width}px;height:${height}px;overflow:hidden;font-family:${FONT};
    background:${bg};color:${dark ? '#f2f2f2' : '#111'}">${inner}</body></html>`;
}

function headline(title, sub, dark) {
  return `<div style="display:flex;align-items:center;gap:14px;margin-bottom:26px">
      <img src="${ICON}" width="56" height="56"><div style="font:700 24px/1.15 ${FONT}">MP4 Video Downloader<div style="font:500 16px ${FONT};color:${dark ? '#b3b3b3' : '#5f5f5f'}">for Pinterest</div></div></div>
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

  async function shoot(url, w, h, theme, file, full) {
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
      v.currentTime = 2;
      await new Promise((r) => setTimeout(r, 300));
    });
    const png = path.join(userDir, file);
    await p.screenshot({ path: png, fullPage: !!full });
    await p.close();
    return 'data:image/png;base64,' + fs.readFileSync(png).toString('base64');
  }

  const popupLight = await shoot(`chrome-extension://${extId}/popup/popup.html`, 380, 600, 'light', 'popup-light.png');
  const popupDark = await shoot(`chrome-extension://${extId}/popup/popup.html`, 380, 600, 'dark', 'popup-dark.png');
  const optionsLight = await shoot(`chrome-extension://${extId}/options/options.html`, 660, 680, 'light', 'options-light.png');

  const page = await ctx.newPage();
  async function render(file, w, h, html) {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(html, { waitUntil: 'load' });
    await page.screenshot({ path: path.join(OUT, file), scale: 'css' });
    console.log('wrote', file);
  }
  const frame = (src, w, top, left) => `<img src="${src}" style="position:absolute;left:${left}px;top:${top}px;width:${w}px;border-radius:18px;box-shadow:0 24px 60px rgba(60,0,10,.28)">`;

  await render('screenshot-1-hover.png', 1280, 800, shell(1280, 800, `
    <div style="position:absolute;left:80px;top:170px;width:470px">
      ${headline('Hover a video. Click download.', 'A small download bar appears on every Pinterest video you point at, with quality, size and length. One click saves the MP4.')}
    </div>
    <div style="position:absolute;left:590px;top:60px;display:grid;grid-template-columns:350px 250px;gap:20px">
      <div style="display:grid;gap:20px">${videoCard(350, 460, 10, hoverBar('light'))}${videoCard(350, 240, 200)}</div>
      <div style="display:grid;gap:20px;margin-top:70px">${videoCard(250, 300, 280)}${videoCard(250, 340, 140)}</div>
    </div>`));

  await render('screenshot-2-preview.png', 1280, 800, shell(1280, 800, `
    <div style="position:absolute;left:80px;top:190px;width:520px">
      ${headline('Paste a link, preview, save', 'Paste any pinterest.com/pin/… or pin.it/… link into the toolbar popup. Watch the video first, then download it as MP4.')}
    </div>
    ${frame(popupLight, 400, (800 - 632) / 2, 760)}`));

  await render('screenshot-3-dark.png', 1280, 800, shell(1280, 800, `
    <div style="position:absolute;left:80px;top:200px;width:430px">
      ${headline('Light and dark mode', 'Follows your system, or pick a theme yourself. Your recent downloads are always one click away.', true)}
    </div>
    ${frame(popupDark, 360, 100, 560)}
    <div style="position:absolute;left:950px;top:150px">${videoCard(270, 480, 330, hoverBar('dark', true))}</div>`, true));

  await render('screenshot-4-settings.png', 1280, 800, shell(1280, 800, `
    <div style="position:absolute;left:80px;top:200px;width:430px">
      ${headline('Your folder, your rules', 'Choose the download folder, ask where to save each file, turn the hover button on or off, and manage your recent list.')}
    </div>
    ${frame(optionsLight, 660, 60, 560)}`));

  await render('promo-small-440x280.png', 440, 280, shell(440, 280, `
    <div style="position:absolute;inset:0;display:flex;align-items:center;gap:20px;padding:0 34px">
      <img src="${ICON}" width="96" height="96">
      <div><div style="font:800 30px/1.08 ${FONT};letter-spacing:-.02em">MP4 Video<br>Downloader</div>
      <div style="font:500 17px/1.35 ${FONT};color:#5f5f5f;margin-top:8px">for Pinterest</div></div>
    </div>`));

  await render('promo-marquee-1400x560.png', 1400, 560, shell(1400, 560, `
    <div style="position:absolute;left:100px;top:110px;width:600px">
      ${headline('Pinterest videos, saved as MP4', 'Hover to download, preview pasted links, light and dark mode.')}
    </div>
    <div style="position:absolute;left:800px;top:70px;display:flex;align-items:flex-start;gap:22px">
      ${videoCard(240, 400, 10, hoverBar('light', true))}<div style="margin-top:60px">${videoCard(240, 330, 200)}</div>
    </div>`));

  await ctx.close();
  fs.rmSync(userDir, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exit(1); });
