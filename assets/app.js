/* 林序的技术博客 — 原生 JS 应用逻辑 */
(function () {
  'use strict';

  const POSTS = window.BLOG_POSTS || [];
  const CATEGORIES = window.BLOG_CATEGORIES || [];
  const STORAGE_THEME = 'blog-theme';

  const state = {
    query: '',
    category: 'all'
  };

  let lastRouteKey = '';

  /* ---------- 工具函数 ---------- */

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

  function esc(text) {
    return String(text).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
  }

  function stripHtml(html) {
    return String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  }

  function formatDate(iso) {
    const parts = String(iso).split('-');
    if (parts.length !== 3) return iso;
    return `${parts[0]} 年 ${Number(parts[1])} 月 ${Number(parts[2])} 日`;
  }

  function categoryName(key) {
    const found = CATEGORIES.find((c) => c.key === key);
    return found ? found.name : key;
  }

  function highlight(text, keyword) {
    if (!keyword) return esc(text);
    const needle = keyword.trim();
    const pattern = new RegExp('(' + needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
    return text.split(pattern).map((part, i) =>
      i % 2 ? `<mark>${esc(part)}</mark>` : esc(part)
    ).join('');
  }

  function postMatches(post, keyword) {
    if (!keyword) return true;
    const haystack = [
      post.title,
      post.excerpt,
      post.tags.join(' '),
      categoryName(post.category),
      stripHtml(post.content)
    ].join(' ').toLowerCase();
    return haystack.indexOf(keyword.toLowerCase()) !== -1;
  }

  function getPost(id) {
    return POSTS.find((p) => p.id === id) || null;
  }

  function sortedPosts() {
    return POSTS.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  }

  function filteredPosts() {
    const keyword = state.query.trim();
    return sortedPosts().filter((post) => {
      const catOk = state.category === 'all' || post.category === state.category;
      return catOk && postMatches(post, keyword);
    });
  }

  /* ---------- 主题 ---------- */

  function readTheme() {
    try {
      const saved = localStorage.getItem(STORAGE_THEME);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (err) { /* 忽略隐私模式下的存储异常 */ }
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const btn = $('#theme-toggle');
    if (btn) {
      btn.setAttribute('aria-label', theme === 'dark' ? '切换到浅色模式' : '切换到深色模式');
      btn.setAttribute('title', theme === 'dark' ? '切换到浅色模式' : '切换到深色模式');
    }
    try { localStorage.setItem(STORAGE_THEME, theme); } catch (err) { /* 忽略 */ }
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  /* ---------- 路由 ---------- */

  function parseHash() {
    const raw = location.hash.replace(/^#/, '') || '/';
    const [pathPart, queryPart] = raw.split('?');
    const segs = pathPart.split('/').filter(Boolean);
    const params = new URLSearchParams(queryPart || '');

    if (segs.length === 0) return { name: 'home', params };
    if (segs[0] === 'posts') return { name: 'posts', params };
    if (segs[0] === 'post' && segs[1]) return { name: 'post', id: decodeURIComponent(segs[1]), params };
    if (segs[0] === 'about') return { name: 'about', params };
    return { name: 'notfound', params };
  }

  function buildHash(name) {
    const params = new URLSearchParams();
    if (state.category !== 'all') params.set('cat', state.category);
    if (state.query.trim()) params.set('q', state.query.trim());
    const qs = params.toString();
    return (name === 'home' ? '#/' : '#/posts') + (qs ? '?' + qs : '');
  }

  function setActiveNav(name) {
    $$('.site-nav a').forEach((link) => {
      const target = link.getAttribute('data-route');
      const active = (name === 'post' || name === 'posts') ? target === 'posts'
        : target === name;
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function route() {
    const parsed = parseHash();

    if (parsed.name !== 'post') {
      const category = parsed.params.get('cat');
      state.category = CATEGORIES.some(c => c.key === category) ? category : 'all';
      state.query = parsed.params.get('q') || '';
    }

    syncSearchInput();
    setActiveNav(parsed.name);

    const view = $('#view');
    if (!view) return;

    if (parsed.name === 'post') {
      const post = getPost(parsed.id);
      view.innerHTML = post ? renderPost(post) : renderNotFound();
    } else if (parsed.name === 'about') {
      view.innerHTML = renderAbout();
    } else if (parsed.name === 'notfound') {
      view.innerHTML = renderNotFound();
    } else {
      view.innerHTML = renderIndex(parsed.name);
      bindIndexEvents();
    }

    document.title = parsed.name === 'home' ? '林序的技术博客'
      : ($('h1', view)?.textContent || '页面不存在') + ' · 林序的技术博客';
    $$('pre', view).forEach(block => { block.tabIndex = 0; });
    const routeKey = parsed.name + '|' + (parsed.id || '');
    if (routeKey !== lastRouteKey) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      if (lastRouteKey && document.activeElement !== $('#search')) $('#main').focus({ preventScroll: true });
      lastRouteKey = routeKey;
      view.animate?.([{ opacity: .6 }, { opacity: 1 }], matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220);
    }
  }

  /* ---------- 渲染：首页 / 列表 ---------- */

  // 固定种子让山脊与水纹在切换筛选时保持一致。
  function landscape() {
    let seed = 318;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const layers = [
      [0.17, [158,148,139,144,120,106,113,94,99,83,63,76,56,75,87,101,95,110,115,130,137]],
      [0.32, [165,157,142,135,121,133,125,130,114,128,118,110,101,90,89,70,87,105,120,135,143]],
      [0.58, [164,155,151,147,141,137,141,151,144,141,131,136,120,114,120,110,100,110,123,147,150]],
      [0.84, [174,170,159,155,159,165,164,169,173,170,167,163,151,146,140,134,139,129,138,156,161]]
    ];
    let ink = '';
    for (const [opacity, peaks] of layers) {
      let line = 'M0 179';
      let trees = '';
      let drift = 0;
      for (let x = 0; x < 520; x++) {
        const i = Math.floor(x / 26);
        drift = drift * .89 + (random() - .5) * 4;
        const y = Math.round(peaks[i] + (peaks[i+1] - peaks[i]) * (x % 26) / 26 + drift);
        line += `L${x} ${y}`;
        if (opacity > .5 && random() < .44) {
          const h = Math.round(2 + random() ** 3 * (opacity > .8 ? 21 : 9));
          trees += `M${x} ${y+3}l2 -${h} 2 ${h}z`;
        }
      }
      ink += `<path opacity="${opacity}" d="${line}L520 179Z${trees}"/>`;
    }
    for (let i = 0; i < 200; i++) {
      const y = random();
      const x = Math.round(260 + (random() - .5) * (510 - 180*y));
      ink += `<rect x="${x}" y="${180 + Math.round(y*y*52)}" width="${Math.round(4+random()*46)}" height="1" opacity="${(.44*(1-y)).toFixed(2)}"/>`;
    }
    return `<svg class="landscape" viewBox="0 0 520 240" aria-hidden="true">
      <defs>
        <linearGradient id="mist">
          <stop stop-opacity="0"/><stop offset=".25" stop-opacity="1"/>
          <stop offset=".79" stop-opacity="1"/><stop offset="1" stop-opacity="0"/>
        </linearGradient>
        <mask id="shore" mask-type="alpha"><rect width="520" height="240" fill="url(#mist)"/></mask>
      </defs>
      <circle cx="230" cy="79" r="46" fill="var(--sun)"/>
      <g fill="var(--ink)" mask="url(#shore)">${ink}</g>
      <path fill="none" stroke="currentColor" stroke-width="1.5" d="M91 76q6 -1 10 4 3 -7 10 -8m7 -14q5 1 7 4 4 -5 9 -5m-3 23q4 -2 7 1 2 -5 7 -6"/>
    </svg>`;
  }

  const scenery = landscape();
  const arrow = '<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5M6 5h13v13"/></svg>';

  function renderIntro() {
    return `
      <section class="hero" aria-labelledby="hero-title">
        <div class="hero-body">
          <h1 id="hero-title">你好，我是林序<span>。</span></h1>
          <p>后端工程师，工具链爱好者。<br>在这里记录 AI 智能体、开源工具与编程实践。</p>
          <a class="more" href="#/about">关于我 ${arrow}</a>
        </div>
        ${scenery}
      </section>
    `;
  }

  function renderFilters() {
    const counts = {};
    POSTS.forEach((p) => { counts[p.category] = (counts[p.category] || 0) + 1; });
    const chips = [{ key: 'all', name: '全部' }].concat(CATEGORIES).map((cat) => {
      const count = cat.key === 'all' ? POSTS.length : (counts[cat.key] || 0);
      const active = state.category === cat.key;
      return `<button type="button" class="chip${active ? ' is-active' : ''}" data-cat="${esc(cat.key)}"
        aria-pressed="${active}">${esc(cat.name)}<span class="chip-count">${count}</span></button>`;
    }).join('');

    return `<div class="filter-bar" role="group" aria-label="按分类筛选">${chips}</div>`;
  }

  function renderCard(post) {
    const keyword = state.query.trim();
    return `
      <li class="post-item">
        <article class="post-card">
          <time datetime="${post.date}">${post.date.replaceAll('-', '.')}</time>
          <div class="summary">
            <h3 class="post-title">
              <a href="#/post/${encodeURIComponent(post.id)}">${highlight(post.title, keyword)}</a>
            </h3>
            <p class="post-excerpt">${highlight(post.excerpt, keyword)}</p>
            <div class="post-card-head">
              <span class="post-cat">${esc(categoryName(post.category))}</span>
              <span>${post.readingTime} 分钟阅读</span>
              <span class="post-tags">${post.tags.map(t => `<span>#${highlight(t, keyword)}</span>`).join('')}</span>
            </div>
          </div>
          ${arrow}
        </article>
      </li>
    `;
  }

  function renderIndex(pageName) {
    const head = pageName === 'home' ? renderIntro() : `
      <header class="page-head">
        <h1>全部文章</h1>
        <p class="page-desc">共 ${POSTS.length} 篇，涵盖 AI 智能体、开源工具、编程与科技观察。</p>
      </header>
    `;

    return head + renderListing(pageName);
  }

  function renderListing(pageName) {
    const list = filteredPosts();
    const keyword = state.query.trim();
    $('#status').textContent = `找到 ${list.length} 篇文章`;
    const status = keyword ? `<p class="result-line">「${esc(keyword)}」的搜索结果 · ${list.length} 篇</p>` : '';

    const body = list.length
      ? `<ul class="post-list">${list.map(renderCard).join('')}</ul>`
      : `<div class="empty-state">
           <p class="empty-title">没有找到匹配的文章</p>
           <p class="empty-desc">试试更短的关键词，或者切换到「全部」分类。</p>
           <button type="button" class="btn" data-reset>清除筛选条件</button>
         </div>`;

    return `
      <section class="listing" aria-labelledby="listing-title">
        <div class="listing-head">
          <h2 id="listing-title">${pageName === 'home' ? '最新文章' : '文章分类'}</h2>
          ${renderFilters()}
        </div>
        ${status}
        ${body}
      </section>
    `;
  }

  function bindIndexEvents() {
    $$('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.category = btn.getAttribute('data-cat');
        resync();
      });
    });
    const reset = $('[data-reset]');
    if (reset) {
      reset.addEventListener('click', () => {
        state.category = 'all';
        state.query = '';
        resync();
      });
    }
  }

  function resync() {
    const search = $('#search');
    const typing = document.activeElement === search;
    const pageName = parseHash().name === 'home' ? 'home' : 'posts';
    const target = buildHash(pageName);
    if (!$('.listing')) {
      history.pushState(null, '', target);
      route();
      return;
    }
    history.replaceState(null, '', target);
    $('.listing').outerHTML = renderListing(pageName);
    bindIndexEvents();
    if (typing) {
      if (state.query.trim()) $('.listing').scrollIntoView();
      else window.scrollTo(0, 0);
    } else {
      syncSearchInput();
      $('[aria-pressed="true"]').focus({ preventScroll: true });
    }
  }

  /* ---------- 渲染：文章详情 ---------- */

  function renderPost(post) {
    const ordered = sortedPosts();
    const idx = ordered.findIndex((p) => p.id === post.id);
    const newer = idx > 0 ? ordered[idx - 1] : null;
    const older = idx < ordered.length - 1 ? ordered[idx + 1] : null;

    const tags = post.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('');

    const prevNext = `
      <nav class="post-nav" aria-label="文章导航">
        ${older ? `<a class="post-nav-item" href="#/post/${encodeURIComponent(older.id)}">
            <span class="post-nav-label">← 上一篇</span>
            <span class="post-nav-title">${esc(older.title)}</span>
          </a>` : '<span class="post-nav-item is-empty"></span>'}
        ${newer ? `<a class="post-nav-item post-nav-next" href="#/post/${encodeURIComponent(newer.id)}">
            <span class="post-nav-label">下一篇 →</span>
            <span class="post-nav-title">${esc(newer.title)}</span>
          </a>` : '<span class="post-nav-item is-empty"></span>'}
      </nav>
    `;

    return `
      <article class="article">
        <a class="back-link" href="${esc(buildHash('posts'))}">← 返回文章列表</a>
        <header class="article-head">
          <div class="post-card-head">
            <span class="post-cat">${esc(categoryName(post.category))}</span>
            <time class="post-date" datetime="${esc(post.date)}">${formatDate(post.date)}</time>
            <span class="post-read">${post.readingTime} 分钟阅读</span>
          </div>
          <h1 class="article-title">${esc(post.title)}</h1>
          <p class="article-lead">${esc(post.excerpt)}</p>
          <div class="post-tags">${tags}</div>
        </header>
        <div class="article-body">${post.content}</div>
        ${prevNext}
      </article>
    `;
  }

  function renderNotFound() {
    return `
      <div class="empty-state">
        <p class="empty-title">页面不存在</p>
        <p class="empty-desc">你访问的地址可能已经失效。</p>
        <a class="btn" href="#/">回到首页</a>
      </div>
    `;
  }

  /* ---------- 渲染：关于 ---------- */

  function renderAbout() {
    return `
      <section class="hero about-hero" aria-labelledby="about-title">

        <div class="hero-body">
          <h1 id="about-title" class="hero-title">关于我</h1>
          <p class="hero-role">后端工程师，七年经验，主要写 Go 和 TypeScript</p>
          <p class="hero-text">
            目前在一家做开发者工具的公司负责基础设施。日常工作大概是：把不稳定的东西变稳定，
            把不可解释的东西加上日志，把重复三次以上的动作写成脚本。
          </p>
          <p class="hero-text">
            这个博客没有评论区，也不打算加。如果一篇文章能让你少踩一个坑，它的目的就达到了。
          </p>
        </div>
        ${scenery}
      </section>

      <section class="about-grid">
        <div class="about-block">
          <h2>关注方向</h2>
          <ul>
            <li>AI 智能体的编排与工具设计</li>
            <li>命令行工具与开发环境自动化</li>
            <li>前端基础设施与响应式布局</li>
            <li>开源许可证与工程合规</li>
          </ul>
        </div>
        <div class="about-block">
          <h2>正在读</h2>
          <ul>
            <li>《Designing Data-Intensive Applications》第三遍</li>
            <li>Git 内部实现相关的邮件列表讨论</li>
            <li>几份关于容器查询的规范草案</li>
          </ul>
        </div>
        <div class="about-block">
          <h2>联系方式</h2>
          <ul>
            <li>邮箱：linxu@example.com（模拟地址）</li>
            <li>GitHub：github.com/linxu（模拟地址）</li>
            <li>本站为静态站点，无后端服务</li>
          </ul>
        </div>
        <div class="about-block">
          <h2>关于本站</h2>
          <ul>
            <li>原生 HTML / CSS / JavaScript，无框架</li>
            <li>全部资源本地化，不请求任何外部接口</li>
            <li>支持浅色与深色两种主题</li>
          </ul>
        </div>
      </section>
    `;
  }

  /* ---------- 搜索框 ---------- */

  function syncSearchInput() {
    const input = $('#search');
    if (!input) return;
    if (input.value !== state.query) input.value = state.query;
  }

  function bindSearch() {
    const input = $('#search');
    if (!input) return;
    input.addEventListener('input', () => {
      state.query = input.value;
      resync();
    });

    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        if (!state.query) return;
        input.value = '';
        state.query = '';
        resync();
        input.blur();
      }
    });

    document.addEventListener('keydown', (ev) => {
      const tag = (ev.target.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || ev.target.isContentEditable;
      if (ev.key === '/' && !typing) {
        ev.preventDefault();
        input.focus();
        input.select();
      }
    });
  }

  function bindMenu() {
    const btn = $('#menu-toggle');
    const nav = $('#site-nav');
    if (!btn || !nav) return;

    function setMenu(open) {
      nav.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
      if (open) $('a', nav).focus();
    }

    btn.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
    document.addEventListener('click', event => {
      if (nav.classList.contains('is-open') && !btn.contains(event.target)) setMenu(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && nav.classList.contains('is-open')) {
        setMenu(false);
        btn.focus();
      }
    });
  }

  /* ---------- 启动 ---------- */

  function init() {
    applyTheme(readTheme());

    const themeBtn = $('#theme-toggle');
    if (themeBtn) themeBtn.addEventListener('click', toggleTheme);

    const year = $('#year');
    if (year) year.textContent = String(new Date().getFullYear());

    bindSearch();
    bindMenu();

    $('.skip-link').addEventListener('click', event => {
      event.preventDefault();
      $('#main').focus();
      window.scrollTo(0, 0);
    });
    window.addEventListener('hashchange', route);
    if (!location.hash) history.replaceState(null, '', '#/');
    route();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
