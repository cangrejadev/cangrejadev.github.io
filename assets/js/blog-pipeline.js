/* Blog Markdown pipeline: parse, render, and generate published files. */
(function (root) {
  "use strict";

  var SITE = {
    author: "Alejandra Zerdá",
    authorFull: "Alejandra Zerdá Guzmán",
    siteName: "Alejandra Zerdá",
    origin: "https://www.cangreja.dev",
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/'/g, "&#39;");
  }

  function slugify(text) {
    return String(text || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
  }

  function yamlQuote(value) {
    value = value == null ? "" : String(value);
    if (!value) return '""';
    if (/[:#\[\]\{\}&*!|>'"%@`,]|^\s|\s$|^[-?]/.test(value) || /^(true|false|null|yes|no)$/i.test(value)) {
      return JSON.stringify(value);
    }
    return value;
  }

  function parseYamlValue(raw) {
    raw = String(raw || "").trim();
    if (!raw) return "";
    if (raw === "[]") return [];
    if (raw === "null" || raw === "~") return "";
    if ((raw.charAt(0) === '"' && raw.charAt(raw.length - 1) === '"') || (raw.charAt(0) === "'" && raw.charAt(raw.length - 1) === "'")) {
      try {
        return JSON.parse(raw.charAt(0) === "'" ? '"' + raw.slice(1, -1).replace(/"/g, '\\"') + '"' : raw);
      } catch (e) {
        return raw.slice(1, -1);
      }
    }
    return raw;
  }

  function parseFrontMatter(text) {
    text = String(text || "").replace(/^\uFEFF/, "");
    var meta = {
      title: "",
      slug: "",
      date: "",
      excerpt: "",
      excerpt_en: "",
      description: "",
      home_title: "",
      home_excerpt: "",
      categories: [],
      tags: [],
      featured: "",
      card: "",
    };
    var body = text;
    if (text.indexOf("---") === 0) {
      var end = text.indexOf("\n---", 3);
      if (end !== -1) {
        var fm = text.slice(3, end).replace(/^\r?\n/, "");
        body = text.slice(end + 4).replace(/^\r?\n/, "");
        var lines = fm.split(/\r?\n/);
        var currentList = null;
        lines.forEach(function (line) {
          var listItem = line.match(/^\s*-\s+(.*)$/);
          if (listItem && currentList) {
            meta[currentList].push(String(parseYamlValue(listItem[1])));
            return;
          }
          var kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
          if (!kv) return;
          var key = kv[1];
          var value = kv[2];
          if (value === "" || value === "|" || value === ">") {
            if (key === "categories" || key === "tags") {
              meta[key] = [];
              currentList = key;
            } else {
              meta[key] = "";
              currentList = null;
            }
            return;
          }
          currentList = null;
          var parsed = parseYamlValue(value);
          if (key === "categories" || key === "tags") {
            meta[key] = Array.isArray(parsed)
              ? parsed
              : String(parsed)
                  .split(",")
                  .map(function (s) { return s.trim(); })
                  .filter(Boolean);
          } else {
            meta[key] = parsed;
          }
        });
      }
    }
    if (!meta.slug && meta.title) meta.slug = slugify(meta.title);
    if (!Array.isArray(meta.categories)) meta.categories = [];
    if (!Array.isArray(meta.tags)) meta.tags = [];
    return { meta: meta, body: body };
  }

  function serializeMarkdown(meta, body) {
    meta = meta || {};
    var cats = meta.categories || [];
    var tags = meta.tags || [];
    function listBlock(name, values) {
      if (!values.length) return name + ": []";
      return name + ":\n" + values.map(function (v) { return "  - " + yamlQuote(v); }).join("\n");
    }
    var lines = [
      "---",
      "title: " + yamlQuote(meta.title || ""),
      "slug: " + yamlQuote(meta.slug || ""),
      "date: " + yamlQuote(meta.date || ""),
      "excerpt: " + yamlQuote(meta.excerpt || ""),
      "excerpt_en: " + yamlQuote(meta.excerpt_en || ""),
      "description: " + yamlQuote(meta.description || meta.excerpt || ""),
      "home_title: " + yamlQuote(meta.home_title || meta.title || ""),
      "home_excerpt: " + yamlQuote(meta.home_excerpt || meta.excerpt || ""),
      listBlock("categories", cats),
      listBlock("tags", tags),
      "featured: " + yamlQuote(meta.featured || ""),
      "card: " + yamlQuote(meta.card || meta.featured || ""),
      "---",
      "",
      String(body || "").replace(/^\uFEFF/, "").replace(/\s+$/, "") + "\n",
    ];
    return lines.join("\n");
  }

  function safeUrl(url) {
    url = String(url || "").trim();
    if (!url) return "";
    if (/^(https?:|mailto:)/i.test(url)) return url;
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return "";
    return url;
  }

  function rewriteAsset(url, prefix) {
    url = safeUrl(url);
    if (!url) return "";
    if (/^(https?:|mailto:)/i.test(url)) return url;
    var clean = url.replace(/^(\.\.\/)+/, "").replace(/^\.\//, "").replace(/^\//, "");
    if (clean.indexOf("assets/") === 0) return (prefix || "") + clean;
    return url;
  }

  function renderInline(text, prefix) {
    var src = String(text || "");
    var out = "";
    var i = 0;
    function takeUntil(end) {
      var j = src.indexOf(end, i);
      if (j === -1) return null;
      var chunk = src.slice(i, j);
      i = j + end.length;
      return chunk;
    }
    while (i < src.length) {
      if (src.charAt(i) === "\\" && i + 1 < src.length) {
        out += escapeHtml(src.charAt(i + 1));
        i += 2;
        continue;
      }
      if (src.charAt(i) === "`") {
        i += 1;
        var code = takeUntil("`");
        if (code == null) {
          out += "`";
          continue;
        }
        out += "<code>" + escapeHtml(code) + "</code>";
        continue;
      }
      if (src.slice(i, i + 2) === "![") {
        var altEnd = src.indexOf("](", i + 2);
        if (altEnd !== -1) {
          var close = src.indexOf(")", altEnd + 2);
          if (close !== -1) {
            var alt = src.slice(i + 2, altEnd);
            var imgUrl = rewriteAsset(src.slice(altEnd + 2, close), prefix);
            i = close + 1;
            if (imgUrl) out += '<img src="' + escapeAttr(imgUrl) + '" alt="' + escapeAttr(alt) + '">';
            continue;
          }
        }
      }
      if (src.charAt(i) === "[") {
        var labelEnd = src.indexOf("](", i + 1);
        if (labelEnd !== -1) {
          var hrefEnd = src.indexOf(")", labelEnd + 2);
          if (hrefEnd !== -1) {
            var label = src.slice(i + 1, labelEnd);
            var href = rewriteAsset(src.slice(labelEnd + 2, hrefEnd), prefix);
            i = hrefEnd + 1;
            var inner = renderInline(label, prefix);
            if (href) {
              var extra = /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : "";
              out += '<a href="' + escapeAttr(href) + '"' + extra + ">" + inner + "</a>";
            } else {
              out += inner;
            }
            continue;
          }
        }
      }
      if (src.slice(i, i + 3) === "***") {
        i += 3;
        var both = takeUntil("***");
        if (both != null) {
          out += "<strong><em>" + renderInline(both, prefix) + "</em></strong>";
          continue;
        }
        i -= 3;
      }
      if (src.slice(i, i + 2) === "**") {
        i += 2;
        var bold = takeUntil("**");
        if (bold != null) {
          out += "<strong>" + renderInline(bold, prefix) + "</strong>";
          continue;
        }
        i -= 2;
      }
      if (src.charAt(i) === "*" && src.charAt(i + 1) !== " ") {
        i += 1;
        var ital = takeUntil("*");
        if (ital != null) {
          out += "<em>" + renderInline(ital, prefix) + "</em>";
          continue;
        }
        i -= 1;
      }
      out += escapeHtml(src.charAt(i));
      i += 1;
    }
    return out.replace(/  \n/g, "<br>\n");
  }

  function isTableSep(line) {
    return /^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(line);
  }

  function splitRow(line) {
    var trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return trimmed.split("|").map(function (c) { return c.trim(); });
  }

  function renderMarkdown(markdown, options) {
    options = options || {};
    var prefix = options.assetPrefix || "";
    var lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
    var html = [];
    var i = 0;

    function flushParagraph(buf) {
      var text = buf.join("\n").trim();
      if (text) html.push("<p>" + renderInline(text, prefix) + "</p>");
    }

    while (i < lines.length) {
      var line = lines[i];
      if (/^\s*```/.test(line)) {
        var fence = [];
        i += 1;
        while (i < lines.length && !/^\s*```/.test(lines[i])) {
          fence.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        html.push("<pre><code>" + escapeHtml(fence.join("\n")) + "</code></pre>");
        continue;
      }
      if (/^\s*---+\s*$/.test(line) || /^\s*\*\*\*+\s*$/.test(line)) {
        html.push("<hr>");
        i += 1;
        continue;
      }
      var heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        var level = heading[1].length;
        html.push("<h" + level + ">" + renderInline(heading[2].trim(), prefix) + "</h" + level + ">");
        i += 1;
        continue;
      }
      if (/^\s*>/.test(line)) {
        var quote = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          quote.push(lines[i].replace(/^\s*>\s?/, ""));
          i += 1;
        }
        html.push("<blockquote>" + renderMarkdown(quote.join("\n"), options) + "</blockquote>");
        continue;
      }
      if (line.indexOf("|") !== -1 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        var header = splitRow(line);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf("|") !== -1 && lines[i].trim()) {
          rows.push(splitRow(lines[i]));
          i += 1;
        }
        var table = ["<table><thead><tr>"];
        header.forEach(function (cell) {
          table.push("<th>" + renderInline(cell, prefix) + "</th>");
        });
        table.push("</tr></thead><tbody>");
        rows.forEach(function (row) {
          table.push("<tr>");
          header.forEach(function (_, idx) {
            table.push("<td>" + renderInline(row[idx] || "", prefix) + "</td>");
          });
          table.push("</tr>");
        });
        table.push("</tbody></table>");
        html.push(table.join(""));
        continue;
      }
      var listMatch = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
      if (listMatch) {
        var parsed = parseList(lines, i);
        html.push(renderList(parsed.items, parsed.ordered, prefix));
        i = parsed.next;
        continue;
      }
      if (!line.trim()) {
        i += 1;
        continue;
      }
      var para = [line];
      i += 1;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^\s*```/.test(lines[i]) &&
        !/^(#{1,6})\s+/.test(lines[i]) &&
        !/^\s*>/.test(lines[i]) &&
        !/^(\s*)([-*]|\d+\.)\s+/.test(lines[i]) &&
        !/^\s*---+\s*$/.test(lines[i]) &&
        !(lines[i].indexOf("|") !== -1 && i + 1 < lines.length && isTableSep(lines[i + 1]))
      ) {
        para.push(lines[i]);
        i += 1;
      }
      flushParagraph(para);
    }
    return html.join("\n");
  }

  function parseList(lines, start) {
    var first = lines[start].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
    var baseIndent = first[1].length;
    var ordered = /\d+\./.test(first[2]);
    var items = [];
    var i = start;
    while (i < lines.length) {
      var m = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
      if (m && m[1].length === baseIndent && /\d+\./.test(m[2]) === ordered) {
        var item = { text: [m[3]], children: [] };
        i += 1;
        while (i < lines.length) {
          var next = lines[i];
          var nested = next.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
          if (nested && nested[1].length > baseIndent) {
            var child = parseList(lines, i);
            item.children.push(child);
            i = child.next;
            continue;
          }
          if (nested && nested[1].length <= baseIndent) break;
          if (!next.trim()) {
            var look = lines[i + 1] || "";
            var lookList = look.match(/^(\s*)([-*]|\d+\.)\s+/);
            if (lookList && lookList[1].length >= baseIndent) {
              i += 1;
              continue;
            }
            break;
          }
          if (/^\s+/.test(next) || /^\s*```/.test(next)) {
            item.text.push(next.replace(/^\s{0,4}/, ""));
            i += 1;
            continue;
          }
          break;
        }
        items.push(item);
        continue;
      }
      break;
    }
    return { items: items, ordered: ordered, next: i };
  }

  function renderList(items, ordered, prefix) {
    var tag = ordered ? "ol" : "ul";
    var out = ["<" + tag + ">"];
    items.forEach(function (item) {
      var body = item.text.join("\n");
      var inner;
      if (/```/.test(body) || /\n\s*[-*]|\n\s*\d+\./.test(body)) {
        inner = renderMarkdown(body, { assetPrefix: prefix });
      } else {
        inner = renderInline(body.replace(/\n/g, " "), prefix);
      }
      item.children.forEach(function (child) {
        inner += renderList(child.items, child.ordered, prefix);
      });
      out.push("<li>" + inner + "</li>");
    });
    out.push("</" + tag + ">");
    return out.join("");
  }

  function categoryLabels(categories) {
    var first = (categories && categories[0]) || "";
    if (/desarrollo web/i.test(first)) return { en: "Web development", es: "Desarrollo web" };
    return { en: "Blog", es: "Blog" };
  }

  function chipsHtml(meta) {
    var chips = [];
    (meta.categories || []).concat(meta.tags || []).forEach(function (item) {
      if (item && chips.indexOf(item) === -1) chips.push(item);
    });
    if (!chips.length) chips.push("Blog");
    return chips.map(function (c) { return "<span>" + escapeHtml(c) + "</span>"; }).join("");
  }

  function sortPosts(posts) {
    return posts.slice().sort(function (a, b) {
      var da = (a.meta && a.meta.date) || a.date || "";
      var db = (b.meta && b.meta.date) || b.date || "";
      if (da === db) return String((a.meta && a.meta.title) || a.title || "").localeCompare(String((b.meta && b.meta.title) || b.title || ""));
      return da < db ? 1 : -1;
    });
  }

  function postRecord(entry) {
    var meta = entry.meta || entry;
    return {
      slug: meta.slug,
      title: meta.title,
      date: meta.date,
      categories: meta.categories || [],
      tags: meta.tags || [],
      excerpt: meta.excerpt || "",
      excerpt_en: meta.excerpt_en || "",
      featured: meta.featured || null,
      card: meta.card || meta.featured || null,
    };
  }

  function generatePostsJson(entries) {
    var records = sortPosts(entries).map(postRecord);
    return JSON.stringify(records, null, 2) + "\n";
  }

  function chromeHead(opts) {
    return (
      "<!DOCTYPE html>\n<html lang=\"es\" data-ui-lang=\"es\">\n  <head>\n" +
      "    <meta charset=\"UTF-8\">\n" +
      "    <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "    <title>" + escapeHtml(opts.title) + "</title>\n" +
      "    <meta name=\"description\" content=\"" + escapeAttr(opts.description) + "\">\n" +
      "    <meta name=\"title-es\" content=\"" + escapeAttr(opts.title) + "\">\n" +
      "    <meta name=\"description-es\" content=\"" + escapeAttr(opts.description) + "\">\n" +
      "    <meta name=\"author\" content=\"" + escapeAttr(SITE.authorFull) + "\">\n" +
      "    <meta property=\"og:title\" content=\"" + escapeAttr(opts.title) + "\">\n" +
      "    <meta property=\"og:description\" content=\"" + escapeAttr(opts.description) + "\">\n" +
      "    <meta property=\"og:type\" content=\"article\">\n" +
      "    <link rel=\"canonical\" href=\"" + escapeAttr(opts.canonical) + "\">\n" +
      "    <link rel=\"icon\" type=\"image/png\" href=\"" + opts.assetPrefix + "assets/img/favicon.png\">\n" +
      "    <link rel=\"icon\" href=\"" + opts.assetPrefix + "assets/img/favicon.ico\">\n" +
      "    <script>\n" +
      "      (function () {\n" +
      "        var root = document.documentElement;\n" +
      "        var lang = null;\n" +
      "        var theme = null;\n" +
      "        try {\n" +
      "          var params = new URLSearchParams(location.search);\n" +
      "          lang = params.get(\"lang\");\n" +
      "        } catch (e) {}\n" +
      "        try {\n" +
      "          lang = lang || localStorage.getItem(\"az-lang\");\n" +
      "          theme = localStorage.getItem(\"az-theme\");\n" +
      "        } catch (e) {}\n" +
      "        if (lang !== \"es\" && lang !== \"en\") {\n" +
      "          lang = /^es\\b/i.test(navigator.language || \"\") ? \"es\" : \"en\";\n" +
      "        }\n" +
      "        root.setAttribute(\"data-ui-lang\", lang);\n" +
      "        root.setAttribute(\"lang\", lang);\n" +
      "        if (theme === \"dark\" || theme === \"light\") root.setAttribute(\"data-theme\", theme);\n" +
      "      })();\n" +
      "    </script>\n" +
      "    <link rel=\"stylesheet\" href=\"" + opts.assetPrefix + "assets/css/fonts.css\">\n" +
      "    <link rel=\"stylesheet\" href=\"" + opts.assetPrefix + "assets/css/style.css\">\n" +
      "    <link rel=\"stylesheet\" href=\"" + opts.assetPrefix + "componentes/componentes.css\">\n" +
      "    <link rel=\"stylesheet\" href=\"" + opts.assetPrefix + "assets/css/site.css\">\n" +
      "    <link rel=\"stylesheet\" href=\"" + opts.assetPrefix + "assets/css/blog.css\">\n" +
      (opts.extraHead || "") +
      "  </head>\n"
    );
  }

  function chromeHeader(opts) {
    var p = opts.rootPrefix;
    return (
      "  <body>\n" +
      "    <a class=\"skip-link\" href=\"#main\">\n" +
      "      <span data-lang=\"en\">Skip to content</span><span data-lang=\"es\">Saltar al contenido</span>\n" +
      "    </a>\n\n" +
      "    <header class=\"topbar\">\n" +
      "      <a class=\"brand\" href=\"/\" aria-label=\"Alejandra Zerdá\">\n" +
      "        <img class=\"brand-icon\" src=\"" + opts.assetPrefix + "assets/img/logo-cangreja.png\" alt=\"Cangreja.dev\" width=\"199\" height=\"46\">\n" +
      "      </a>\n" +
      "      <nav class=\"mainnav\" id=\"mainnav\" aria-label=\"Main\">\n" +
      "        <ul id=\"myMenu\">\n" +
      "          <li data-menuanchor=\"about\"><a href=\"/#about\"><span data-lang=\"en\">About me</span><span data-lang=\"es\">Sobre mí</span></a></li>\n" +
      "          <li data-menuanchor=\"services\"><a href=\"/#services\"><span data-lang=\"en\">Services</span><span data-lang=\"es\">Servicios</span></a></li>\n" +
      "          <li data-menuanchor=\"process\"><a href=\"/#process\"><span data-lang=\"en\">How I work</span><span data-lang=\"es\">Cómo trabajo</span></a></li>\n" +
      "          <li data-menuanchor=\"portfolio\"><a href=\"/#portfolio\"><span data-lang=\"en\">Projects</span><span data-lang=\"es\">Proyectos</span></a></li>\n" +
      "          <li data-menuanchor=\"web-design\"><a href=\"/#web-design\"><span data-lang=\"en\">Web design</span><span data-lang=\"es\">Diseños web</span></a></li>\n" +
      "          <li data-menuanchor=\"resume\"><a href=\"/#resume\"><span data-lang=\"en\">Experience</span><span data-lang=\"es\">Experiencia</span></a></li>\n" +
      "          <li data-menuanchor=\"client\"><a href=\"/#testimonial\"><span data-lang=\"en\">Recommendations</span><span data-lang=\"es\">Recomendaciones</span></a></li>\n" +
      "          <li data-menuanchor=\"blog\"><a href=\"/blog/\" class=\"active\"><span data-lang=\"en\">Blog</span><span data-lang=\"es\">Blog</span></a></li>\n" +
      "          <li data-menuanchor=\"contact\"><a href=\"/#contact\"><span data-lang=\"en\">Contact</span><span data-lang=\"es\">Contacto</span></a></li>\n" +
      "        </ul>\n" +
      "      </nav>\n" +
      "      <div class=\"topbar-actions\">\n" +
      "        <div class=\"lang-switch\" role=\"group\" aria-label=\"Language / Idioma\">\n" +
      "          <button type=\"button\" data-set-lang=\"es\" aria-pressed=\"false\">ES</button>\n" +
      "          <button type=\"button\" data-set-lang=\"en\" aria-pressed=\"false\">EN</button>\n" +
      "        </div>\n" +
      "        <button type=\"button\" class=\"icon-btn\" id=\"themeToggle\" aria-label=\"Toggle dark mode\">\n" +
      "          <svg class=\"i-moon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z\"></path></svg>\n" +
      "          <svg class=\"i-sun\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"4\"></circle><path d=\"M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4\"></path></svg>\n" +
      "        </button>\n" +
      "        <a class=\"btn btn-primary btn-sm topbar-cta\" href=\"/#contact\">\n" +
      "          ♥ <span data-lang=\"en\">Let's talk</span><span data-lang=\"es\">Hablemos</span>\n" +
      "        </a>\n" +
      "        <button type=\"button\" class=\"icon-btn menu-btn\" id=\"menuToggle\" aria-controls=\"mainnav\" aria-expanded=\"false\" aria-label=\"Menu\">\n" +
      "          <svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M4 7h16M4 12h16M4 17h16\"></path></svg>\n" +
      "        </button>\n" +
      "      </div>\n" +
      "    </header>\n"
    );
  }

  function chromeFooter(assetPrefix, scriptPrefix) {
    return (
      "    <footer class=\"footer\">\n" +
      "      <div class=\"page\">\n" +
      "        <p class=\"footer-quote\">\n" +
      "          <span data-lang=\"en\">“It's not about the tools you use, but what you create with them.”</span><span data-lang=\"es\">“No se trata de las herramientas que usas, sino de lo que creas con ellas.”</span>\n" +
      "        </p>\n" +
      "        <div class=\"footer-row\">\n" +
      "          <a href=\"/\"><img class=\"footer-logo\" src=\"" + assetPrefix + "assets/img/logo-cangreja.png\" alt=\"Cangreja.dev\" width=\"234\" height=\"54\"></a>\n" +
      "          <p>© 2026 Alejandra Zerdá Guzmán</p>\n" +
      "        </div>\n" +
      "      </div>\n" +
      "    </footer>\n\n" +
      "    <script src=\"" + scriptPrefix + "assets/js/site.js\"></script>\n" +
      "  </body>\n</html>\n"
    );
  }

  function generatePostHtml(meta, body, options) {
    options = options || {};
    var preview = !!options.preview;
    var assetPrefix = preview ? "" : "../../";
    var title = (meta.title || "Artículo") + " — " + SITE.siteName;
    var description = meta.description || meta.excerpt || meta.title || "";
    var featured = meta.featured ? rewriteAsset(meta.featured, assetPrefix) : "";
    var bodyHtml = renderMarkdown(body, { assetPrefix: assetPrefix });
    var html =
      chromeHead({
        title: title,
        description: description,
        canonical: SITE.origin + "/blog/" + meta.slug + "/",
        assetPrefix: assetPrefix,
        extraHead: preview ? "    <base href=\"" + (options.baseHref || "/") + "\">\n" : "",
      }) +
      chromeHeader({ assetPrefix: assetPrefix }) +
      "    <main id=\"main\" class=\"page blog-page\">\n" +
      "      <p class=\"post-back\"><a class=\"text-link\" href=\"/blog/\"><span data-lang=\"en\">← All articles</span><span data-lang=\"es\">← Todos los artículos</span></a></p>\n" +
      "      <article class=\"post\">\n" +
      "        <header class=\"post-header\">\n" +
      "          <p class=\"muted\"><span data-lang=\"en\">Article</span><span data-lang=\"es\">Artículo</span></p>\n" +
      "          <h1>" + escapeHtml(meta.title || "") + "</h1>\n" +
      "          <p class=\"post-meta\">\n" +
      "            <span>" + escapeHtml(SITE.author) + "</span>\n" +
      "            <time class=\"b-date\" datetime=\"" + escapeAttr(meta.date || "") + "\">" + escapeHtml(meta.date || "") + "</time>\n" +
      "          </p>\n" +
      "          <p class=\"chips post-chips\">" + chipsHtml(meta) + "</p>\n" +
      "        </header>\n" +
      (featured
        ? "        <figure class=\"post-featured\"><img src=\"" + escapeAttr(featured) + "\" alt=\"" + escapeAttr(meta.title || "") + "\"></figure>\n"
        : "") +
      "        <div class=\"post-body\">\n" +
      bodyHtml +
      "\n        </div>\n" +
      "      </article>\n" +
      "    </main>\n" +
      chromeFooter(assetPrefix, assetPrefix);
    return html;
  }

  function cardHtml(meta) {
    var labels = categoryLabels(meta.categories);
    var img = meta.card || meta.featured;
    var thumb = img
      ? '<span class="wd-thumb"><img src="../' + escapeAttr(String(img).replace(/^(\.\.\/)+/, "")) + '" alt="' + escapeAttr(meta.title || "") + '" loading="lazy"></span>'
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

  function rebuildBlogIndex(currentHtml, entries) {
    var cards = sortPosts(entries)
      .map(function (e) { return "            " + cardHtml(e.meta || e); })
      .join("\n");
    var next = currentHtml.replace(
      /(<div class="wd-grid" data-blog-list="posts">)([\s\S]*?)(\n\s*<\/div>\s*<nav class="pager")/,
      "$1\n" + cards + "\n        $3"
    );
    if (next === currentHtml) {
      throw new Error("No se encontró el listado del blog para actualizar.");
    }
    return next;
  }

  function homeItemHtml(meta) {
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

  function rebuildHomeIndex(currentHtml, entries) {
    var items = sortPosts(entries)
      .slice(0, 3)
      .map(function (e) { return "            " + homeItemHtml(e.meta || e); })
      .join("\n");
    var next = currentHtml.replace(
      /(<div class="blog-list" data-blog-list="posts">)([\s\S]*?)(\n\s*<\/div>)/,
      "$1\n" + items + "\n          $3"
    );
    if (next === currentHtml) {
      throw new Error("No se encontró la sección de blog del inicio para actualizar.");
    }
    return next;
  }

  function collectPublishFiles(entries, currentBlogIndex, currentHome, changedSlug) {
    var files = {};
    var sorted = sortPosts(entries);
    files["blog/posts.json"] = generatePostsJson(sorted);
    files["blog/index.html"] = rebuildBlogIndex(currentBlogIndex, sorted);
    files["index.html"] = rebuildHomeIndex(currentHome, sorted);
    sorted.forEach(function (entry) {
      var meta = entry.meta;
      files["blog/content/" + meta.slug + ".md"] = serializeMarkdown(meta, entry.body);
      if (!changedSlug || meta.slug === changedSlug) {
        files["blog/" + meta.slug + "/index.html"] = generatePostHtml(meta, entry.body);
      }
    });
    return files;
  }

  var api = {
    escapeHtml: escapeHtml,
    slugify: slugify,
    parseFrontMatter: parseFrontMatter,
    serializeMarkdown: serializeMarkdown,
    renderMarkdown: renderMarkdown,
    generatePostHtml: generatePostHtml,
    generatePostsJson: generatePostsJson,
    rebuildBlogIndex: rebuildBlogIndex,
    rebuildHomeIndex: rebuildHomeIndex,
    collectPublishFiles: collectPublishFiles,
    sortPosts: sortPosts,
    safeUrl: safeUrl,
  };

  root.BlogPipeline = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
