/* 林序的技术博客 — 原生 JS 应用逻辑 */
(function () {
  'use strict';

  const POSTS = window.BLOG_POSTS || [];
  const CATEGORIES = window.BLOG_CATEGORIES || [];
  const STORAGE_THEME = 'blog-theme';
  const STORAGE_STATE = 'blog-filter';

  const state = {
    query: '',
    category: 'all'
  };

  let internalNav = false;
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
    const safe = esc(text);
    if (!keyword) return safe;
    const needle = keyword.trim();
    if (!needle) return safe;
    const pattern = new RegExp('(' + needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
    return safe.replace(pattern, '<mark>$1</mark>');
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
      const label = $('.icon-label', btn);
      if (label) label.textContent = theme === 'dark' ? '浅色' : '深色';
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

  function buildHash(name, id) {
    if (name === 'home') return '#/';
    if (name === 'about') return '#/about';
    if (name === 'post') return '#/post/' + encodeURIComponent(id);
    const params = new URLSearchParams();
    if (state.category !== 'all') params.set('cat', state.category);
    if (state.query.trim()) params.set('q', state.query.trim());
    const qs = params.toString();
    return '#/posts' + (qs ? '?' + qs : '');
  }

  function navTo(name, id) {
    const target = buildHash(name, id);
    if (location.hash === target) {
      route();
      return;
    }
    internalNav = true;
    location.hash = target;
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

    if (parsed.params.has('cat')) state.category = parsed.params.get('cat');
    else if (parsed.name === 'posts' || parsed.name === 'home') state.category = 'all';
    if (parsed.params.has('q')) state.query = parsed.params.get('q');
    else if (parsed.name === 'posts' || parsed.name === 'home') state.query = '';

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

    const routeKey = parsed.name + '|' + (parsed.id || '');
    if (routeKey !== lastRouteKey) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      lastRouteKey = routeKey;
    }
  }

  /* ---------- 渲染：首页 / 列表 ---------- */

  function renderIntro() {
    return `
      <section class="hero" aria-labelledby="hero-title">
        <div class="hero-avatar" aria-hidden="true">序</div>
        <div class="hero-body">
          <h1 id="hero-title" class="hero-title">林序</h1>
          <p class="hero-role">后端工程师 · 工具链爱好者 · 写点关于智能体的笔记</p>
          <p class="hero-text">
            我在这里记录工作中踩过的坑、读到的源码，以及那些值得反复推敲的设计取舍。
            主题集中在 AI 智能体、命令行工具与前端基础设施，力求每篇都能落到「下次怎么做」。
          </p>
          <ul class="hero-meta">
            <li><strong>${POSTS.length}</strong> 篇文章</li>
            <li><strong>${CATEGORIES.length}</strong> 个分类</li>
            <li>更新于 ${formatDate(sortedPosts()[0].date)}</li>
          </ul>
        </div>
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
    const tags = post.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('');
    return `
      <li class="post-item">
        <article class="post-card">
          <div class="post-card-head">
            <span class="post-cat">${esc(categoryName(post.category))}</span>
            <time class="post-date" datetime="${esc(post.date)}">${formatDate(post.date)}</time>
          </div>
          <h3 class="post-title">
            <a href="#/post/${encodeURIComponent(post.id)}">${highlight(post.title, keyword)}</a>
          </h3>
          <p class="post-excerpt">${highlight(post.excerpt, keyword)}</p>
          <div class="post-card-foot">
            <div class="post-tags">${tags}</div>
            <span class="post-read">${post.readingTime} 分钟阅读</span>
          </div>
        </article>
      </li>
    `;
  }

  function renderIndex(pageName) {
    const list = filteredPosts();
    const keyword = state.query.trim();

    const head = pageName === 'home' ? renderIntro() : `
      <header class="page-head">
        <h1>全部文章</h1>
        <p class="page-desc">共 ${POSTS.length} 篇，涵盖 AI 智能体、开源工具、编程与科技观察。</p>
      </header>
    `;

    const status = list.length
      ? `<p class="result-line">共 <strong>${list.length}</strong> 篇文章${keyword ? `，匹配「${esc(keyword)}」` : ''}${state.category !== 'all' ? `，分类「${esc(categoryName(state.category))}」` : ''}</p>`
      : '';

    const body = list.length
      ? `<ul class="post-list">${list.map(renderCard).join('')}</ul>`
      : `<div class="empty-state">
           <p class="empty-title">没有找到匹配的文章</p>
           <p class="empty-desc">试试更短的关键词，或者切换到「全部」分类。</p>
           <button type="button" class="btn" data-reset>清除筛选条件</button>
         </div>`;

    return `
      ${head}
      <section class="listing" aria-labelledby="listing-title">
        <div class="listing-head">
          <h2 id="listing-title" class="listing-title">${pageName === 'home' ? '文章列表' : '筛选结果'}</h2>
        </div>
        ${renderFilters()}
        ${status}
        ${body}
      </section>
    `;
  }

  function bindIndexEvents() {
    $$('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.category = btn.getAttribute('data-cat');
        resync(true);
      });
    });
    const reset = $('[data-reset]');
    if (reset) {
      reset.addEventListener('click', () => {
        state.category = 'all';
        state.query = '';
        resync(true);
      });
    }
  }

  function resync(updateHash) {
    const view = $('#view');
    const pageName = parseHash().name === 'home' ? 'home' : 'posts';
    if (updateHash) {
      const target = buildHash(pageName);
      if (location.hash !== target) {
        internalNav = true;
        location.hash = target;
      }
    }
    if (view) {
      view.innerHTML = renderIndex(pageName);
      bindIndexEvents();
      syncSearchInput();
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
        <a class="back-link" href="#/posts">← 返回文章列表</a>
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
        <div class="hero-avatar" aria-hidden="true">序</div>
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
    let timer = null;

    input.addEventListener('input', () => {
      state.query = input.value;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const pageName = parseHash().name === 'home' ? 'home' : 'posts';
        const target = buildHash(pageName);
        if (location.hash !== target) {
          internalNav = true;
          location.hash = target;
        }
        resync(false);
      }, 120);
    });

    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        input.value = '';
        state.query = '';
        resync(true);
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

    btn.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    nav.addEventListener('click', (ev) => {
      if (ev.target.closest('a')) {
        nav.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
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

    window.addEventListener('hashchange', () => {
      if (internalNav) {
        internalNav = false;
        return;
      }
      route();
    });

    if (!location.hash) {
      internalNav = true;
      location.replace('#/');
    }

    route();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
