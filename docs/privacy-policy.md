---
title: Downloader for Pinterest (Videos, Photos & Pins) – Privacy Policy
---

# Downloader for Pinterest (Videos, Photos & Pins) – Privacy Policy

_Last updated: December 13, 2026_

Downloader for Pinterest (Videos, Photos & Pins) ("the extension") is a Chrome extension that downloads videos (as MP4 files) and photos from Pinterest pins, one at a time or several together as a ZIP file.

## Summary

**The extension does not collect, store, sell or share any personal data.** It has no servers, no analytics, no ads and no tracking.

## What the extension accesses, and why

| What | Why | Where it goes |
|---|---|---|
| The address of the Pinterest page or pin link you choose to download | To find the pin's ID | Stays in your browser |
| Public pin information from `pinterest.com` (title, thumbnail, video and photo links) | To find the video or photo files for the pin | Requested directly from Pinterest; stays in your browser |
| The video or photo files from `pinimg.com` | To save them to your computer | Saved by Chrome to your Downloads folder |
| The files of pins you select for a ZIP | To pack them into one ZIP file | Packed inside your browser (in an offscreen extension page), then saved by Chrome to your Downloads folder |
| Your settings (download folder, "Ask where to save", theme, hover buttons for videos and photos on/off, "Remember recent downloads") | To remember your preferences | Stored with `chrome.storage.sync` in your own Google account's Chrome sync data |
| Your recent downloads list (pin title, thumbnail link, pin link, video or photo link, size, time) | To show the "Recent downloads" list in the popup | Stored with `chrome.storage.local`, only on this computer. You can turn it off or clear it in Settings |

When the extension asks Pinterest for pin information, your browser sends that request to Pinterest the same way Pinterest's own website does, including your normal Pinterest cookies if you are logged in. Pinterest's own [privacy policy](https://policy.pinterest.com/privacy-policy) covers those requests. The extension never reads, stores or sends your cookies or login details anywhere.

## What the extension does **not** do

- It does not run on websites other than Pinterest (it only reads a link when you right-click it and choose the extension's menu item).
- It does not record your browsing history.
- It does not send any data to the developer or to any third party.
- It does not load or run code from the internet; all code ships inside the extension package.

## Permissions

- **downloads** – to save the video, photo or ZIP file to your computer.
- **storage** – to remember your settings and your recent-downloads list.
- **contextMenus** – to add the extension's items to the right-click menu on Pinterest.
- **offscreen** – to build ZIP files inside your browser when you download several pins at once.
- **Access to pinterest.com, pin.it and pinimg.com** – to read pin information, expand pin.it short links and fetch the video and photo files.

## Children

The extension is not directed at children under 13 and collects no information from anyone.

## Changes

If this policy changes, the new version will be published at this address with a new "Last updated" date.

## Contact

Questions? Open an issue at the project's GitHub repository: <https://github.com/behnamrm/Pinterest-Downloader/issues>
