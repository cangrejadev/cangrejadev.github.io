/* Lee el blog desde la API local/proxy. Si no responde, deja el HTML estático. */
(function () {
  "use strict";

  var P = window.BlogPipeline;

  function assetPrefix() {
    var path = location.pathname;
    if (path.indexOf("/blog/") === 0 && path !== "/blog/" && path !== "/blog") return "../../";
    if (path.indexOf("/blog") === 0) return "../";
    return "";
  }

  function configUrl() {
    return "/blog/notion-config.json";
  }

  function apiBase(config) {
    var base = (config && config.apiBase) || "";
    return base.replace(/\/$/, "");
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    });
  }

  function cardHtml(meta) {
    if (P && P.rebuildBlogIndex) {
      var labels = /desarrollo web/i.test((meta.categories && meta.categories[0]) || "")
        ? { en: "Web development", es: "Desarrollo web" }
        : { en: "Blog", es: "Blog" };
      var img = meta.card || meta.featured;
      var thumb = img
        ? '<span class="wd-thumb"><img src="/' + String(img).replace(/^(\.\.\/)+/, "").replace(/^\//, "") + '" alt="' + escapeAttr(meta.title || "") + '" loading="lazy"></span>'
        : '<span class="wd-thumb g2" aria-hidden="true">📄</span>';
      return (
        '<article class="wd-card">' +
        thumb +
        '<span class="wd-body"><span class="wd-title">' +
        escapeHtml(meta.title || "") +
        '</span><span class="wd-summary"><span data-lang="en">' +
        escapeHtml(meta.excerpt_en || meta.excerpt || "") +
        '</span><span data-lang="es">' +
        escapeHtml(meta.excerpt || "") +
        '</span></span><span class="wd-cat"><span data-lang="en">' +
        labels.en +
        '</span><span data-lang="es">' +
        labels.es +
        '</span></span><a class="btn btn-sm wd-more" href="/blog/' +
        escapeAttr(meta.slug) +
        '/"><span data-lang="en">Read more</span><span data-lang="es">Ver más</span></a></span></article>'
      );
    }
    return "";
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(value) {
    return escapeHtml(value);
  }

  function homeItem(meta) {
    return (
      '<a class="blog-item" href="/blog/' +
      escapeAttr(meta.slug) +
      '/"><span class="b-icon" aria-hidden="true">📄</span><span class="b-main"><span class="b-title">' +
      escapeHtml(meta.home_title || meta.title || "") +
      '</span><span class="b-excerpt">' +
      escapeHtml(meta.home_excerpt || meta.excerpt || "") +
      '</span></span><time class="b-date" datetime="' +
      escapeAttr(meta.date || "") +
      '">' +
      escapeHtml(meta.date || "") +
      "</time></a>"
    );
  }

  function updateArticleHeader(article, meta) {
    var title = article.querySelector("h1");
    var time = article.querySelector("time.b-date");
    var chips = article.querySelector(".post-chips");
    if (title && meta.title) title.textContent = meta.title;
    if (time && meta.date) {
      time.setAttribute("datetime", meta.date);
      time.textContent = meta.date;
    }
    if (chips) {
      var items = [].concat(meta.categories || [], meta.tags || []).filter(function (item, i, all) {
        return item && all.indexOf(item) === i;
      });
      if (!items.length) items = ["Blog"];
      chips.innerHTML = items.map(function (c) { return "<span>" + escapeHtml(c) + "</span>"; }).join("");
    }
    if (meta.title) document.title = meta.title + " — Alejandra Zerdá";
  }

  function renderArticle(post) {
    var meta = post.meta || {};
    var prefix = assetPrefix();
    var article = document.querySelector("article.post");
    if (!article || !P) return;
    var existingBody = article.querySelector(".post-body");
    if (post.keepHtml && existingBody && existingBody.innerHTML.trim()) {
      updateArticleHeader(article, meta);
      return;
    }
    if (post.keepHtml && post.bodyHtml) {
      updateArticleHeader(article, meta);
      var body = article.querySelector(".post-body");
      if (!body) {
        body = document.createElement("div");
        body.className = "post-body";
        article.appendChild(body);
      }
      body.innerHTML = post.bodyHtml;
      return;
    }
    var featured = meta.featured ? P.renderMarkdown("![x](" + meta.featured + ")", { assetPrefix: prefix }) : "";
    featured = featured.replace(/^<p>/, "").replace(/<\/p>$/, "");
    var chips = []
      .concat(meta.categories || [], meta.tags || [])
      .filter(function (item, i, all) { return item && all.indexOf(item) === i; });
    if (!chips.length) chips = ["Blog"];
    article.innerHTML =
      '<header class="post-header">' +
      '<p class="muted"><span data-lang="en">Article</span><span data-lang="es">Artículo</span></p>' +
      "<h1>" + escapeHtml(meta.title || "") + "</h1>" +
      '<p class="post-meta"><span>Alejandra Zerdá</span>' +
      '<time class="b-date" datetime="' + escapeAttr(meta.date || "") + '">' + escapeHtml(meta.date || "") + "</time></p>" +
      '<p class="chips post-chips">' + chips.map(function (c) { return "<span>" + escapeHtml(c) + "</span>"; }).join("") + "</p>" +
      "</header>" +
      (meta.featured
        ? '<figure class="post-featured"><img src="' + escapeAttr(prefix + String(meta.featured).replace(/^(\.\.\/)+/, "").replace(/^\//, "")) + '" alt="' + escapeAttr(meta.title || "") + '"></figure>'
        : "") +
      '<div class="post-body">' + P.renderMarkdown(post.body || "", { assetPrefix: prefix }) + "</div>";
    if (meta.title) document.title = meta.title + " — Alejandra Zerdá";
  }

  function slugFromPath() {
    var match = location.pathname.match(/\/blog\/([a-z0-9-]+)\/?$/);
    return match ? match[1] : "";
  }

  function boot(config) {
    var base = apiBase(config);
    var list = document.querySelector('[data-blog-list="posts"].wd-grid, .wd-grid[data-blog-list="posts"]');
    var home = document.querySelector('.blog-list[data-blog-list="posts"]');
    var article = document.querySelector("article.post");
    var missing = document.body && document.body.getAttribute("data-blog-missing") === "1";

    if (list) {
      fetchJson(base + "/api/blog/posts")
        .then(function (data) {
          var posts = data.posts || [];
          if (!posts.length) return;
          list.innerHTML = posts.map(function (entry) { return cardHtml(entry.meta || entry); }).join("");
          document.dispatchEvent(new Event("blog:posts-rendered"));
        })
        .catch(function () {});
    }

    if (home) {
      fetchJson(base + "/api/blog/posts")
        .then(function (data) {
          var posts = (data.posts || []).slice(0, 3);
          if (!posts.length) return;
          home.innerHTML = posts.map(function (entry) { return homeItem(entry.meta || entry); }).join("");
        })
        .catch(function () {});
    }

    var slug = slugFromPath();
    if ((article || missing) && slug && slug !== "blog") {
      fetchJson(base + "/api/blog/posts/" + encodeURIComponent(slug))
        .then(function (post) {
          if (missing) {
            document.body.removeAttribute("data-blog-missing");
            var main = document.querySelector("main");
            if (main) {
              main.className = "page blog-page";
              main.innerHTML =
                '<p class="post-back"><a class="text-link" href="/blog/"><span data-lang="en">← All articles</span><span data-lang="es">← Todos los artículos</span></a></p>' +
                '<article class="post"></article>';
            }
          }
          renderArticle(post);
        })
        .catch(function () {});
    }
  }

  fetchJson(configUrl())
    .then(boot)
    .catch(function () { boot({}); });
})();
