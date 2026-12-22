# Chrome Web Store listing – copy & paste text

Everything below goes into the Chrome Web Store Developer Dashboard. Field names match the dashboard.

---

## Store listing tab

**Name** (comes from manifest.json):
```
Downloader for Pinterest (Videos, Photos & Pins)
```

**Summary / short description** (comes from manifest.json, max 132 chars):
```
Download Pinterest videos as MP4 and photos in full size. Select many pins as one ZIP. Hover to download, link preview, dark mode.
```

**Description:**
```
Downloader for Pinterest saves Pinterest videos as standard MP4 files and photos in their original size. Select many pins at once and get them all in one ZIP file.

WHAT'S NEW IN 1.2.1
Bug fixes:
• The download button now stays on the right video when you scroll. Before, it could stay on the video you pointed at before scrolling, or drift away from the video on pin pages and in the recommended videos below a pin.
• The download button no longer covers Pinterest's search bar. When a video scrolls up under the bar, the button moves down with the part of the video you can still see, and it hides when too little of the video is left.
• The "Download started" message and the pin selection mode also stay in place while you scroll.

The redesigned extension (since version 1.1) also brings:
• Hover download button: point at any video to see its quality, size and length, then download it in one click.
• Pin downloader: paste a pin link into the toolbar popup and preview the video or photo before you download it.
• Select pins: tick up to 50 pins on a page and download them all as one ZIP file.
• Full-size photo downloads, including carousels and idea pins.
• Recent downloads: open the folder, download again, or remove items from the list.
• Night mode: light, dark, or follow your system.
• Settings: choose your download folder, ask where to save each file, turn the hover buttons for videos and photos on or off, and choose whether to remember recent downloads.
• A new look with a fresh icon.

HOW IT WORKS
• Point at any video on Pinterest: a small "Download video" bar appears with its quality, size and length. One click saves the MP4.
• Photos: right-click a photo and choose "Download this photo (full size)", or turn on the photo hover button in Settings.
• Many pins at once: click the toolbar icon and choose "Select pins on this page", tick the pins you want (up to 50) and click "Download ZIP". Each pin's video is saved, or its photos if it has no video.
• Or paste a pinterest.com/pin/… or pin.it/… link into the toolbar popup. Preview the video or photo right in the popup, then download it.
• Or right-click any pin link and choose "Download from this Pinterest pin".

FEATURES
• Real MP4 files (H.264 video + AAC audio) that play on Windows, macOS, phones and video editors.
• Photos in their original, full resolution (JPG, PNG, WEBP or GIF).
• Carousel and idea pins: download one photo or clip, or all of them.
• Select many pins and download them as one ZIP file.
• Preview before you download.
• Recent downloads list: open the folder, download again, or remove from the list.
• Choose your download folder inside Downloads, or ask where to save each file.
• Light and dark mode (or follow your system).
• Works with pin.it short links and Pinterest country sites (pinterest.co.uk, pinterest.de, pinterest.fr, …).

PRIVACY
The extension has no servers, no analytics, no ads and no tracking. It only talks to Pinterest to find the video or photo and saves the file with Chrome's download manager. ZIP files are built inside your browser. Your settings and recent-downloads list stay in your browser. Nothing about you is collected or shared.

NOTES
• Videos that a pin only links to on other websites (for example YouTube) are not supported.
• Please download only videos and photos you own or have permission to save, and respect creators' rights.

This extension is an independent project and is not affiliated with, endorsed or sponsored by Pinterest, Inc. Pinterest is a trademark of Pinterest, Inc.
```

**Category:** `Tools` (alternative: `Photos`)

**Language:** English

**Graphic assets** (all in the `store/` folder):

| Dashboard field | File |
|---|---|
| Store icon (128×128) | `store/store-icon-128.png` |
| Screenshots (1280×800, upload in this order) | `store/screenshot-1-hover.png`, `store/screenshot-2-preview.png`, `store/screenshot-3-zip.png`, `store/screenshot-4-dark.png`, `store/screenshot-5-settings.png` |
| Small promo tile (440×280) | `store/promo-small-440x280.png` |
| Marquee promo tile (1400×560, optional) | `store/promo-marquee-1400x560.png` |

**Official URL:** leave empty (needs a verified domain).
**Homepage URL:** `https://github.com/behnamrm/Pinterest-Downloader`
**Support URL:** `https://github.com/behnamrm/Pinterest-Downloader/issues`

---

## Privacy practices tab

**Single purpose description:**
```
This extension downloads the videos and photos of Pinterest pins to the user's computer (videos as MP4, photos in full size, or many pins together as one ZIP file). Every feature (in-page download buttons, pin selection, toolbar popup, right-click menu) serves that one purpose.
```

**Permission justifications:**

`downloads`
```
Used to save the Pinterest video, photo or ZIP file the user chose through Chrome's download manager.
```

`storage`
```
Stores the user's preferences (download folder, ask where to save, theme, hover buttons on/off) and, on this computer only, the list of recent downloads shown in the popup.
```

`contextMenus`
```
Adds right-click menu items on Pinterest: "Download from this Pinterest pin", "Download this photo (full size)" and "Select pins to download as ZIP".
```

`offscreen`
```
When the user downloads several selected pins as one ZIP file, an offscreen document fetches those files from Pinterest's CDN and packs them into the ZIP inside the browser (a service worker cannot create the file link needed to save it). Nothing is sent anywhere else.
```

Host permissions (`https://*.pinterest.com/*`, `https://pin.it/*`, `https://*.pinimg.com/*`) and content scripts on Pinterest sites:
```
pinterest.com (and Pinterest country domains): the content script adds the download buttons and the pin-selection mode to Pinterest pages, and the extension reads the public pin information (title, video and photo links) needed to find the files.
pin.it: expands Pinterest short links the user pastes into the popup to the full pin address.
pinimg.com: Pinterest's video and image CDN; used to check that a file exists and to fetch the files the user puts into a ZIP.
The extension does not run on any other website.
```

**Are you using remote code?** `No, I am not using remote code.`

**Data usage** – tick **nothing** in the "collects or uses" list (the extension collects no user data), then tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:**
```
https://behnamrm.github.io/Pinterest-Downloader/privacy-policy
```
(after enabling GitHub Pages – see PUBLISHING.md, step 2)

---

## Distribution tab

- Visibility: **Public** (or **Unlisted** for a soft launch)
- Regions: All regions
- Pricing: Free
