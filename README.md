# 🛡️ Obsidian Security Newsroom

![Obsidian plugin version](https://img.shields.io/github/manifest-json/v/YOUR_GITHUB_USERNAME/obsidian-sec-newsroom?label=version)
![License](https://img.shields.io/github/license/YOUR_GITHUB_USERNAME/obsidian-sec-newsroom)
![Obsidian downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%22sec-newsroom%22%5D.downloads&label=downloads)

A dedicated security intelligence hub built into Obsidian. Aggregate curated RSS feeds from the most important sources in the industry, clip full web articles into your vault, and keep your threat intelligence notes organised — all without leaving your second brain.

---

## Features

- **Sidebar Newsroom panel** — persistent right-panel view showing all feeds at a glance
- **Category filtering** — tabs for Threat Intel, CVE, Research, Government, General, and Vendor
- **21 pre-configured feeds** — 8 enabled by default, 13 more ready to switch on
- **Save Note** — one click creates a clean Markdown note with full YAML frontmatter
- **Full Web Clipper** — fetches, parses, and converts any URL into a well-formatted note
- **Auto-refresh** — configurable background timer keeps feeds current
- **Custom feeds** — add any RSS/Atom feed with a name, URL, and category
- **Colour-coded badges** — per-category visual identity, light and dark theme aware

---

## Installation

### From the Obsidian Plugin Directory (recommended)

1. Open Obsidian → **Settings → Community plugins**
2. Disable Safe mode if prompted
3. Click **Browse** and search for **Security Newsroom**
4. Click **Install**, then **Enable**

### Manual

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/YOUR_GITHUB_USERNAME/obsidian-sec-newsroom/releases/latest)
2. Create the folder `.obsidian/plugins/sec-newsroom/` inside your vault
3. Copy the three files into that folder
4. Open **Settings → Community plugins**, reload the list, and enable **Security Newsroom**

---

## Building from Source

**Prerequisites:** Node.js ≥ 16, npm

```bash
git clone https://github.com/YOUR_GITHUB_USERNAME/obsidian-sec-newsroom
cd obsidian-sec-newsroom
npm install

# Development — watch mode with source maps
npm run dev

# Production — minified bundle
npm run build
```

---

## Default Feeds

### Enabled out of the box

| Feed | Category | Description |
|---|---|---|
| The Hacker News | Threat Intel | Daily breaking news on breaches, exploits, and threat actors |
| Krebs on Security | Research | Deep investigative reporting by Brian Krebs |
| Bleeping Computer | General | Technical news, ransomware tracker, and vulnerability reports |
| CISA Advisories | Government | Official US government cybersecurity advisories |
| Schneier on Security | Research | Analysis and commentary from Bruce Schneier |
| Dark Reading | General | Enterprise security news and analysis |
| OWASP Blog | Research | Web application security standards and research from OWASP |
| NVD CVE Recent | CVE | Newly published CVEs from the National Vulnerability Database |

### Available (enable in Settings)

| Feed | Category |
|---|---|
| NVD CVE Modified | CVE |
| Naked Security (Sophos) | Vendor |
| Security Week | General |
| Recorded Future | Threat Intel |
| US-CERT Alerts | Government |
| SANS Internet Stormcast | Research |
| Google Project Zero | Research |
| Mozilla Security Blog | Vendor |
| Microsoft MSRC | CVE |
| Red Hat Security | Vendor |
| Exploit Database | Threat Intel |
| Full Disclosure | Research |
| Packet Storm Security | Threat Intel |

---

## Usage

### Opening the Newsroom

- Click the **🛡️ shield icon** in the left ribbon, or
- Run the command `Security Newsroom: Open Security Newsroom` from the command palette (`Ctrl/Cmd + P`)

### Refreshing Feeds

- Click **⟳ Refresh** in the panel header
- Run `Security Newsroom: Refresh Security Newsroom feeds`
- Feeds auto-refresh on the interval set in Settings (default: 30 minutes)

### Saving an Article as a Note

Click **💾 Save Note** on any card. A file is created at `Security/News/<date> - <title>.md`:

```markdown
---
title: "Article Title"
source: "https://..."
feed: "The Hacker News"
category: "Threat Intel"
date: 2025-06-01
tags: [security, news, threat-intel]
---

# Article Title

> **Source:** [The Hacker News](https://...)
> **Published:** 1 June 2025

Article summary...

[Read full article →](https://...)
```

### Clipping a Full Web Page

| Method | How |
|---|---|
| From the panel | Click **📎 Full Clip** on any article card |
| Toolbar button | Click **📎 Clip** in the newsroom header |
| Command palette | `Security Newsroom: Clip URL to note` |
| From editor | Select a URL, then run `Security Newsroom: Clip URL from selection` |

Clips are saved to `Security/Clips/<date> - <title>.md` with full metadata frontmatter and the article body converted to clean Markdown.

---

## Settings

| Setting | Default | Description |
|---|---|---|
| News folder | `Security/News` | Where saved article stubs are created |
| Clips folder | `Security/Clips` | Where full web clips are saved |
| Articles per feed | `5` | Max articles fetched per source (1–20) |
| Auto-refresh interval | `30` min | Set to 0 to disable (range: 0–120 min) |
| Feed toggles | — | Enable/disable any feed |
| Add new feed | — | Add any RSS/Atom URL with name and category |

### Adding a Custom Feed

1. **Settings → Security Newsroom → + Add Feed**
2. Enter the feed name, RSS/Atom URL, and a category label
3. Click **Add Feed**

**Some feeds worth adding:**

```
# UK / EU Government
https://www.ncsc.gov.uk/api/1/services/v1/report-rss-feed.xml   (UK NCSC)
https://www.cert.europa.eu/publications/security-advisories/rss  (EU CERT)
https://www.asd.gov.au/feed                                       (Australian ASD)

# Vendor threat intel
https://www.crowdstrike.com/blog/feed/
https://securelist.com/feed/
https://www.sentinelone.com/blog/feed/
```

---

## Commands

| Command | Description |
|---|---|
| `Security Newsroom: Open Security Newsroom` | Opens/focuses the sidebar panel |
| `Security Newsroom: Refresh Security Newsroom feeds` | Fetches all enabled feeds |
| `Security Newsroom: Clip URL to note` | Opens the URL clip dialog |
| `Security Newsroom: Clip URL from selection` | Clips the selected URL in the editor |

---

## Troubleshooting

**Feeds not loading** — Some feeds block requests without a browser user-agent. Open the developer console (`Ctrl/Cmd + Shift + I`) to see the specific error for that feed.

**Web clipper returns empty content** — Sites that rely on JavaScript rendering (SPAs) won't work, as the clipper fetches raw HTML. Copy the article text manually for those cases.

**Build errors about `Symbol.iterator`** — Ensure `tsconfig.json` includes `"DOM.Iterable"` in the `lib` array.

**Notes not appearing** — Check that folder paths in settings don't start with `/`.

---

## Contributing

Pull requests are welcome. To propose a new default feed, edit the `DEFAULT_FEEDS` array in `main.ts` and verify the RSS URL is publicly accessible.

---

## Licence

[MIT](LICENSE) © Bloodstiller
