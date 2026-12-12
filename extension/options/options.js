/* settings page */
(() => {
  'use strict';
  const S = globalThis.PvdSettings;
  const $ = (id) => document.getElementById(id);
  let savedTimer = null;

  S.bindTheme();

  function flashSaved() {
    $('saved').textContent = 'Saved';
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { $('saved').textContent = ''; }, 1600);
  }

  async function save(patch) {
    const s = await S.save(patch);
    flashSaved();
    return s;
  }

  function updatePathPreview(folder) {
    const clean = S.sanitizeFolder(folder);
    $('path-preview').textContent = `Downloads/${clean ? `${clean}/` : ''}video-title-1234567890.mp4`;
  }

  async function updateRecentCount() {
    const n = (await S.getRecent()).length;
    $('recent-count').textContent = n ? `${n} item${n === 1 ? '' : 's'} in the list.` : 'The list is empty.';
    $('clear').disabled = n === 0;
  }

  async function init() {
    const s = await S.load();

    for (const r of document.querySelectorAll('input[name="theme"]')) {
      r.checked = r.value === s.theme;
      r.addEventListener('change', () => { if (r.checked) save({ theme: r.value }); });
    }

    const folder = $('folder');
    folder.value = s.folder;
    updatePathPreview(s.folder);
    let t = null;
    folder.addEventListener('input', () => {
      updatePathPreview(folder.value);
      clearTimeout(t);
      t = setTimeout(() => save({ folder: folder.value }), 500);
    });
    folder.addEventListener('change', async () => {
      const next = await save({ folder: folder.value });
      folder.value = next.folder; // show the cleaned-up name
      updatePathPreview(next.folder);
    });

    for (const key of ['saveAs', 'hoverPopup', 'hoverPhotos', 'keepHistory']) {
      $(key).checked = s[key];
      $(key).addEventListener('change', (e) => save({ [key]: e.target.checked }));
    }

    $('open-chrome-downloads').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://settings/downloads' }));
    $('clear').addEventListener('click', async () => {
      await S.clearRecent();
      updateRecentCount();
      flashSaved();
    });
    updateRecentCount();
  }

  init();
})();
