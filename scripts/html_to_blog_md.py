#!/usr/bin/env python3
"""Convert published blog HTML bodies into Markdown sources with YAML front matter."""

from __future__ import annotations

import html
import json
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BLOG = ROOT / "blog"
CONTENT = BLOG / "content"

VOID = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}
SKIP = {"script", "style", "svg", "noscript"}
BLOCK = {
    "p", "div", "section", "article", "header", "footer", "main",
    "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote",
    "pre", "table", "thead", "tbody", "tr", "figure", "figcaption",
    "hr", "dl", "dt", "dd", "iframe",
}


class Node:
    def __init__(self, tag, attrs=None, data=""):
        self.tag = tag
        self.attrs = dict(attrs or [])
        self.data = data
        self.children = []


class TreeBuilder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("root")
        self.stack = [self.root]
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if self._skip:
            if tag in SKIP:
                self._skip += 1
            return
        if tag in SKIP:
            self._skip = 1
            return
        node = Node(tag, attrs)
        self.stack[-1].children.append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if self._skip:
            if tag in SKIP:
                self._skip -= 1
            return
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                break

    def handle_data(self, data):
        if self._skip:
            return
        self.stack[-1].children.append(Node("#text", data=data))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag.lower() not in VOID:
            self.handle_endtag(tag)


def parse_html(fragment: str) -> Node:
    builder = TreeBuilder()
    builder.feed(fragment)
    builder.close()
    return builder.root


def attr(node: Node, name: str) -> str:
    return (node.attrs.get(name) or "").strip()


def normalize_src(src: str) -> str:
    src = html.unescape(src or "").strip()
    src = src.split("?")[0]
    src = re.sub(r"^(\.\./)+", "", src)
    src = re.sub(r"^/+", "", src)
    return src


def collapse_ws(text: str) -> str:
    text = text.replace("\xa0", " ").replace("\u200b", "")
    return re.sub(r"[ \t]+", " ", text)


def text_content(node: Node) -> str:
    if node.tag == "#text":
        return node.data
    if node.tag in SKIP:
        return ""
    if node.tag == "br":
        return "\n"
    return "".join(text_content(c) for c in node.children)


def escape_md_text(text: str) -> str:
    return text.replace("\\", "\\\\")


def inline_md(node: Node, in_pre=False) -> str:
    if node.tag == "#text":
        raw = node.data if in_pre else collapse_ws(node.data)
        return raw if in_pre else escape_md_text(raw)
    if node.tag in SKIP:
        return ""
    if node.tag == "br":
        return "  \n" if not in_pre else "\n"
    if node.tag in ("strong", "b"):
        inner = "".join(inline_md(c, in_pre) for c in node.children).strip()
        return f"**{inner}**" if inner else ""
    if node.tag in ("em", "i"):
        inner = "".join(inline_md(c, in_pre) for c in node.children).strip()
        return f"*{inner}*" if inner else ""
    if node.tag == "code" and not in_pre:
        inner = text_content(node).replace("`", "\\`")
        return f"`{inner}`" if inner else ""
    if node.tag == "img":
        src = normalize_src(attr(node, "src"))
        alt = collapse_ws(attr(node, "alt") or "").strip()
        return f"![{alt}]({src}) " if src else ""
    if node.tag == "a":
        href = html.unescape(attr(node, "href")).strip()
        imgs = [c for c in node.children if c.tag == "img"]
        if imgs and not collapse_ws(text_content(node)).strip():
            img = imgs[0]
            src = normalize_src(attr(img, "src"))
            alt = collapse_ws(attr(img, "alt") or "").strip()
            target = normalize_src(href) if href and not re.match(r"^[a-z]+:", href, re.I) else href
            if target and target != src:
                return f"[![{alt}]({src})]({target})"
            return f"![{alt}]({src})"
        inner = "".join(inline_md(c, in_pre) for c in node.children).strip() or href
        if href:
            return f"[{inner}]({href})"
        return inner
    if node.tag == "iframe":
        src = html.unescape(attr(node, "src")).strip()
        title = collapse_ws(attr(node, "title") or "Contenido incrustado").strip()
        return f"[{title}]({src})" if src else ""
    parts = []
    for child in node.children:
        bit = inline_md(child, in_pre)
        if parts and bit and not parts[-1].endswith((" ", "\n", "(", "[")) and not bit.startswith((" ", "\n", ".", ",", ";", ":", ")", "]", "!", "?")):
            # Adjacent inline nodes (for example Notion tag chips) need a separator.
            if child.tag not in ("#text",) and parts[-1][-1:].isalnum() and bit[:1].isalnum():
                parts.append(" ")
            elif child.tag in ("span", "a", "img", "strong", "em", "code") and parts[-1][-1:].isalnum() and bit[:1] in "![" :
                parts.append(" ")
        parts.append(bit)
    return "".join(parts)


def is_empty_text(text: str) -> bool:
    return not collapse_ws(text).strip()


def heading_md(node: Node) -> str:
    level = int(node.tag[1])
    inner = "".join(inline_md(c) for c in node.children).strip()
    inner = re.sub(r"\s+", " ", inner)
    return f"{'#' * level} {inner}" if inner else ""


def list_md(node: Node, ordered: bool, indent: int = 0) -> str:
    lines = []
    index = 1
    pad = "  " * indent
    for child in node.children:
        if child.tag != "li":
            continue
        item_lines, nested = li_parts(child, indent)
        first = item_lines[0] if item_lines else ""
        extras_empty = not first.strip() and not any(line.strip() for line in item_lines[1:])
        if extras_empty and not nested:
            continue
        if extras_empty and nested:
            lines.extend(nested)
            continue
        marker = f"{index}. " if ordered else "- "
        index += 1
        lines.append(pad + marker + first)
        for extra in item_lines[1:]:
            lines.append(pad + "  " + extra)
        for block in nested:
            lines.append(block)
    return "\n".join(lines)


def li_parts(node: Node, indent: int):
    inline_bits = []
    nested = []
    extras = []

    def flush_inline():
        text = "".join(inline_bits).strip()
        inline_bits.clear()
        return text

    pending = []
    for child in node.children:
        if child.tag in ("ul", "ol"):
            text = flush_inline()
            if text:
                pending.append(text)
            nested.append(list_md(child, child.tag == "ol", indent + 1))
        elif child.tag == "pre":
            text = flush_inline()
            if text:
                pending.append(text)
            extras.append(pre_md(child))
        elif child.tag in BLOCK and child.tag not in ("br",):
            text = flush_inline()
            if text:
                pending.append(text)
            block = block_md(child)
            if block:
                extras.append(block)
        else:
            inline_bits.append(inline_md(child))
    text = flush_inline()
    if text:
        pending.append(text)
    item_lines = []
    if pending:
        item_lines.append(pending[0])
        for extra in pending[1:]:
            item_lines.extend(extra.splitlines() or [""])
    for extra in extras:
        item_lines.extend(extra.splitlines())
    if not item_lines:
        item_lines = [""]
    return item_lines, nested


def pre_md(node: Node) -> str:
    code = text_content(node)
    code = code.replace("\r\n", "\n").replace("\r", "\n")
    code = html.unescape(code)
    code = code.strip("\n")
    return f"```\n{code}\n```"


def cell_md(node: Node) -> str:
    bits = []
    for child in node.children:
        bit = inline_md(child).strip()
        if bit:
            bits.append(bit)
    text = collapse_ws(" ".join(bits)).replace("\n", " ").strip()
    text = text.replace("|", "\\|")
    return text


def table_md(node: Node) -> str:
    rows = []

    def walk(n):
        if n.tag == "tr":
            cells = [c for c in n.children if c.tag in ("td", "th")]
            rows.append([cell_md(c) for c in cells])
            return
        for c in n.children:
            walk(c)

    walk(node)
    rows = [r for r in rows if any(c.strip() for c in r)]
    if not rows:
        return ""
    width = max(len(r) for r in rows)
    rows = [r + [""] * (width - len(r)) for r in rows]
    header = rows[0]
    body = rows[1:]
    lines = [
        "| " + " | ".join(header) + " |",
        "| " + " | ".join("---" for _ in header) + " |",
    ]
    for row in body:
        lines.append("| " + " | ".join(row) + " |")
    return "\n".join(lines)


def blockquote_md(node: Node) -> str:
    inner_blocks = blocks_from(node)
    text = "\n\n".join(inner_blocks).strip() or "".join(inline_md(c) for c in node.children).strip()
    if not text:
        return ""
    return "\n".join(("> " + line if line else ">") for line in text.splitlines())


def figure_md(node: Node) -> str:
    parts = []
    caption = ""
    for child in node.children:
        if child.tag == "figcaption":
            caption = "".join(inline_md(c) for c in child.children).strip()
        elif child.tag == "table" or any(d.tag == "table" for d in descendants(child)):
            table = child if child.tag == "table" else next(d for d in descendants(child) if d.tag == "table")
            parts.append(table_md(table))
        else:
            rendered = block_md(child) if child.tag in BLOCK else inline_md(child).strip()
            if rendered:
                parts.append(rendered)
    if caption:
        parts.append(f"*{caption}*")
    return "\n\n".join(p for p in parts if p)


def descendants(node: Node):
    for child in node.children:
        yield child
        yield from descendants(child)


def block_md(node: Node) -> str:
    if node.tag in SKIP:
        return ""
    if node.tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
        return heading_md(node)
    if node.tag == "p":
        inner = "".join(inline_md(c) for c in node.children).strip()
        return inner
    if node.tag in ("ul", "ol"):
        return list_md(node, node.tag == "ol")
    if node.tag == "blockquote":
        return blockquote_md(node)
    if node.tag == "pre":
        return pre_md(node)
    if node.tag == "table":
        return table_md(node)
    if node.tag == "figure":
        return figure_md(node)
    if node.tag == "hr":
        return "---"
    if node.tag == "iframe":
        return inline_md(node)
    if node.tag == "img":
        return inline_md(node)
    if node.tag in ("dl",):
        parts = []
        for child in node.children:
            rendered = block_md(child) if child.tag in BLOCK else inline_md(child).strip()
            if rendered:
                parts.append(rendered)
        return "\n\n".join(parts)
    if node.tag in ("dt", "dd"):
        return "".join(inline_md(c) for c in node.children).strip()
    if node.tag in BLOCK or node.tag == "root":
        return "\n\n".join(blocks_from(node))
    return inline_md(node).strip()


def blocks_from(node: Node) -> list[str]:
    blocks = []
    inline_bits = []

    def flush_inline():
        text = "".join(inline_bits).strip()
        inline_bits.clear()
        if text:
            blocks.append(text)

    for child in node.children:
        if child.tag == "#text":
            if not is_empty_text(child.data):
                inline_bits.append(inline_md(child))
            continue
        if child.tag in SKIP:
            continue
        if child.tag in BLOCK or child.tag in ("ul", "ol", "table", "figure", "pre", "blockquote", "hr", "iframe"):
            flush_inline()
            rendered = block_md(child)
            if rendered:
                blocks.append(rendered)
        elif child.tag == "img":
            flush_inline()
            rendered = inline_md(child)
            if rendered:
                blocks.append(rendered)
        else:
            inline_bits.append(inline_md(child))
    flush_inline()
    return blocks


def extract_body(html_text: str) -> str:
    start = html_text.find('<div class="post-body">')
    end = html_text.find("</article>")
    if start < 0 or end < 0:
        raise ValueError("post-body not found")
    inner = html_text[start + len('<div class="post-body">') : end]
    inner = re.sub(r"</div>\s*$", "", inner.strip())
    return inner


def yaml_quote(value: str) -> str:
    if value is None:
        return '""'
    value = str(value)
    if value == "":
        return '""'
    if re.search(r'[:#\[\]\{\}&*!|>\'"%@`,]|^\s|\s$|^[-?]|^(true|false|null|yes|no)$', value, re.I) or "\n" in value:
        return json.dumps(value, ensure_ascii=False)
    return value


def yaml_list(values) -> str:
    if not values:
        return " []"
    lines = [""]
    for item in values:
        lines.append(f"  - {yaml_quote(item)}")
    return "\n".join(lines)


def first_sentence(text: str, limit: int = 92) -> str:
    text = re.sub(r"!\[[^\]]*\]\([^)]+\)", " ", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    text = re.sub(r"[*_`>#-]+", " ", text)
    text = collapse_ws(re.sub(r"<[^>]+>", "", text)).replace("\n", " ")
    text = collapse_ws(text).strip()
    if not text:
        return ""
    m = re.match(r"(.+?[.!?…])(\s|$)", text)
    sentence = m.group(1) if m else text
    if len(sentence) > limit:
        cut = sentence[: limit - 1].rsplit(" ", 1)[0]
        sentence = (cut or sentence[: limit - 1]) + "…"
    elif not sentence.endswith("…") and len(text) > len(sentence):
        sentence = sentence.rstrip(".") + "…"
    return sentence


def listing_meta():
    html_text = (BLOG / "index.html").read_text(encoding="utf-8")
    cards = re.findall(r'<article class="wd-card">(.*?)</article>', html_text, re.S)
    out = {}
    for card in cards:
        href = re.search(r'href="/blog/([^"]+)/"', card).group(1)
        img = re.search(r'<img src="\.\./([^"]+)"', card)
        summaries = re.search(
            r'<span class="wd-summary"><span data-lang="en">(.*?)</span><span data-lang="es">(.*?)</span>',
            card,
        )
        out[href] = {
            "card": img.group(1) if img else "",
            "excerpt_en": html.unescape(summaries.group(1)) if summaries else "",
            "excerpt": html.unescape(summaries.group(2)) if summaries else "",
        }
    return out


def home_meta():
    html_text = (ROOT / "index.html").read_text(encoding="utf-8")
    items = re.findall(r'<a class="blog-item".*?</a>', html_text)
    out = {}
    for item in items:
        href = re.search(r'href="/blog/([^"]+)/"', item).group(1)
        title = re.search(r'<span class="b-title">(.*?)</span>', item).group(1)
        excerpt = re.search(r'<span class="b-excerpt">(.*?)</span>', item).group(1)
        out[href] = {
            "home_title": html.unescape(title),
            "home_excerpt": html.unescape(excerpt),
        }
    return out


def post_featured(html_text: str) -> str:
    m = re.search(r'<figure class="post-featured"><img src="([^"]+)"', html_text)
    return normalize_src(m.group(1)) if m else ""


def post_description(html_text: str) -> str:
    m = re.search(r'<meta name="description" content="([^"]*)"', html_text)
    return html.unescape(m.group(1)) if m else ""


def convert_post(post, listing, home) -> str:
    slug = post["slug"]
    page = (BLOG / slug / "index.html").read_text(encoding="utf-8")
    body_html = extract_body(page)
    tree = parse_html(body_html)
    blocks = blocks_from(tree)
    body = "\n\n".join(blocks).strip() + "\n"
    info = listing.get(slug, {})
    home_info = home.get(slug, {})
    featured = post.get("featured") or post_featured(page) or ""
    if featured:
        featured = normalize_src(featured)
    card = info.get("card") or featured
    excerpt = post.get("excerpt") or info.get("excerpt") or ""
    excerpt_en = info.get("excerpt_en") or ""
    home_title = home_info.get("home_title") or post["title"]
    home_excerpt = home_info.get("home_excerpt") or first_sentence(body)
    description = post_description(page)
    lines = [
        "---",
        f"title: {yaml_quote(post['title'])}",
        f"slug: {yaml_quote(slug)}",
        f"date: {yaml_quote(post['date'])}",
        f"excerpt: {yaml_quote(excerpt)}",
        f"excerpt_en: {yaml_quote(excerpt_en)}",
        f"description: {yaml_quote(description)}",
        f"home_title: {yaml_quote(home_title)}",
        f"home_excerpt: {yaml_quote(home_excerpt)}",
        f"categories:{yaml_list(post.get('categories') or [])}",
        f"tags:{yaml_list(post.get('tags') or [])}",
        f"featured: {yaml_quote(featured)}",
        f"card: {yaml_quote(card)}",
        "---",
        "",
        body,
    ]
    return "\n".join(lines)


def main():
    CONTENT.mkdir(parents=True, exist_ok=True)
    posts = json.loads((BLOG / "posts.json").read_text(encoding="utf-8"))
    listing = listing_meta()
    home = home_meta()
    updated = []
    for post in posts:
        md = convert_post(post, listing, home)
        path = CONTENT / f"{post['slug']}.md"
        path.write_text(md, encoding="utf-8")
        info = listing.get(post["slug"], {})
        post = dict(post)
        post["excerpt_en"] = info.get("excerpt_en") or post.get("excerpt_en") or ""
        post["card"] = info.get("card") or post.get("featured") or None
        if not post.get("featured"):
            post["featured"] = None
        updated.append(post)
        print(f"wrote {path.relative_to(ROOT)} ({len(md)} chars)")
    (BLOG / "posts.json").write_text(
        json.dumps(updated, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print("updated blog/posts.json")


if __name__ == "__main__":
    main()
