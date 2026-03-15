import {
  App,
  Modal,
  normalizePath,
  Notice,
  Plugin,
  PluginSettingTab,
  requestUrl,
  Setting,
  TFile,
  WorkspaceLeaf,
  ItemView,
} from 'obsidian';
import Parser from 'rss-parser';

// ─────────────────────────────────────────────
//  Constants & Types
// ─────────────────────────────────────────────

const VIEW_TYPE_NEWSROOM = 'sec-newsroom-view';

interface FeedConfig {
  name: string;
  url: string;
  category: string;
  enabled: boolean;
}

interface FeedItem {
  title: string;
  link: string;
  pubDate?: string;
  contentSnippet?: string;
  feedName: string;
  category: string;
}

interface SecNewsSettings {
  feeds: FeedConfig[];
  newsFolder: string;
  clipFolder: string;
  maxArticlesPerFeed: number;
  refreshInterval: number; // minutes, 0 = manual only
}

const DEFAULT_FEEDS: FeedConfig[] = [
  // ── Enabled by default ───────────────────────────────────────────────────
  { name: 'The Hacker News',         url: 'https://thehackernews.com/rss.xml',                         category: 'Threat Intel', enabled: true  },
  { name: 'Krebs on Security',       url: 'https://krebsonsecurity.com/feed/',                          category: 'Research',     enabled: true  },
  { name: 'Bleeping Computer',       url: 'https://www.bleepingcomputer.com/feed/',                     category: 'General',      enabled: true  },
  { name: 'CISA Advisories',         url: 'https://www.cisa.gov/cybersecurity-advisories/all.xml',      category: 'Government',   enabled: true  },
  { name: 'Schneier on Security',    url: 'https://www.schneier.com/feed/atom/',                        category: 'Research',     enabled: true  },
  { name: 'Dark Reading',            url: 'https://www.darkreading.com/rss.xml',                        category: 'General',      enabled: true  },
  { name: 'OWASP Blog',              url: 'https://owasp.org/feed.xml',                                 category: 'Research',     enabled: true  },
  { name: 'NVD CVE Recent',          url: 'https://nvd.nist.gov/feeds/xml/cve/misc/nvd-rss.xml',        category: 'CVE',          enabled: true  },
  // ── Disabled by default (enable in settings) ────────────────────────────
  { name: 'NVD CVE Modified',        url: 'https://nvd.nist.gov/feeds/xml/cve/misc/nvd-rss-analyzed.xml', category: 'CVE',       enabled: false },
  { name: 'Naked Security',          url: 'https://nakedsecurity.sophos.com/feed/',                     category: 'Vendor',       enabled: false },
  { name: 'Security Week',           url: 'https://www.securityweek.com/feed/',                         category: 'General',      enabled: false },
  { name: 'Recorded Future',         url: 'https://www.recordedfuture.com/feed',                        category: 'Threat Intel', enabled: false },
  { name: 'US-CERT Alerts',          url: 'https://www.cisa.gov/uscert/ncas/alerts.xml',                category: 'Government',   enabled: false },
  { name: 'SANS Internet Stormcast', url: 'https://isc.sans.edu/rssfeed_full.xml',                      category: 'Research',     enabled: false },
  { name: 'Google Project Zero',     url: 'https://googleprojectzero.blogspot.com/feeds/posts/default', category: 'Research',     enabled: false },
  { name: 'Mozilla Security Blog',   url: 'https://blog.mozilla.org/security/feed/',                    category: 'Vendor',       enabled: false },
  { name: 'Microsoft MSRC',          url: 'https://api.msrc.microsoft.com/update-guide/rss',            category: 'CVE',          enabled: false },
  { name: 'Red Hat Security',        url: 'https://www.redhat.com/en/rss/blog/channel/security',        category: 'Vendor',       enabled: false },
  { name: 'Exploit Database',        url: 'https://www.exploit-db.com/rss.xml',                         category: 'Threat Intel', enabled: false },
  { name: 'Full Disclosure',         url: 'https://seclists.org/rss/fulldisclosure.rss',                category: 'Research',     enabled: false },
  { name: 'Packet Storm Security',   url: 'https://rss.packetstormsecurity.com/',                       category: 'Threat Intel', enabled: false },
];

const DEFAULT_SETTINGS: SecNewsSettings = {
  feeds: DEFAULT_FEEDS,
  newsFolder:  'Security/News',
  clipFolder:  'Security/Clips',
  maxArticlesPerFeed: 5,
  refreshInterval: 30,
};

// Category colour map (maps to CSS classes)
const CATEGORY_COLOURS: Record<string, string> = {
  'Threat Intel': 'red',
  'Research':     'purple',
  'General':      'blue',
  'Government':   'green',
  'Vendor':       'orange',
  'CVE':          'yellow',
};

// ─────────────────────────────────────────────
//  Newsroom Sidebar View
// ─────────────────────────────────────────────

class NewsroomView extends ItemView {
  plugin: SecNewsPlugin;
  articles: FeedItem[] = [];
  activeCategory = 'All';
  isLoading = false;

  constructor(leaf: WorkspaceLeaf, plugin: SecNewsPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType()    { return VIEW_TYPE_NEWSROOM; }
  getDisplayText() { return 'Security Newsroom'; }
  getIcon()        { return 'shield'; }

  async onOpen()  { this.render(); await this.fetchAll(); }
  async onClose() { /* nothing */ }

  // ── helpers ──────────────────────────────────

  private get container(): HTMLElement {
    return this.containerEl.children[1] as HTMLElement;
  }

  private categories(): string[] {
    const cats = new Set<string>(['All']);
    this.plugin.settings.feeds
      .filter(f => f.enabled)
      .forEach(f => cats.add(f.category));
    return [...cats];
  }

  private filteredArticles(): FeedItem[] {
    return this.activeCategory === 'All'
      ? this.articles
      : this.articles.filter(a => a.category === this.activeCategory);
  }

  // ── render ───────────────────────────────────

  render() {
    const c = this.container;
    c.empty();
    c.addClass('snr-root');

    this.renderHeader(c);
    this.renderTabs(c);
    this.renderArticles(c);
  }

  private renderHeader(root: HTMLElement) {
    const header = root.createEl('div', { cls: 'snr-header' });

    header.createEl('div', { cls: 'snr-header-title' }, el => {
      el.createEl('span', { cls: 'snr-shield', text: '🛡️' });
      el.createEl('span', { text: 'Security Newsroom' });
    });

    const controls = header.createEl('div', { cls: 'snr-controls' });

    const clipBtn = controls.createEl('button', { cls: 'snr-btn', text: '📎 Clip' });
    clipBtn.title = 'Clip a web page to a note';
    clipBtn.onclick = () => new ClipUrlModal(this.plugin.app, this.plugin).open();

    const refreshBtn = controls.createEl('button', {
      cls: `snr-btn snr-btn-primary${this.isLoading ? ' snr-btn-loading' : ''}`,
      text: this.isLoading ? '⟳ Loading…' : '⟳ Refresh',
    });
    refreshBtn.disabled = this.isLoading;
    refreshBtn.onclick = () => this.fetchAll();
  }

  private renderTabs(root: HTMLElement) {
    const tabs = root.createEl('div', { cls: 'snr-tabs' });
    this.categories().forEach(cat => {
      const tab = tabs.createEl('button', { cls: 'snr-tab', text: cat });
      if (cat === this.activeCategory) tab.addClass('active');
      tab.onclick = () => { this.activeCategory = cat; this.render(); };
    });
  }

  private renderArticles(root: HTMLElement) {
    const list = root.createEl('div', { cls: 'snr-list' });

    if (this.isLoading) {
      list.createEl('div', { cls: 'snr-empty', text: '⟳  Fetching latest threat intelligence…' });
      return;
    }

    const items = this.filteredArticles();
    if (items.length === 0) {
      list.createEl('div', { cls: 'snr-empty', text: 'No articles yet — click Refresh to load feeds.' });
      return;
    }

    items.forEach(article => this.renderCard(list, article));
  }

  private renderCard(list: HTMLElement, article: FeedItem) {
    const card = list.createEl('div', { cls: 'snr-card' });

    // Meta row
    const meta = card.createEl('div', { cls: 'snr-card-meta' });
    const colour = CATEGORY_COLOURS[article.category] ?? 'blue';
    meta.createEl('span', {
      cls: `snr-badge snr-badge-${colour}`,
      text: article.category,
    });
    meta.createEl('span', { cls: 'snr-source', text: article.feedName });
    if (article.pubDate) {
      const d = new Date(article.pubDate);
      meta.createEl('span', {
        cls: 'snr-date',
        text: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      });
    }

    // Title
    const titleEl = card.createEl('a', { cls: 'snr-card-title', text: article.title });
    titleEl.href = article.link;
    titleEl.onclick = (e) => { e.preventDefault(); window.open(article.link, '_blank'); };

    // Snippet
    if (article.contentSnippet) {
      card.createEl('p', {
        cls: 'snr-card-snippet',
        text: article.contentSnippet.slice(0, 200) + '…',
      });
    }

    // Actions
    const actions = card.createEl('div', { cls: 'snr-card-actions' });

    const saveBtn = actions.createEl('button', { cls: 'snr-btn snr-btn-sm', text: '💾 Save Note' });
    saveBtn.onclick = () => this.plugin.saveArticleAsNote(article);

    const fullClipBtn = actions.createEl('button', { cls: 'snr-btn snr-btn-sm', text: '📎 Full Clip' });
    fullClipBtn.onclick = () => this.plugin.clipUrl(article.link, article.title);
  }

  // ── data fetching ─────────────────────────────

  async fetchAll() {
    this.isLoading = true;
    this.render();
    this.articles = [];

    const parser = new Parser({
      customFields: {
        item: [['content:encoded', 'contentEncoded'], ['dc:creator', 'creator']],
      },
    });

    const enabled = this.plugin.settings.feeds.filter(f => f.enabled);

    await Promise.allSettled(
      enabled.map(async (feed) => {
        try {
          const resp = await requestUrl({ url: feed.url });
          const parsed = await parser.parseString(resp.text);
          parsed.items.slice(0, this.plugin.settings.maxArticlesPerFeed).forEach(item => {
            this.articles.push({
              title:          item.title          ?? 'Untitled',
              link:           item.link           ?? '',
              pubDate:        item.pubDate ?? item.isoDate,
              contentSnippet: item.contentSnippet,
              feedName:       feed.name,
              category:       feed.category,
            });
          });
        } catch (err) {
          console.error(`[SecNewsroom] Failed to fetch ${feed.name}:`, err);
        }
      })
    );

    // Sort newest-first
    this.articles.sort((a, b) => {
      const ta = a.pubDate ? new Date(a.pubDate).getTime() : 0;
      const tb = b.pubDate ? new Date(b.pubDate).getTime() : 0;
      return tb - ta;
    });

    this.isLoading = false;
    this.render();
    new Notice(`🛡️ Newsroom: loaded ${this.articles.length} articles`);
  }
}

// ─────────────────────────────────────────────
//  Clip URL Modal
// ─────────────────────────────────────────────

class ClipUrlModal extends Modal {
  plugin: SecNewsPlugin;

  constructor(app: App, plugin: SecNewsPlugin) {
    super(app);
    this.plugin = plugin;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.createEl('h2', { text: '📎 Clip Web Page' });

    let urlValue = '';

    new Setting(contentEl)
      .setName('URL')
      .setDesc('Paste the URL you want to clip into a note')
      .addText(text => {
        text.setPlaceholder('https://example.com/article');
        text.onChange(v => urlValue = v.trim());
        text.inputEl.addEventListener('keydown', async (e) => {
          if (e.key === 'Enter') await this.doClip(urlValue);
        });
        setTimeout(() => text.inputEl.focus(), 50);
      });

    new Setting(contentEl)
      .addButton(btn =>
        btn.setButtonText('Clip Page')
           .setCta()
           .onClick(() => this.doClip(urlValue))
      );
  }

  private async doClip(url: string) {
    if (!url) { new Notice('Please enter a URL'); return; }
    this.close();
    await this.plugin.clipUrl(url);
  }

  onClose() { this.contentEl.empty(); }
}

// ─────────────────────────────────────────────
//  Add Feed Modal
// ─────────────────────────────────────────────

class AddFeedModal extends Modal {
  plugin:  SecNewsPlugin;
  onAdded: () => void;

  constructor(app: App, plugin: SecNewsPlugin, onAdded: () => void) {
    super(app);
    this.plugin  = plugin;
    this.onAdded = onAdded;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.createEl('h2', { text: 'Add RSS Feed' });

    let name = '', url = '', category = 'General';

    new Setting(contentEl).setName('Feed name').addText(t => t.onChange(v => name = v));
    new Setting(contentEl).setName('Feed URL').addText(t => {
      t.setPlaceholder('https://example.com/feed.xml');
      t.onChange(v => url = v.trim());
    });
    new Setting(contentEl).setName('Category').addText(t => {
      t.setPlaceholder('e.g. Research, Threat Intel, General');
      t.setValue(category);
      t.onChange(v => category = v);
    });

    new Setting(contentEl).addButton(btn =>
      btn.setButtonText('Add Feed')
         .setCta()
         .onClick(async () => {
           if (!name || !url) { new Notice('Name and URL are required'); return; }
           this.plugin.settings.feeds.push({ name, url, category, enabled: true });
           await this.plugin.saveSettings();
           new Notice(`Feed added: ${name}`);
           this.onAdded();
           this.close();
         })
    );
  }

  onClose() { this.contentEl.empty(); }
}

// ─────────────────────────────────────────────
//  Main Plugin
// ─────────────────────────────────────────────

export default class SecNewsPlugin extends Plugin {
  settings: SecNewsSettings;
  private refreshTimer: number | null = null;

  // ── lifecycle ────────────────────────────────

  async onload() {
    await this.loadSettings();

    // Sidebar view
    this.registerView(VIEW_TYPE_NEWSROOM, leaf => new NewsroomView(leaf, this));

    // Ribbon icon
    this.addRibbonIcon('shield', 'Security Newsroom', () => this.activateView());

    // Commands
    this.addCommand({
      id:   'open-security-newsroom',
      name: 'Open Security Newsroom',
      callback: () => this.activateView(),
    });

    this.addCommand({
      id:   'clip-url',
      name: 'Clip URL to note',
      callback: () => new ClipUrlModal(this.app, this).open(),
    });

    this.addCommand({
      id:             'clip-selection',
      name:           'Clip URL from selection',
      editorCallback: async (editor) => {
        const sel = editor.getSelection().trim();
        if (sel.startsWith('http')) {
          await this.clipUrl(sel);
        } else {
          new ClipUrlModal(this.app, this).open();
        }
      },
    });

    this.addCommand({
      id:   'refresh-newsroom',
      name: 'Refresh Security Newsroom feeds',
      callback: async () => {
        await this.activateView();
        const view = this.getView();
        if (view) await view.fetchAll();
      },
    });

    this.addSettingTab(new SecNewsSettingTab(this.app, this));
    this.startAutoRefresh();
  }

  onunload() {
    this.stopAutoRefresh();
  }

  // ── settings ─────────────────────────────────

  async loadSettings() {
    const saved = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, saved);
    if (!this.settings.feeds?.length) this.settings.feeds = DEFAULT_FEEDS;
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.startAutoRefresh();
  }

  // ── auto-refresh ──────────────────────────────

  startAutoRefresh() {
    this.stopAutoRefresh();
    const ms = this.settings.refreshInterval * 60_000;
    if (ms > 0) {
      this.refreshTimer = window.setInterval(() => {
        this.getView()?.fetchAll();
      }, ms);
    }
  }

  stopAutoRefresh() {
    if (this.refreshTimer !== null) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  // ── view helpers ─────────────────────────────

  async activateView() {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE_NEWSROOM)[0];
    if (!leaf) {
      leaf = workspace.getRightLeaf(false) ?? workspace.getLeaf(true);
      await leaf.setViewState({ type: VIEW_TYPE_NEWSROOM, active: true });
    }
    workspace.revealLeaf(leaf);
  }

  getView(): NewsroomView | null {
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_NEWSROOM);
    return leaves.length ? (leaves[0].view as NewsroomView) : null;
  }

  // ── save article as note ─────────────────────

  async saveArticleAsNote(article: FeedItem) {
    await this.ensureFolder(this.settings.newsFolder);
    const date      = new Date().toISOString().split('T')[0];
    const safeTitle = sanitiseFilename(article.title).slice(0, 80);
    const path      = normalizePath(`${this.settings.newsFolder}/${date} - ${safeTitle}.md`);
    const tag       = article.category.toLowerCase().replace(/\s+/g, '-');

    const content = [
      '---',
      `title: "${article.title.replace(/"/g, "'")}"`,
      `source: "${article.link}"`,
      `feed: "${article.feedName}"`,
      `category: "${article.category}"`,
      `date: ${date}`,
      `tags: [security, news, ${tag}]`,
      '---',
      '',
      `# ${article.title}`,
      '',
      `> **Source:** [${article.feedName}](${article.link})  `,
      `> **Published:** ${article.pubDate ? new Date(article.pubDate).toLocaleDateString() : date}`,
      '',
      article.contentSnippet ?? '',
      '',
      `[Read full article →](${article.link})`,
    ].join('\n');

    const file = await this.app.vault.create(path, content);
    new Notice(`Saved: ${safeTitle}`);
    if (file instanceof TFile) {
      await this.app.workspace.getLeaf(true).openFile(file);
    }
  }

  // ── web clipper ──────────────────────────────

  async clipUrl(url: string, suggestedTitle?: string) {
    const notice = new Notice('📎 Clipping page…', 0);
    try {
      const resp = await requestUrl({ url });
      const doc  = new DOMParser().parseFromString(resp.text, 'text/html');

      const title = suggestedTitle
        ?? doc.querySelector('meta[property="og:title"]')?.getAttribute('content')
        ?? doc.querySelector('title')?.textContent
        ?? 'Clipped Page';

      const description =
        doc.querySelector('meta[property="og:description"]')?.getAttribute('content')
        ?? doc.querySelector('meta[name="description"]')?.getAttribute('content')
        ?? '';

      const author =
        doc.querySelector('meta[name="author"]')?.getAttribute('content')
        ?? doc.querySelector('[rel="author"]')?.textContent
        ?? '';

      const published =
        doc.querySelector('meta[property="article:published_time"]')?.getAttribute('content')
        ?? doc.querySelector('time')?.getAttribute('datetime')
        ?? '';

      const bodyMd = this.extractMainContent(doc);

      await this.ensureFolder(this.settings.clipFolder);
      const date      = new Date().toISOString().split('T')[0];
      const safeTitle = sanitiseFilename(title).slice(0, 80);
      const path      = normalizePath(`${this.settings.clipFolder}/${date} - ${safeTitle}.md`);

      const lines = [
        '---',
        `title: "${title.replace(/"/g, "'")}"`,
        `url: "${url}"`,
        `clipped: ${new Date().toISOString()}`,
        author    ? `author: "${author}"`        : null,
        published ? `published: "${published}"` : null,
        `tags: [clip, security]`,
        '---',
        '',
        `# ${title}`,
        '',
        description ? `> ${description}\n` : null,
        `**Source:** [${url}](${url})`,
        author ? `**Author:** ${author}` : null,
        '',
        '---',
        '',
        bodyMd,
      ].filter((l): l is string => l !== null).join('\n');

      const file = await this.app.vault.create(path, lines);
      notice.hide();
      new Notice(`📎 Clipped: ${safeTitle}`);
      if (file instanceof TFile) {
        await this.app.workspace.getLeaf(true).openFile(file);
      }
    } catch (err) {
      notice.hide();
      console.error('[SecNewsroom] Clip failed:', err);
      new Notice('❌ Failed to clip page — check the console for details.');
    }
  }

  // ── content extraction ───────────────────────

  private extractMainContent(doc: Document): string {
    // Strip noise
    ['script','style','nav','footer','header','aside',
     '.sidebar','.ad','.advertisement','.cookie-banner',
     '.menu','.comments','.related-posts'].forEach(sel => {
      doc.querySelectorAll(sel).forEach(el => el.remove());
    });

    // Prefer semantic article containers
    const candidates = [
      'article',
      '[role="main"]',
      '.article-body',
      '.entry-content',
      '.post-content',
      '.content-body',
      '.story-body',
      'main',
    ];

    for (const sel of candidates) {
      const el = doc.querySelector(sel);
      if (el && (el.textContent?.trim().length ?? 0) > 200) {
        return htmlToMarkdown(el);
      }
    }
    return htmlToMarkdown(doc.body);
  }

  // ── filesystem helpers ───────────────────────

  async ensureFolder(folderPath: string) {
    const p = normalizePath(folderPath);
    if (!this.app.vault.getAbstractFileByPath(p)) {
      // Create recursively
      const parts = p.split('/');
      let current = '';
      for (const part of parts) {
        current = current ? `${current}/${part}` : part;
        if (!this.app.vault.getAbstractFileByPath(current)) {
          await this.app.vault.createFolder(current);
        }
      }
    }
  }
}

// ─────────────────────────────────────────────
//  Settings Tab
// ─────────────────────────────────────────────

class SecNewsSettingTab extends PluginSettingTab {
  plugin: SecNewsPlugin;

  constructor(app: App, plugin: SecNewsPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl('h2', { text: '🛡️ Security Newsroom' });

    // ── Storage ──────────────────────────────
    containerEl.createEl('h3', { text: 'Storage' });

    new Setting(containerEl)
      .setName('News folder')
      .setDesc('Folder where saved news article notes are created')
      .addText(t => t
        .setValue(this.plugin.settings.newsFolder)
        .onChange(async v => { this.plugin.settings.newsFolder = v; await this.plugin.saveSettings(); })
      );

    new Setting(containerEl)
      .setName('Clips folder')
      .setDesc('Folder where web-clipped pages are saved')
      .addText(t => t
        .setValue(this.plugin.settings.clipFolder)
        .onChange(async v => { this.plugin.settings.clipFolder = v; await this.plugin.saveSettings(); })
      );

    // ── Fetch ────────────────────────────────
    containerEl.createEl('h3', { text: 'Feed Settings' });

    new Setting(containerEl)
      .setName('Articles per feed')
      .setDesc('Maximum number of articles fetched from each feed')
      .addSlider(s => s
        .setLimits(1, 20, 1)
        .setValue(this.plugin.settings.maxArticlesPerFeed)
        .setDynamicTooltip()
        .onChange(async v => { this.plugin.settings.maxArticlesPerFeed = v; await this.plugin.saveSettings(); })
      );

    new Setting(containerEl)
      .setName('Auto-refresh interval (minutes)')
      .setDesc('Set to 0 to disable automatic refresh')
      .addSlider(s => s
        .setLimits(0, 120, 5)
        .setValue(this.plugin.settings.refreshInterval)
        .setDynamicTooltip()
        .onChange(async v => { this.plugin.settings.refreshInterval = v; await this.plugin.saveSettings(); })
      );

    // ── Feeds ────────────────────────────────
    containerEl.createEl('h3', { text: 'RSS Feeds' });

    new Setting(containerEl)
      .setName('Add new feed')
      .setDesc('Add a custom RSS/Atom feed to the newsroom')
      .addButton(btn => btn
        .setButtonText('+ Add Feed')
        .setCta()
        .onClick(() => new AddFeedModal(this.app, this.plugin, () => this.display()).open())
      );

    this.plugin.settings.feeds.forEach((feed, idx) => {
      new Setting(containerEl)
        .setName(feed.name)
        .setDesc(`${feed.category}  ·  ${feed.url}`)
        .addToggle(t => t
          .setValue(feed.enabled)
          .onChange(async v => {
            this.plugin.settings.feeds[idx].enabled = v;
            await this.plugin.saveSettings();
          })
        )
        .addButton(btn => btn
          .setIcon('trash')
          .setTooltip('Remove this feed')
          .onClick(async () => {
            this.plugin.settings.feeds.splice(idx, 1);
            await this.plugin.saveSettings();
            this.display();
          })
        );
    });
  }
}

// ─────────────────────────────────────────────
//  HTML → Markdown converter
// ─────────────────────────────────────────────

function htmlToMarkdown(el: Element): string {
  function processNode(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent?.replace(/\s+/g, ' ') ?? '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const elem     = node as Element;
    const tag      = elem.tagName.toLowerCase();
    const children = () => [...elem.childNodes].map(processNode).join('');

    switch (tag) {
      case 'h1': return `\n\n# ${children()}\n\n`;
      case 'h2': return `\n\n## ${children()}\n\n`;
      case 'h3': return `\n\n### ${children()}\n\n`;
      case 'h4': return `\n\n#### ${children()}\n\n`;
      case 'h5': return `\n\n##### ${children()}\n\n`;
      case 'p':  return `\n\n${children()}\n\n`;
      case 'br': return '\n';
      case 'hr': return '\n\n---\n\n';
      case 'strong': case 'b': return `**${children()}**`;
      case 'em':     case 'i': return `*${children()}*`;
      case 'code':             return `\`${children()}\``;
      case 'pre': return `\n\n\`\`\`\n${elem.textContent ?? ''}\n\`\`\`\n\n`;
      case 'blockquote': return `\n\n> ${children().trim().split('\n').join('\n> ')}\n\n`;
      case 'a': {
        const href = elem.getAttribute('href');
        const text = children().trim();
        return href && text ? `[${text}](${href})` : text;
      }
      case 'img': {
        const src = elem.getAttribute('src');
        const alt = elem.getAttribute('alt') ?? 'image';
        return src ? `![${alt}](${src})` : '';
      }
      case 'ul':
        return '\n\n' + [...elem.children].map(li =>
          `- ${[...li.childNodes].map(processNode).join('').trim()}`
        ).join('\n') + '\n\n';
      case 'ol':
        return '\n\n' + [...elem.children].map((li, i) =>
          `${i + 1}. ${[...li.childNodes].map(processNode).join('').trim()}`
        ).join('\n') + '\n\n';
      case 'li':     return children();
      case 'script': case 'style': case 'nav': case 'footer': return '';
      default: return children();
    }
  }

  return processNode(el).replace(/\n{3,}/g, '\n\n').trim();
}

// ─────────────────────────────────────────────
//  Utilities
// ─────────────────────────────────────────────

function sanitiseFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
}
