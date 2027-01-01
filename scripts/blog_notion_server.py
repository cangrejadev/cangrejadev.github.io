#!/usr/bin/env python3
"""Servidor local del blog: archivos estáticos + API de Notion.

El token de Notion se lee de .env y nunca se envía al navegador.
Las escrituras solo se aceptan desde localhost.
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NOTION_VERSION = "2026-03-11"
SITE_ORIGIN = "https://www.cangreja.dev"


def load_env():
    values = {}
    path = ROOT / ".env"
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            match = re.match(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$", line)
            if not match:
                continue
            raw = match.group(2)
            quoted = re.match(r"""^(["'])(.*?)\1""", raw)
            values[match.group(1)] = quoted.group(2) if quoted else re.sub(r"\s+#.*$", "", raw)
    for key in ("NOTION_TOKEN", "NOTION_API_KEY", "NOTION_DATABASE_ID", "NOTION_DATA_SOURCE_ID"):
        if os.environ.get(key):
            values[key] = os.environ[key]
    config = {}
    config_path = ROOT / "blog" / "notion-config.json"
    if config_path.exists():
        config = json.loads(config_path.read_text(encoding="utf-8"))
    token = values.get("NOTION_TOKEN") or values.get("NOTION_API_KEY") or ""
    database_id = values.get("NOTION_DATABASE_ID") or config.get("databaseId") or ""
    data_source_id = values.get("NOTION_DATA_SOURCE_ID") or config.get("dataSourceId") or ""
    return token, database_id, data_source_id


def notion_request(method, path, token, payload=None, query=None):
    url = "https://api.notion.com/v1" + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": "Bearer " + token,
            "Notion-Version": NOTION_VERSION,
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as res:
            body = res.read().decode("utf-8")
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", "replace")
        try:
            message = json.loads(detail).get("message") or detail
        except Exception:
            message = detail
        raise RuntimeError("Notion %s: %s" % (err.code, message)) from err


def rich_text(prop):
    items = (prop or {}).get("rich_text") or (prop or {}).get("title") or []
    return "".join(item.get("plain_text") or "" for item in items)


def multi_names(prop):
    return [item.get("name") for item in (prop or {}).get("multi_select") or [] if item.get("name")]


def page_meta(page):
    props = page.get("properties") or {}
    date = ((props.get("Fecha") or {}).get("date") or {}).get("start") or ""
    status = ((props.get("Estado") or {}).get("select") or {}).get("name") or "Publicado"
    featured = rich_text(props.get("Imagen destacada"))
    card = rich_text(props.get("Imagen tarjeta")) or featured
    excerpt = rich_text(props.get("Resumen ES"))
    title = rich_text(props.get("Título"))
    return {
        "id": page.get("id"),
        "title": title,
        "slug": rich_text(props.get("Slug")),
        "date": date[:10],
        "excerpt": excerpt,
        "excerpt_en": rich_text(props.get("Resumen EN")),
        "description": rich_text(props.get("Descripción")) or excerpt,
        "home_title": rich_text(props.get("Título inicio")) or title,
        "home_excerpt": rich_text(props.get("Resumen inicio")) or excerpt,
        "categories": multi_names(props.get("Categorías")),
        "tags": multi_names(props.get("Etiquetas")),
        "featured": featured,
        "card": card,
        "status": status,
    }


def notion_to_site_markdown(markdown):
    text = markdown or ""
    text = text.replace(SITE_ORIGIN + "/", "")
    text = re.sub(r"</?b>", "**", text)
    text = re.sub(r"</?strong>", "**", text)
    text = re.sub(r"</?i>", "*", text)
    text = re.sub(r"</?em>", "*", text)
    text = re.sub(r"<br\s*/?>", "\n", text)
    return text.strip() + "\n"


def site_to_notion_markdown(markdown):
    lines = (markdown or "").replace("\r\n", "\n").split("\n")
    out = []

    def abs_url(url):
        url = url.strip()
        if url.startswith("assets/"):
            return SITE_ORIGIN + "/" + url
        return url

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("|"):
            line = re.sub(
                r"!\[([^\]]*)\]\(([^)]+)\)",
                lambda m: "[%s](%s)" % ((m.group(1).strip() or "imagen"), abs_url(m.group(2))),
                line,
            )
            out.append(line)
            continue
        linked = re.fullmatch(r"\[!\[([^\]]*)\]\(([^)]+)\)\]\(([^)]+)\)", stripped)
        if linked:
            if out and out[-1] != "":
                out.append("")
            out.append("![%s](%s)" % (linked.group(1), abs_url(linked.group(2))))
            out.append("")
            out.append("[%s](%s)" % (linked.group(1) or "Ver imagen", linked.group(3)))
            out.append("")
            continue
        if "![" in line and not re.fullmatch(r"\s*!\[[^\]]*\]\([^)]+\)\s*", line):
            parts = re.split(r"(!\[[^\]]*\]\([^)]+\))", line)
            buf = []
            for part in parts:
                image = re.fullmatch(r"!\[([^\]]*)\]\(([^)]+)\)", part or "")
                if image:
                    text = "".join(buf).strip()
                    if text:
                        if out and out[-1] != "":
                            out.append("")
                        out.append(text)
                        out.append("")
                    elif out and out[-1] != "":
                        out.append("")
                    out.append("![%s](%s)" % (image.group(1), abs_url(image.group(2))))
                    out.append("")
                    buf = []
                else:
                    buf.append(part)
            text = "".join(buf).strip()
            if text:
                out.append(text)
            continue
        image = re.fullmatch(r"\s*!\[([^\]]*)\]\(([^)]+)\)\s*", line)
        if image:
            if out and out[-1] != "":
                out.append("")
            out.append("![%s](%s)" % (image.group(1), abs_url(image.group(2))))
            out.append("")
            continue
        out.append(line)
    text = "\n".join(out)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text + "\n" if text else ""


def text_prop(value):
    value = "" if value is None else str(value)
    return {"rich_text": [{"type": "text", "text": {"content": value[:1900]}}]} if value else {"rich_text": []}


def notion_properties(meta):
    status = meta.get("status") if meta.get("status") in ("Publicado", "Borrador") else "Publicado"
    props = {
        "Título": {"title": [{"type": "text", "text": {"content": (meta.get("title") or "")[:1900]}}]},
        "Slug": text_prop(meta.get("slug")),
        "Imagen destacada": text_prop(meta.get("featured")),
        "Imagen tarjeta": text_prop(meta.get("card") or meta.get("featured")),
        "Resumen ES": text_prop(meta.get("excerpt")),
        "Resumen EN": text_prop(meta.get("excerpt_en")),
        "Descripción": text_prop(meta.get("description") or meta.get("excerpt")),
        "Título inicio": text_prop(meta.get("home_title") or meta.get("title")),
        "Resumen inicio": text_prop(meta.get("home_excerpt") or meta.get("excerpt")),
        "Categorías": {"multi_select": [{"name": name} for name in meta.get("categories") or [] if name]},
        "Etiquetas": {"multi_select": [{"name": name} for name in meta.get("tags") or [] if name]},
        "Estado": {"select": {"name": status}},
    }
    if meta.get("date"):
        props["Fecha"] = {"date": {"start": meta.get("date")}}
    return props


class BlogStore:
    def __init__(self):
        self.token, self.database_id, self.data_source_id = load_env()

    def ready(self):
        return bool(self.token and (self.database_id or self.data_source_id))

    def query_pages(self):
        if not self.ready():
            raise RuntimeError("Falta NOTION_TOKEN en .env, o el identificador de la base.")
        pages = []
        cursor = None
        while True:
            payload = {"page_size": 100}
            if cursor:
                payload["start_cursor"] = cursor
            if self.data_source_id:
                path = "/data_sources/%s/query" % self.data_source_id
            else:
                path = "/databases/%s/query" % self.database_id
            data = notion_request("POST", path, self.token, payload)
            pages.extend(data.get("results") or [])
            if not data.get("has_more"):
                break
            cursor = data.get("next_cursor")
        return pages

    def find(self, slug):
        for page in self.query_pages():
            meta = page_meta(page)
            if meta.get("slug") == slug:
                return page, meta
        return None, None

    def markdown(self, page_id):
        data = notion_request(
            "GET",
            "/pages/%s/markdown" % page_id,
            self.token,
            query={"markdown_version": "v2"},
        )
        return notion_to_site_markdown(data.get("markdown") or "")

    def list_posts(self, include_drafts=False, with_body=False):
        posts = []
        for page in self.query_pages():
            meta = page_meta(page)
            if not meta.get("slug"):
                continue
            if not include_drafts and meta.get("status") != "Publicado":
                continue
            entry = {"meta": meta}
            if with_body:
                entry["body"] = self.markdown(page["id"])
            posts.append(entry)
        posts.sort(key=lambda item: (item["meta"].get("date") or "", item["meta"].get("title") or ""), reverse=True)
        return posts

    def get_post(self, slug, include_drafts=False):
        page, meta = self.find(slug)
        if not page:
            return None
        if not include_drafts and meta.get("status") != "Publicado":
            return None
        body = self.markdown(page["id"])
        post = {"meta": meta, "body": body, "keepHtml": False}
        static = ROOT / "blog" / slug / "index.html"
        if static.exists():
            html = static.read_text(encoding="utf-8")
            if "document_" in html and "document_" not in body:
                post["keepHtml"] = True
                match = re.search(r'<div class="post-body">([\s\S]*?)</div>\s*</article>', html)
                if match:
                    post["bodyHtml"] = match.group(1).strip()
        return post

    def save_post(self, meta, body, previous_slug=None):
        slug = (meta.get("slug") or "").strip()
        title = (meta.get("title") or "").strip()
        if not slug or not title:
            raise RuntimeError("El artículo necesita título y slug.")
        existing_page, _ = self.find(previous_slug or slug)
        if previous_slug and previous_slug != slug:
            clash, _ = self.find(slug)
            if clash:
                raise RuntimeError("Ya existe un artículo con el slug " + slug + ".")
        markdown = site_to_notion_markdown(body)
        props = notion_properties(meta)
        if existing_page:
            notion_request("PATCH", "/pages/%s" % existing_page["id"], self.token, {"properties": props})
            notion_request(
                "PATCH",
                "/pages/%s/markdown" % existing_page["id"],
                self.token,
                {
                    "type": "replace_content",
                    "replace_content": {"new_str": markdown},
                    "markdown_version": "v2",
                },
            )
            page_id = existing_page["id"]
        else:
            parent = (
                {"data_source_id": self.data_source_id}
                if self.data_source_id
                else {"database_id": self.database_id}
            )
            created = notion_request(
                "POST",
                "/pages",
                self.token,
                {
                    "parent": parent,
                    "properties": props,
                    "markdown": markdown,
                    "markdown_version": "v2",
                },
            )
            page_id = created.get("id")
        return self.get_post(slug, include_drafts=True) or {"meta": meta, "body": body, "id": page_id}


STORE = BlogStore()


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, status, payload):
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        return json.loads(raw.decode("utf-8") or "{}")

    def _local(self):
        host = self.client_address[0]
        return host in ("127.0.0.1", "::1")

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path in ("/.env", "/.env.example") or parsed.path.endswith("/.env"):
            self.send_error(404, "No encontrado")
            return
        if parsed.path == "/api/blog/health":
            STORE.token, STORE.database_id, STORE.data_source_id = load_env()
            return self._json(200, {"ok": STORE.ready(), "store": "notion"})
        if parsed.path == "/api/blog/posts":
            try:
                include = self._local() and "drafts=1" in (parsed.query or "")
                posts = STORE.list_posts(include_drafts=include, with_body=False)
                return self._json(200, {"posts": posts})
            except Exception as err:
                return self._json(502, {"error": str(err)})
        match = re.fullmatch(r"/api/blog/posts/([a-z0-9-]+)", parsed.path)
        if match:
            try:
                post = STORE.get_post(match.group(1), include_drafts=self._local())
                if not post:
                    return self._json(404, {"error": "No está ese artículo."})
                return self._json(200, post)
            except Exception as err:
                return self._json(502, {"error": str(err)})
        return super().do_GET()

    def do_PUT(self):
        self._write()

    def do_POST(self):
        self._write()

    def _write(self):
        parsed = urllib.parse.urlparse(self.path)
        if not parsed.path.startswith("/api/blog/"):
            return self._json(404, {"error": "Ruta no encontrada."})
        if not self._local():
            return self._json(403, {"error": "Guardar solo está permitido desde localhost."})
        try:
            payload = self._read_json()
            meta = payload.get("meta") or {}
            body = payload.get("body") or ""
            previous = payload.get("previousSlug") or meta.get("slug")
            saved = STORE.save_post(meta, body, previous_slug=previous)
            return self._json(200, saved)
        except Exception as err:
            return self._json(400, {"error": str(err)})

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


def main():
    port = int(os.environ.get("PORT") or 8000)
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print("Blog en http://127.0.0.1:%s/blog/" % port)
    print("Panel en http://127.0.0.1:%s/blog-admin.html" % port)
    if not STORE.ready():
        print("Aviso: falta NOTION_TOKEN en .env. El sitio estático sigue sirviéndose.")
    server.serve_forever()


if __name__ == "__main__":
    main()
