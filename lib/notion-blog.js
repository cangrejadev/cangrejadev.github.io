/* Lectura y escritura del blog en Notion. El token solo vive en el servidor. */
"use strict";

const fs = require("fs");
const path = require("path");

const NOTION_VERSION = "2026-03-11";
const SITE_ORIGIN = "https://www.cangreja.dev";
const DATA_SOURCE_ID = process.env.NOTION_DATA_SOURCE_ID || "4482f558-0bf4-81ce-8f60-000b1dce8aef";
const DATABASE_ID = process.env.NOTION_DATABASE_ID || "4482f5580bf48172acd1f10c97fd625c";

function token() {
  return process.env.NOTION_TOKEN || process.env.NOTION_API_KEY || "";
}

function ready() {
  return Boolean(token() && (DATA_SOURCE_ID || DATABASE_ID));
}

async function notion(method, apiPath, payload, query) {
  const url = new URL("https://api.notion.com/v1" + apiPath);
  if (query) Object.keys(query).forEach((key) => url.searchParams.set(key, query[key]));
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: "Bearer " + token(),
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { message: text }; }
  if (!res.ok) throw new Error("Notion " + res.status + ": " + (data.message || text));
  return data;
}

function richText(prop) {
  const items = (prop && (prop.rich_text || prop.title)) || [];
  return items.map((item) => item.plain_text || "").join("");
}

function multiNames(prop) {
  return ((prop && prop.multi_select) || []).map((item) => item.name).filter(Boolean);
}

function pageMeta(page) {
  const props = page.properties || {};
  const date = (((props.Fecha || {}).date) || {}).start || "";
  const status = (((props.Estado || {}).select) || {}).name || "Publicado";
  const featured = richText(props["Imagen destacada"]);
  const excerpt = richText(props["Resumen ES"]);
  const title = richText(props["Título"]);
  return {
    id: page.id,
    title,
    slug: richText(props.Slug),
    date: date.slice(0, 10),
    excerpt,
    excerpt_en: richText(props["Resumen EN"]),
    description: richText(props["Descripción"]) || excerpt,
    home_title: richText(props["Título inicio"]) || title,
    home_excerpt: richText(props["Resumen inicio"]) || excerpt,
    categories: multiNames(props["Categorías"]),
    tags: multiNames(props["Etiquetas"]),
    featured,
    card: richText(props["Imagen tarjeta"]) || featured,
    status,
  };
}

function notionToSiteMarkdown(markdown) {
  return String(markdown || "")
    .split(SITE_ORIGIN + "/").join("")
    .replace(/<\/?b>/g, "**")
    .replace(/<\/?strong>/g, "**")
    .replace(/<\/?i>/g, "*")
    .replace(/<\/?em>/g, "*")
    .replace(/<br\s*\/?>/g, "\n")
    .trim() + "\n";
}

function siteToNotionMarkdown(markdown) {
  const abs = (url) => (String(url || "").trim().indexOf("assets/") === 0 ? SITE_ORIGIN + "/" + url.trim() : String(url || "").trim());
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  lines.forEach((line) => {
    const stripped = line.trim();
    if (stripped.startsWith("|")) {
      out.push(line.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => "[" + (alt.trim() || "imagen") + "](" + abs(url) + ")"));
      return;
    }
    const image = stripped.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (image) {
      if (out.length && out[out.length - 1] !== "") out.push("");
      out.push("![" + image[1] + "](" + abs(image[2]) + ")");
      out.push("");
      return;
    }
    out.push(line);
  });
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

function textProp(value) {
  const text = value == null ? "" : String(value);
  return text ? { rich_text: [{ type: "text", text: { content: text.slice(0, 1900) } }] } : { rich_text: [] };
}

function notionProperties(meta) {
  const status = meta.status === "Borrador" ? "Borrador" : "Publicado";
  const props = {
    "Título": { title: [{ type: "text", text: { content: String(meta.title || "").slice(0, 1900) } }] },
    Slug: textProp(meta.slug),
    "Imagen destacada": textProp(meta.featured),
    "Imagen tarjeta": textProp(meta.card || meta.featured),
    "Resumen ES": textProp(meta.excerpt),
    "Resumen EN": textProp(meta.excerpt_en),
    "Descripción": textProp(meta.description || meta.excerpt),
    "Título inicio": textProp(meta.home_title || meta.title),
    "Resumen inicio": textProp(meta.home_excerpt || meta.excerpt),
    "Categorías": { multi_select: (meta.categories || []).filter(Boolean).map((name) => ({ name })) },
    Etiquetas: { multi_select: (meta.tags || []).filter(Boolean).map((name) => ({ name })) },
    Estado: { select: { name: status } },
  };
  if (meta.date) props.Fecha = { date: { start: meta.date } };
  return props;
}

function staticPostHtml(slug) {
  const file = path.join(process.cwd(), "blog", slug, "index.html");
  if (!fs.existsSync(file)) return "";
  return fs.readFileSync(file, "utf8");
}

function bodyLosesInlineIcons(slug, markdown) {
  const html = staticPostHtml(slug);
  if (!html || html.indexOf("document_") === -1) return false;
  return String(markdown || "").indexOf("document_") === -1;
}

function extractBodyHtml(slug) {
  const html = staticPostHtml(slug);
  const match = html.match(/<div class="post-body">([\s\S]*?)<\/div>\s*<\/article>/);
  return match ? match[1].trim() : "";
}

async function queryPages() {
  if (!ready()) throw new Error("Falta NOTION_TOKEN en el servidor.");
  const pages = [];
  let cursor;
  do {
    const payload = { page_size: 100 };
    if (cursor) payload.start_cursor = cursor;
    const apiPath = DATA_SOURCE_ID
      ? "/data_sources/" + DATA_SOURCE_ID + "/query"
      : "/databases/" + DATABASE_ID + "/query";
    const data = await notion("POST", apiPath, payload);
    pages.push.apply(pages, data.results || []);
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
  return pages;
}

async function findPage(slug) {
  const pages = await queryPages();
  for (const page of pages) {
    const meta = pageMeta(page);
    if (meta.slug === slug) return { page, meta };
  }
  return { page: null, meta: null };
}

async function readMarkdown(pageId) {
  const data = await notion("GET", "/pages/" + pageId + "/markdown", null, { markdown_version: "v2" });
  return notionToSiteMarkdown(data.markdown || "");
}

async function listPosts(includeDrafts) {
  const posts = [];
  const pages = await queryPages();
  for (const page of pages) {
    const meta = pageMeta(page);
    if (!meta.slug) continue;
    if (!includeDrafts && meta.status !== "Publicado") continue;
    posts.push({ meta });
  }
  posts.sort((a, b) => {
    if (a.meta.date === b.meta.date) return String(a.meta.title).localeCompare(String(b.meta.title));
    return a.meta.date < b.meta.date ? 1 : -1;
  });
  return posts;
}

async function getPost(slug, includeDrafts) {
  const found = await findPage(slug);
  if (!found.page) return null;
  if (!includeDrafts && found.meta.status !== "Publicado") return null;
  const body = await readMarkdown(found.page.id);
  const keepHtml = bodyLosesInlineIcons(slug, body);
  const post = { meta: found.meta, body, keepHtml };
  if (keepHtml) post.bodyHtml = extractBodyHtml(slug);
  return post;
}

async function savePost(meta, body, previousSlug) {
  const slug = String(meta.slug || "").trim();
  const title = String(meta.title || "").trim();
  if (!slug || !title) throw new Error("El artículo necesita título y slug.");
  const found = await findPage(previousSlug || slug);
  if (previousSlug && previousSlug !== slug) {
    const clash = await findPage(slug);
    if (clash.page) throw new Error("Ya existe un artículo con el slug " + slug + ".");
  }
  const markdown = siteToNotionMarkdown(body);
  const props = notionProperties(meta);
  if (found.page) {
    await notion("PATCH", "/pages/" + found.page.id, { properties: props });
    await notion("PATCH", "/pages/" + found.page.id + "/markdown", {
      type: "replace_content",
      replace_content: { new_str: markdown },
      markdown_version: "v2",
    });
  } else {
    await notion("POST", "/pages", {
      parent: DATA_SOURCE_ID ? { data_source_id: DATA_SOURCE_ID } : { database_id: DATABASE_ID },
      properties: props,
      markdown,
      markdown_version: "v2",
    });
  }
  return getPost(slug, true);
}

module.exports = { ready, listPosts, getPost, savePost };
