# Downloader for Pinterest (Videos, Photos & Pins)

A Chrome extension (Manifest V3) that downloads Pinterest videos as **MP4** files and photos in full size, one at a time or many pins together as a **ZIP**.

![Screenshot](store/screenshot-1-hover.png)

## Features

- **Hover to download:** point at any Pinterest video and a "Download video" bar appears with quality, size and length.
- **Photos:** original-size photos (carousels and idea pins too). Right-click a photo, use the popup, or turn on the photo hover bar in Settings (off by default).
- **Select pins → ZIP:** choose "Select pins on this page" in the popup (or the right-click menu), tick up to 50 pins and click **Download ZIP**. Each pin's video is saved, or its photos if it has no video. The ZIP is built in the browser by an offscreen document.
- **Toolbar popup:** paste any `pinterest.com/pin/…` or `pin.it/…` link, preview the video or photo, then download it.
- **Recent downloads:** show in folder, download again, remove; can be turned off or cleared.
- **Settings page:** download folder (inside Downloads), ask where to save, theme (system/light/dark), hover bar for videos and for photos on/off.
- Right-click menu: *Download from this Pinterest pin*, *Download this photo (full size)*, *Select pins to download as ZIP*.
- Idea pins with several clips: download one or all.
- Picks the best H.264 + AAC MP4 (plays everywhere); falls back to deriving the MP4 from the stream if the pin only lists HLS.
- Clean file names from the pin title (hashtags/emoji removed).
- No servers, no analytics, no remote code. See the [privacy policy](docs/privacy-policy.md).

## Install for testing

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. Open a Pinterest video pin and click **Download video**, or open the popup and choose **Select pins on this page**.

## Publish to the Chrome Web Store

See **[PUBLISHING.md](PUBLISHING.md)** for the step-by-step guide and **[store/listing.md](store/listing.md)** for all the text to paste. The upload file is `dist/pinterest-mp4-downloader-<version>.zip`.

## How it works

1. The pin ID is taken from the page URL or link (`/pin/<id>/`, `/pin/<slug>--<id>/`, or a `pin.it` short link, which is expanded).
2. The pin's data is requested from Pinterest's own web API (`/resource/PinResource/get/`). From the content script this runs with the user's Pinterest session, so pins visible to the user work too.
3. Every `video_list` in the pin (regular videos, idea pin pages, carousels) is collected, and so is every photo (carousel slides, idea pin pages, or the main image), using the original size. If the API fails, video URLs and the `og:image` are pulled from the pin page HTML instead.
4. For each clip, the best H.264 MP4 is chosen (`V_720P`, `V_EXP*` …). If only an HLS stream is listed, the matching `/720p/…mp4` is derived and checked with a `HEAD` request. HEVC files are the last resort.
5. `chrome.downloads` saves the file.

## Project layout

```
extension/            ← the extension (this folder is what gets zipped)
  manifest.json
  background.js       service worker: resolve pins, start downloads, ZIP jobs, context menu
  lib/resolver.js     pin ID parsing, Pinterest API/HTML parsing, photos, quality ranking, file names
  lib/settings.js     settings, theme, recent-downloads list, formatting helpers
  lib/zip.js          small ZIP writer (stored, no compression)
  content/            hover download bar, select-pins mode and toast on Pinterest
  offscreen/          fetches the selected files and builds the ZIP (blob URL)
  popup/              toolbar popup (link preview, select pins, recent downloads)
  options/            settings page
  ui/base.css         shared light/dark theme
  icons/
store/                Web Store images + listing text
docs/                 privacy policy (for GitHub Pages)
scripts/              package.sh (build ZIP), icon and store-image generators
tests/                unit tests (node --test)
```

## Development

```bash
npm test                 # unit tests (Node 18+)
./scripts/package.sh     # build dist/pinterest-mp4-downloader-<version>.zip
python3 scripts/make_icons.py                   # regenerate the watercolor icons (Pillow + NumPy)
scripts/fetch_stock.sh                          # download the free stock clips used in store images
node scripts/make_store_assets.js               # regenerate store images (Playwright)
```

## Disclaimer

This extension is not affiliated with, endorsed or sponsored by Pinterest, Inc. Download only videos you own or have permission to save.

## Image credits

The videos shown in the store screenshots are free stock footage from
[Mixkit](https://mixkit.co) under the Mixkit Stock Video Free License. They are
downloaded by `scripts/fetch_stock.sh` and are not included in this repository.
