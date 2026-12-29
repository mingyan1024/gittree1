/* 林序的技术博客 —「信号档案 / SIGNAL LOG」原生 JS 应用逻辑 */
(function () {
  'use strict';

  const POSTS = window.BLOG_POSTS || [];
  const CATEGORIES = window.BLOG_CATEGORIES || [];
  const STORAGE_THEME = 'blog-theme';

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

  function compactDate(iso) {
    return String(iso).replace(/-/g, '.');
  }

  function pad(n) {
    return String(n).padStart(2, '0');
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
    return 'dark';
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
    ambient.onThemeChange();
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

  function paintView(html, viewName) {
    const view = $('#view');
    if (!view) return;
    view.innerHTML = html;
    document.body.setAttribute('data-view', viewName);
    // 重启动画，让每次路由切换都有统一节奏
    view.style.animation = 'none';
    void view.offsetWidth;
    view.style.animation = '';
    updateProgress();
  }

  function route() {
    const parsed = parseHash();

    if (parsed.params.has('cat')) state.category = parsed.params.get('cat');
    else if (parsed.name === 'posts' || parsed.name === 'home') state.category = 'all';
    if (parsed.params.has('q')) state.query = parsed.params.get('q');
    else if (parsed.name === 'posts' || parsed.name === 'home') state.query = '';

    syncSearchInput();
    setActiveNav(parsed.name);

    if (parsed.name === 'post') {
      const post = getPost(parsed.id);
      paintView(post ? renderPost(post) : renderNotFound(), 'post');
    } else if (parsed.name === 'about') {
      paintView(renderAbout(), 'about');
    } else if (parsed.name === 'notfound') {
      paintView(renderNotFound(), 'other');
    } else {
      paintView(renderIndex(parsed.name), 'listing');
      bindIndexEvents();
    }
    bindMagnetic();

    const routeKey = parsed.name + '|' + (parsed.id || '');
    if (routeKey !== lastRouteKey) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      lastRouteKey = routeKey;
    }
  }

  /* ---------- 渲染：首页 / 列表 ---------- */

  function renderIntro() {
    const ordered = sortedPosts();
    const totalMinutes = POSTS.reduce((sum, p) => sum + (Number(p.readingTime) || 0), 0);
    return `
      <section class="hero" aria-labelledby="hero-title">
        <div class="hero-grid" aria-hidden="true"></div>
        <div class="hero-watermark" aria-hidden="true">SIGNAL</div>
        <div class="hero-inner">
          <div class="hero-body">
            <p class="hero-kicker">Signal Log · 技术观测记录</p>
            <h1 id="hero-title" class="hero-title">
              <span class="hero-name">林序</span>
              <span class="hero-sub">在噪声里，留下值得复用的信号。</span>
            </h1>
            <p class="hero-role">BACKEND ENGINEER / TOOLCHAIN / AGENT SYSTEMS</p>
            <p class="hero-text">
              我在这里记录工作中踩过的坑、读到的源码，以及那些值得反复推敲的设计取舍。
              主题集中在 AI 智能体、命令行工具与前端基础设施，力求每篇都能落到「下次怎么做」。
            </p>
            <div class="hero-actions">
              <a class="hero-cta" href="#/posts" data-magnetic>
                进入信号档案
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </a>
              <a class="hero-cta hero-cta-ghost" href="#/about" data-magnetic>关于作者</a>
            </div>
          </div>
          <aside class="hero-telemetry" aria-label="站点概览">
            <div class="telemetry-head">
              <span>ARCHIVE / TELEMETRY</span>
              <span class="telemetry-live">● ONLINE</span>
            </div>
            <dl class="telemetry-stats">
              <div><dt>ARCHIVED</dt><dd>${pad(POSTS.length)}<small>篇</small></dd></div>
              <div><dt>CHANNELS</dt><dd>${pad(CATEGORIES.length)}<small>类</small></dd></div>
              <div><dt>READ TIME</dt><dd>${totalMinutes}<small>分钟</small></dd></div>
              <div><dt>LAST SIGNAL</dt><dd class="telemetry-date">${compactDate(ordered[0].date).slice(5)}</dd></div>
            </dl>
            <p class="telemetry-foot">最新记录 → <strong>${esc(ordered[0].title)}</strong></p>
          </aside>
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

  function renderCard(post, index) {
    const keyword = state.query.trim();
    const tags = post.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('');
    return `
      <li class="post-item" style="--i:${index}">
        <span class="post-node" aria-hidden="true"></span>
        <article class="post-card">
          <div class="post-index" aria-hidden="true">${pad(index + 1)}</div>
          <div class="post-body">
            <div class="post-card-head">
              <span class="post-cat">${esc(categoryName(post.category))}</span>
              <time class="post-date" datetime="${esc(post.date)}">${compactDate(post.date)}</time>
              <span class="post-read">${post.readingTime} MIN READ</span>
            </div>
            <h3 class="post-title">
              <a href="#/post/${encodeURIComponent(post.id)}">${highlight(post.title, keyword)}</a>
            </h3>
            <p class="post-excerpt">${highlight(post.excerpt, keyword)}</p>
            <div class="post-card-foot">
              <div class="post-tags">${tags}</div>
            </div>
            <div class="post-extra" aria-hidden="true">
              <div><div class="post-extra-inner">
                <span>ENTRY ${pad(index + 1)} / ${pad(POSTS.length)}</span>
                <span class="post-extra-line"></span>
                <span>OPEN SIGNAL ↗</span>
              </div></div>
            </div>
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
        <p class="page-index">02 / FULL ARCHIVE</p>
        <h1>全部文章</h1>
        <p class="page-desc">共 ${POSTS.length} 篇，涵盖 AI 智能体、开源工具、编程与科技观察。按时间倒序排列。</p>
      </header>
    `;

    const status = list.length
      ? `<p class="result-line">SIGNAL COUNT: <strong>${pad(list.length)}</strong> / ${pad(POSTS.length)}${keyword ? ` · 匹配「${esc(keyword)}」` : ''}${state.category !== 'all' ? ` · 分类「${esc(categoryName(state.category))}」` : ''}</p>`
      : '';

    const body = list.length
      ? `<ol class="post-list">${list.map(renderCard).join('')}</ol>`
      : `<div class="empty-state">
           <p class="empty-code">NO SIGNAL DETECTED / 404</p>
           <p class="empty-title">没有找到匹配的文章</p>
           <p class="empty-desc">试试更短的关键词，或者切换到「全部」分类。</p>
           <button type="button" class="btn" data-reset>清除筛选条件</button>
         </div>`;

    return `
      ${head}
      <section class="listing" aria-labelledby="listing-title">
        <div class="listing-head">
          <h2 id="listing-title" class="listing-title">${pageName === 'home' ? '信号档案 / 时间轴' : '筛选结果'}</h2>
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
      paintView(renderIndex(pageName), 'listing');
      bindIndexEvents();
      syncSearchInput();
      bindMagnetic();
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
            <span class="post-nav-label">← 上一篇 / PREV</span>
            <span class="post-nav-title">${esc(older.title)}</span>
          </a>` : '<span class="post-nav-item is-empty"></span>'}
        ${newer ? `<a class="post-nav-item post-nav-next" href="#/post/${encodeURIComponent(newer.id)}">
            <span class="post-nav-label">下一篇 / NEXT →</span>
            <span class="post-nav-title">${esc(newer.title)}</span>
          </a>` : '<span class="post-nav-item is-empty"></span>'}
      </nav>
    `;

    return `
      <article class="article">
        <a class="back-link" href="#/posts">← 返回文章列表 / ARCHIVE</a>
        <header class="article-head">
          <p class="article-kicker">ENTRY ${pad(idx + 1)} / ${pad(ordered.length)} · ${esc(categoryName(post.category))}</p>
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
        <p class="empty-code">SIGNAL LOST / 404</p>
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
        <div class="hero-grid" aria-hidden="true"></div>
        <div class="hero-inner">
          <div class="hero-body">
            <p class="hero-kicker">03 / OPERATOR PROFILE</p>
            <h1 id="about-title" class="hero-title"><span class="hero-name">关于我</span></h1>
            <p class="hero-role">后端工程师，七年经验，主要写 Go 和 TypeScript</p>
            <p class="hero-text">
              目前在一家做开发者工具的公司负责基础设施。日常工作大概是：把不稳定的东西变稳定，
              把不可解释的东西加上日志，把重复三次以上的动作写成脚本。
            </p>
            <p class="hero-text">
              这个博客没有评论区，也不打算加。如果一篇文章能让你少踩一个坑，它的目的就达到了。
            </p>
          </div>
        </div>
      </section>

      <section class="about-grid" aria-label="详细信息">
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
      btn.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
    });

    nav.addEventListener('click', (ev) => {
      if (ev.target.closest('a')) {
        nav.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-label', '打开导航菜单');
      }
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && nav.classList.contains('is-open')) {
        nav.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
        btn.focus();
      }
    });
  }

  /* ---------- 阅读进度 ---------- */

  function updateProgress() {
    const bar = $('#scroll-progress-bar');
    if (!bar) return;
    const doc = document.documentElement;
    const max = doc.scrollHeight - window.innerHeight;
    const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    bar.style.width = (ratio * 100).toFixed(2) + '%';
  }

  /* ---------- 程序化背景：星点 / 连线 + 轻微视差 ---------- */

  const ambient = (function () {
    const canvas = $('#ambient-canvas');
    const reducedMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarseMQ = window.matchMedia('(pointer: coarse)');
    const smallMQ = window.matchMedia('(max-width: 760px)');

    let ctx = null;
    let points = [];
    let width = 0;
    let height = 0;
    let dpr = 1;
    let raf = 0;
    let running = false;
    let pointerX = 0;
    let pointerY = 0;
    let targetX = 0;
    let targetY = 0;
    let lastFrame = 0;

    function shouldRun() {
      return !!canvas && !reducedMQ.matches && !coarseMQ.matches && !smallMQ.matches;
    }

    function palette() {
      const dark = document.documentElement.getAttribute('data-theme') !== 'light';
      return dark
        ? { dot: 'rgba(148, 226, 226, ', link: 'rgba(94, 230, 220, ', alpha: .34 }
        : { dot: 'rgba(14, 115, 128, ', link: 'rgba(14, 115, 128, ', alpha: .22 };
    }

    function resize() {
      if (!canvas) return;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.min(54, Math.max(24, Math.floor((width * height) / 26000)));
      points = [];
      for (let i = 0; i < count; i++) {
        points.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - .5) * .16,
          vy: (Math.random() - .5) * .12,
          r: Math.random() * 1.1 + .55,
          phase: Math.random() * Math.PI * 2
        });
      }
    }

    function frame(now) {
      if (!running || !ctx) return;
      const dt = Math.min(32, now - (lastFrame || now)) / 16.67;
      lastFrame = now;

      pointerX += (targetX - pointerX) * .05;
      pointerY += (targetY - pointerY) * .05;

      ctx.clearRect(0, 0, width, height);
      const pal = palette();
      const linkDist = 132;
      const pointerDist = 180;

      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < -10) p.x = width + 10;
        if (p.x > width + 10) p.x = -10;
        if (p.y < -10) p.y = height + 10;
        if (p.y > height + 10) p.y = -10;

        const px = p.x + pointerX * (p.r * 3.5);
        const py = p.y + pointerY * (p.r * 3.5);
        const twinkle = .65 + .35 * Math.sin(now * .001 + p.phase);

        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fillStyle = pal.dot + (pal.alpha * twinkle).toFixed(3) + ')';
        ctx.fill();

        for (let j = i + 1; j < points.length; j++) {
          const q = points[j];
          const qx = q.x + pointerX * (q.r * 3.5);
          const qy = q.y + pointerY * (q.r * 3.5);
          const dx = px - qx;
          const dy = py - qy;
          const d2 = dx * dx + dy * dy;
          if (d2 < linkDist * linkDist) {
            const a = (1 - Math.sqrt(d2) / linkDist) * .11;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(qx, qy);
            ctx.strokeStyle = pal.link + a.toFixed(3) + ')';
            ctx.lineWidth = .7;
            ctx.stroke();
          }
        }

        const mdx = px - (pointerX * 8 + width / 2);
        const mdy = py - (pointerY * 8 + height / 2);
        const md2 = mdx * mdx + mdy * mdy;
        if (md2 < pointerDist * pointerDist) {
          const a = (1 - Math.sqrt(md2) / pointerDist) * .16;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(pointerX * 8 + width / 2, pointerY * 8 + height / 2);
          ctx.strokeStyle = pal.link + a.toFixed(3) + ')';
          ctx.lineWidth = .6;
          ctx.stroke();
        }
      }
      raf = window.requestAnimationFrame(frame);
    }

    function start() {
      if (running || !shouldRun()) return;
      if (!points.length || !width) resize();
      running = true;
      lastFrame = 0;
      raf = window.requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
      if (ctx) ctx.clearRect(0, 0, width, height);
    }

    function sync() {
      if (shouldRun()) start();
      else stop();
    }

    return {
      start: sync,
      stop: stop,
      onThemeChange: function () { if (running) drawStill(); }
    };

    function drawStill() {
      // 单帧绘制用于静态背景（不需要持续动画时）
      if (!ctx) return;
      const pal = palette();
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = pal.dot + pal.alpha.toFixed(3) + ')';
        ctx.fill();
      }
    }

    window.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'mouse') return;
      targetX = (ev.clientX / Math.max(1, window.innerWidth) - .5) * 2;
      targetY = (ev.clientY / Math.max(1, window.innerHeight) - .5) * 2;
    }, { passive: true });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resize();
        sync();
        updateProgress();
      }, 180);
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
      else sync();
    });

    [reducedMQ, coarseMQ, smallMQ].forEach((mq) => {
      if (mq.addEventListener) mq.addEventListener('change', sync);
      else if (mq.addListener) mq.addListener(sync);
    });

    return {
      start: sync,
      stop: stop,
      onThemeChange: function () { if (running) drawStill(); }
    };
  })();

  /* ---------- 光标光晕 + 磁吸 ---------- */

  function bindPointerEffects() {
    const halo = $('.cursor-halo');
    const fineMQ = window.matchMedia('(pointer: fine)');
    const reducedMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!halo || !fineMQ.matches || reducedMQ.matches) return;

    let shown = false;
    window.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'mouse') return;
      if (!shown) {
        shown = true;
        halo.style.opacity = '1';
      }
      halo.style.transform = `translate3d(${ev.clientX}px, ${ev.clientY}px, 0)`;
    }, { passive: true });

    document.addEventListener('pointerleave', () => {
      halo.style.opacity = '0';
      shown = false;
    });

    bindMagnetic();
  }

  function bindMagnetic() {
    const reducedMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fineMQ = window.matchMedia('(pointer: fine)');
    if (reducedMQ.matches || !fineMQ.matches) return;

    $$('[data-magnetic]').forEach((el) => {
      if (el.dataset.magneticBound) return;
      el.dataset.magneticBound = '1';
      el.addEventListener('pointermove', (ev) => {
        if (ev.pointerType !== 'mouse') return;
        const rect = el.getBoundingClientRect();
        const dx = (ev.clientX - (rect.left + rect.width / 2)) * .16;
        const dy = (ev.clientY - (rect.top + rect.height / 2)) * .22;
        el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      });
      el.addEventListener('pointerleave', () => {
        el.style.transform = '';
      });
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
    bindPointerEffects();

    let scrollRaf = 0;
    window.addEventListener('scroll', () => {
      if (scrollRaf) return;
      scrollRaf = window.requestAnimationFrame(() => {
        scrollRaf = 0;
        updateProgress();
      });
    }, { passive: true });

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
    ambient.start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
