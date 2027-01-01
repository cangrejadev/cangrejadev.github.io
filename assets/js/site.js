/* Alejandra Zerdá — site behaviour (no dependencies) */
(function () {
  "use strict";

  var root = document.documentElement;
  var TAG_COLORS = ["purple", "blue", "green", "orange", "pink", "yellow"];

  // Title/description per language come from the HTML (editable in the
  // admin panel): <title> + meta[name=description] for English, and
  // meta[name=title-es] / meta[name=description-es] for Spanish.
  function metaContent(name) {
    var m = document.querySelector('meta[name="' + name + '"]');
    return m ? m.getAttribute("content") || "" : "";
  }
  var META = {
    en: {
      title: document.title,
      description: metaContent("description"),
      theme: "Toggle dark mode",
    },
    es: {
      title: metaContent("title-es") || document.title,
      description: metaContent("description-es") || metaContent("description"),
      theme: "Cambiar modo oscuro",
    },
  };

  function store(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {}
  }

  function currentLang() {
    return root.getAttribute("data-ui-lang") === "es" ? "es" : "en";
  }

  /* ---------- Language ---------- */
  function applyLang(lang, persist) {
    root.setAttribute("data-ui-lang", lang);
    root.setAttribute("lang", lang);
    document.title = META[lang].title;
    var desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute("content", META[lang].description);
    document.querySelectorAll("[data-set-lang]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-set-lang") === lang));
    });
    var tt = document.getElementById("themeToggle");
    if (tt) tt.setAttribute("aria-label", META[lang].theme);
    formatDates(lang);
    if (persist) store("az-lang", lang);
  }

  document.querySelectorAll("[data-set-lang]").forEach(function (b) {
    b.addEventListener("click", function () {
      applyLang(b.getAttribute("data-set-lang"), true);
    });
  });

  /* ---------- Theme ---------- */
  function isDark() {
    var t = root.getAttribute("data-theme");
    if (t) return t === "dark";
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  var themeBtn = document.getElementById("themeToggle");
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var next = isDark() ? "light" : "dark";
      root.setAttribute("data-theme", next);
      store("az-theme", next);
    });
  }

  /* ---------- Roles (from data-elements, editable in admin) ---------- */
  var roles = document.querySelector(".roles[data-elements]");
  if (roles) {
    var list = (roles.getAttribute("data-elements") || "")
      .split(",")
      .map(function (s) {
        return s.trim().replace(/\.$/, "");
      })
      .filter(Boolean);
    roles.textContent = "";
    list.forEach(function (r, i) {
      var t = document.createElement("span");
      t.className = "tag tag-" + TAG_COLORS[i % TAG_COLORS.length];
      t.textContent = r;
      roles.appendChild(t);
    });
  }

  /* ---------- Google Analytics (GA4) ---------- */
  // Loads gtag.js only when a real measurement ID is provided and the
  // visitor hasn't enabled Do Not Track. The ID lives in a <meta> tag
  // so the admin panel can edit it without touching the script.
  (function () {
    try {
      var meta = document.querySelector('meta[name="ga-measurement-id"]');
      if (!meta) return;
      var id = (meta.getAttribute("content") || "").trim();
      if (!id || id === "G-XXXXXXXXXX") return;             // placeholder
      if (!/^G-[A-Z0-9]{6,}$/.test(id)) return;              // invalid format
      if (navigator.doNotTrack === "1" || window.doNotTrack === "1") return;
      var s = document.createElement("script");
      s.async = true;
      s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
      document.head.appendChild(s);
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag("js", new Date());
      window.gtag("config", id, { anonymize_ip: true });
    } catch (e) {}
  })();

  /* ---------- Email obfuscation ---------- */
  // The real address is never dropped into the DOM as text or as a
  // mailto: href. Visible labels use the human-readable "user (at)
  // domain (dot) tld" form, and the real mailto: link is only built
  // the moment a human focuses, hovers over or clicks the link.
  function emailAt(el) {
    var u = el.getAttribute("data-user") || "";
    var d = el.getAttribute("data-domain") || "";
    if (!u || !d) return "";
    // String.fromCharCode keeps the literal "@" out of the source too
    return u + String.fromCharCode(64) + d;
  }
  function obfuscateDisplay(u, d) {
    return u + " (at) " + d.replace(/\./g, " (dot) ");
  }
  document.querySelectorAll(".obf-email").forEach(function (el) {
    // The CSS ::before pseudo-element paints user@domain from the data
    // attributes, so the DOM text content stays empty and the string
    // never appears in copy, in textContent, or in find-in-page.
    if (el.textContent.trim()) el.textContent = "";
  });
  document.querySelectorAll(".obf-email-link").forEach(function (a) {
    // Keep href="#" permanently so "Copy link address" and the browser's
    // status bar never expose the email. The real mailto: is opened only
    // when the visitor clicks, via window.location.
    a.addEventListener("click", function (ev) {
      var e = emailAt(a);
      if (!e) return;
      ev.preventDefault();
      window.location.href = "mailto:" + e;
    });
    // Block the context menu on these links so right-click → copy link
    // can't leak anything either.
    a.addEventListener("contextmenu", function (ev) {
      ev.preventDefault();
    });
  });

  /* ---------- Mobile menu ---------- */
  var menuBtn = document.getElementById("menuToggle");
  var nav = document.getElementById("mainnav");
  if (menuBtn && nav) {
    menuBtn.addEventListener("click", function () {
      var open = !nav.classList.contains("open");
      nav.classList.toggle("open", open);
      menuBtn.setAttribute("aria-expanded", String(open));
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) {
        nav.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* ---------- Comma lists -> tags ---------- */
  function tagify(el, color) {
    var items = el.textContent
      .split(",")
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
    el.textContent = "";
    items.forEach(function (txt, i) {
      var t = document.createElement("span");
      t.className = "tag tag-" + (color || TAG_COLORS[i % TAG_COLORS.length]);
      t.textContent = txt;
      el.appendChild(t);
    });
  }
  document.querySelectorAll(".card-body .tags").forEach(function (el) {
    tagify(el, "gray");
  });
  document.querySelectorAll(".skill-tags").forEach(function (el) {
    var m = el.className.match(/tag-color-(\w+)/);
    tagify(el, m ? m[1] : null);
  });

  /* ---------- Testimonial initials ---------- */
  document.querySelectorAll(".testimonial-item figcaption").forEach(function (fc) {
    var name = fc.querySelector(".t-name");
    if (!name || fc.querySelector(".t-avatar")) return;
    var initials = name.textContent
      .trim()
      .split(/\s+/)
      .filter(function (w) {
        return /^[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(w);
      })
      .slice(0, 2)
      .map(function (w) {
        return w.charAt(0).toUpperCase();
      })
      .join("");
    var av = document.createElement("span");
    av.className = "t-avatar";
    av.setAttribute("aria-hidden", "true");
    av.textContent = initials;
    fc.insertBefore(av, fc.firstChild);
  });

  /* ---------- Toggles without body ---------- */
  var toggles = Array.prototype.slice.call(document.querySelectorAll(".timeline-item"));
  toggles.forEach(function (d) {
    if (!d.querySelector(".timeline-content")) {
      d.classList.add("no-body");
      d.querySelector("summary").addEventListener("click", function (e) {
        e.preventDefault();
      });
      d.querySelector("summary").setAttribute("tabindex", "-1");
    }
  });
  var toggleAll = document.getElementById("toggleAll");
  if (toggleAll) {
    var expandable = toggles.filter(function (d) {
      return !d.classList.contains("no-body") && d.closest('[data-edu-list="experience"]');
    });
    if (expandable[0]) expandable[0].open = true;
    toggleAll.addEventListener("click", function () {
      var open = toggleAll.getAttribute("aria-expanded") !== "true";
      expandable.forEach(function (d) {
        d.open = open;
      });
      toggleAll.setAttribute("aria-expanded", String(open));
      var spans = toggleAll.querySelectorAll("[data-lang]");
      spans.forEach(function (s) {
        var es = s.getAttribute("data-lang") === "es";
        s.textContent = open
          ? es ? "Contraer todo" : "Collapse all"
          : es ? "Expandir todo" : "Expand all";
      });
    });
  }

  /* ---------- Portfolio filter (database views) ---------- */
  var views = document.querySelectorAll(".db-view[data-filter]");
  views.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var f = btn.getAttribute("data-filter");
      views.forEach(function (b) {
        var on = b === btn;
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", String(on));
      });
      document.querySelectorAll(".portfolio-item").forEach(function (item) {
        var cats = (item.getAttribute("data-category") || "").split(/\s+/);
        item.classList.toggle("is-hidden", f !== "*" && cats.indexOf(f) === -1);
      });
    });
  });

  /* ---------- Dates ---------- */
  function formatDates(lang) {
    document.querySelectorAll("time.b-date[datetime]").forEach(function (t) {
      var d = new Date(t.getAttribute("datetime") + "T12:00:00");
      if (isNaN(d)) return;
      try {
        t.textContent = d.toLocaleDateString(lang === "es" ? "es-CO" : "en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
      } catch (e) {}
    });
  }

  /* ---------- Top bar border + TOC highlight ---------- */
  var topbar = document.querySelector(".topbar");
  function onScroll() {
    if (topbar) topbar.classList.toggle("scrolled", window.scrollY > 8);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  var tocLinks = Array.prototype.slice.call(document.querySelectorAll("#myMenu a"));
  if ("IntersectionObserver" in window && tocLinks.length) {
    var byId = {};
    tocLinks.forEach(function (a) {
      var href = a.getAttribute("href") || "";
      var hash = href.indexOf("#");
      if (hash === -1) return;
      byId[href.slice(hash + 1)] = a;
    });
    var obs = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting && byId[en.target.id]) {
            tocLinks.forEach(function (a) {
              a.classList.remove("active");
            });
            byId[en.target.id].classList.add("active");
          }
        });
      },
      { rootMargin: "-30% 0px -60% 0px" }
    );
    Object.keys(byId).forEach(function (id) {
      var sec = document.getElementById(id);
      if (sec) obs.observe(sec);
    });
  }

  applyLang(currentLang(), false);

  /* ---------- Blog listing pagination (same pager as the web design gallery) ---------- */
  (function () {
    var PAGE_SIZE = 8;
    var grid = document.querySelector('[data-blog-list="posts"]');
    var pager = document.getElementById("blogPager");
    if (!grid || !pager) return;

    var currentPage = 1;
    try {
      var requested = parseInt(new URLSearchParams(location.search).get("page") || "1", 10);
      if (requested > 0) currentPage = requested;
    } catch (e) {}
    var pagesEl = pager.querySelector("[data-blog-pages]");
    var statusEl = pager.querySelector("[data-blog-status]");
    var prevBtn = pager.querySelector('[data-blog-page="prev"]');
    var nextBtn = pager.querySelector('[data-blog-page="next"]');

    function cards() {
      return Array.prototype.slice.call(grid.querySelectorAll(".wd-card"));
    }

    function renderPager(totalPages) {
      if (!pagesEl) return;
      if (totalPages <= 1) {
        pager.hidden = true;
        pagesEl.innerHTML = "";
        if (statusEl) statusEl.textContent = "";
        return;
      }
      pager.hidden = false;
      pagesEl.innerHTML = "";
      for (var i = 1; i <= totalPages; i++) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pager-btn" + (i === currentPage ? " active" : "");
        btn.setAttribute("data-blog-page", String(i));
        btn.setAttribute("aria-label", (currentLang() === "es" ? "Página " : "Page ") + i);
        if (i === currentPage) btn.setAttribute("aria-current", "page");
        btn.textContent = String(i);
        pagesEl.appendChild(btn);
      }
      if (prevBtn) prevBtn.disabled = currentPage <= 1;
      if (nextBtn) nextBtn.disabled = currentPage >= totalPages;
      if (statusEl) {
        statusEl.innerHTML =
          '<span data-lang="en">Page ' + currentPage + " of " + totalPages + "</span>" +
          '<span data-lang="es">Página ' + currentPage + " de " + totalPages + "</span>";
      }
    }

    function renderPage(scroll) {
      var list = cards();
      var totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE) || 1);
      if (currentPage > totalPages) currentPage = totalPages;
      if (currentPage < 1) currentPage = 1;
      var start = (currentPage - 1) * PAGE_SIZE;
      var end = start + PAGE_SIZE;
      list.forEach(function (card, index) {
        card.classList.toggle("is-offpage", index < start || index >= end);
      });
      renderPager(list.length > PAGE_SIZE ? totalPages : 1);
      if (scroll) {
        var section = document.querySelector(".blog-index");
        if (section) {
          var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          section.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
        }
      }
    }

    pager.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-blog-page]");
      if (!btn || btn.disabled) return;
      var totalPages = Math.max(1, Math.ceil(cards().length / PAGE_SIZE));
      var action = btn.getAttribute("data-blog-page");
      var next = currentPage;
      if (action === "prev") next = currentPage - 1;
      else if (action === "next") next = currentPage + 1;
      else next = parseInt(action, 10);
      if (!next || next === currentPage || next < 1 || next > totalPages) return;
      currentPage = next;
      try {
        var url = new URL(location.href);
        if (currentPage > 1) url.searchParams.set("page", String(currentPage));
        else url.searchParams.delete("page");
        history.replaceState(null, "", url);
      } catch (e) {}
      renderPage(true);
    });

    document.querySelectorAll("[data-set-lang]").forEach(function (b) {
      b.addEventListener("click", function () {
        pager.setAttribute(
          "aria-label",
          currentLang() === "es" ? "Páginas del blog" : "Blog pages"
        );
        renderPager(cards().length > PAGE_SIZE ? Math.ceil(cards().length / PAGE_SIZE) : 1);
      });
    });

    renderPage(false);
    document.addEventListener("blog:posts-rendered", function () {
      currentPage = 1;
      renderPage(false);
    });
  })();


  /* ---------- Web design gallery filter + pagination ---------- */
  (function () {
    var PAGE_SIZE = 8;
    var views = document.querySelectorAll("[data-wd-filter]");
    var grid = document.querySelector('[data-webdesign-list="items"]');
    var pager = document.getElementById("wdPager");
    if (!views.length || !grid) return;

    var currentFilter = "*";
    var currentPage = 1;
    var pagesEl = pager ? pager.querySelector("[data-pager-pages]") : null;
    var statusEl = pager ? pager.querySelector("[data-pager-status]") : null;
    var prevBtn = pager ? pager.querySelector('[data-page="prev"]') : null;
    var nextBtn = pager ? pager.querySelector('[data-page="next"]') : null;

    function matchingCards() {
      return Array.prototype.filter.call(grid.querySelectorAll(".wd-card"), function (card) {
        var cats = (card.getAttribute("data-category") || "").split(/\s+/);
        return currentFilter === "*" || cats.indexOf(currentFilter) !== -1;
      });
    }

    function renderPager(totalPages) {
      if (!pager || !pagesEl) return;
      if (totalPages <= 1) {
        pager.hidden = true;
        pagesEl.innerHTML = "";
        if (statusEl) statusEl.textContent = "";
        return;
      }
      pager.hidden = false;
      pagesEl.innerHTML = "";
      for (var i = 1; i <= totalPages; i++) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pager-btn" + (i === currentPage ? " active" : "");
        btn.setAttribute("data-page", String(i));
        btn.setAttribute("aria-label", (currentLang() === "es" ? "Página " : "Page ") + i);
        if (i === currentPage) btn.setAttribute("aria-current", "page");
        btn.textContent = String(i);
        pagesEl.appendChild(btn);
      }
      if (prevBtn) prevBtn.disabled = currentPage <= 1;
      if (nextBtn) nextBtn.disabled = currentPage >= totalPages;
      if (statusEl) {
        statusEl.innerHTML =
          '<span data-lang="en">Page ' + currentPage + " of " + totalPages + "</span>" +
          '<span data-lang="es">Página ' + currentPage + " de " + totalPages + "</span>";
      }
    }

    function renderGallery(scroll) {
      var cards = Array.prototype.slice.call(grid.querySelectorAll(".wd-card"));
      var matched = matchingCards();
      var totalPages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE) || 1);
      if (!matched.length) totalPages = 1;
      if (currentPage > totalPages) currentPage = totalPages;
      if (currentPage < 1) currentPage = 1;
      var start = (currentPage - 1) * PAGE_SIZE;
      var end = start + PAGE_SIZE;
      var matchIndex = 0;
      cards.forEach(function (card) {
        var cats = (card.getAttribute("data-category") || "").split(/\s+/);
        var match = currentFilter === "*" || cats.indexOf(currentFilter) !== -1;
        card.classList.toggle("is-hidden", !match);
        if (!match) {
          card.classList.remove("is-offpage");
          return;
        }
        card.classList.toggle("is-offpage", matchIndex < start || matchIndex >= end);
        matchIndex += 1;
      });
      renderPager(matched.length > PAGE_SIZE ? totalPages : 1);
      if (scroll) {
        var section = document.getElementById("web-design");
        if (section) {
          var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          section.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
        }
      }
    }

    views.forEach(function (btn) {
      btn.addEventListener("click", function () {
        currentFilter = btn.getAttribute("data-wd-filter") || "*";
        currentPage = 1;
        views.forEach(function (b) {
          var on = b === btn;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", String(on));
        });
        renderGallery(false);
      });
    });

    if (pager) {
      pager.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-page]");
        if (!btn || btn.disabled) return;
        var matched = matchingCards();
        var totalPages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
        var action = btn.getAttribute("data-page");
        var next = currentPage;
        if (action === "prev") next = currentPage - 1;
        else if (action === "next") next = currentPage + 1;
        else next = parseInt(action, 10);
        if (!next || next === currentPage || next < 1 || next > totalPages) return;
        currentPage = next;
        renderGallery(true);
      });
    }

    document.querySelectorAll("[data-set-lang]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (pager) {
          pager.setAttribute(
            "aria-label",
            currentLang() === "es" ? "Páginas de diseños web" : "Website design pages"
          );
        }
        renderPager(matchingCards().length > PAGE_SIZE ? Math.ceil(matchingCards().length / PAGE_SIZE) : 1);
      });
    });

    renderGallery(false);
  })();

})();