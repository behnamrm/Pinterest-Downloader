/*
 * Offscreen document: downloads the selected pins' files and packs them into
 * one ZIP. It exists because a service worker cannot create blob: URLs.
 */
(() => {
  'use strict';
  const Z = globalThis.PvdZip;
  const PARALLEL = 3;
  const urls = new Set();

  function isAllowed(url) {
    try {
      const u = new URL(url);
      return u.protocol === 'https:' && /(^|\.)pinimg\.com$/i.test(u.hostname);
    } catch {
      return false;
    }
  }

  async function build({ jobId, files }) {
    const results = new Array(files.length);
    const failed = [];
    let next = 0;
    let done = 0;
    const progress = () => chrome.runtime.sendMessage({ type: 'pvd:zipProgress', jobId, done, total: files.length }).catch(() => {});

    async function worker() {
      while (next < files.length) {
        const i = next++;
        const f = files[i];
        try {
          if (!isAllowed(f.url)) throw new Error('unexpected URL');
          const res = await fetch(f.url, { credentials: 'omit' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          results[i] = { name: f.name, data: new Uint8Array(await res.arrayBuffer()), date: new Date() };
        } catch {
          failed.push(f.name);
        }
        done++;
        progress();
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, files.length) }, worker));

    const entries = results.filter(Boolean);
    if (!entries.length) return { ok: false, error: 'None of the files could be downloaded.' };
    const names = Z.uniqueNames(entries.map((e) => e.name));
    entries.forEach((e, i) => { e.name = names[i]; });
    const blob = new Blob(Z.buildZip(entries), { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    urls.add(url);
    return { ok: true, url, size: blob.size, count: entries.length, failed };
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || !msg || msg.target !== 'offscreen') return false;
    if (msg.type === 'zip-build') {
      build(msg).then(sendResponse, (e) => sendResponse({ ok: false, error: (e && e.message) || String(e) }));
      return true;
    }
    if (msg.type === 'zip-revoke') {
      if (urls.delete(msg.url)) URL.revokeObjectURL(msg.url);
      sendResponse({ ok: true, open: urls.size });
    }
    return false;
  });
})();
