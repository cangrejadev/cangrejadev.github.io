const store = require("../../lib/notion-blog");

function localRead(req) {
  const host = String(req.headers.host || "");
  return host.startsWith("localhost") || host.startsWith("127.0.0.1");
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.status(405).json({ error: "Método no permitido." });
    return;
  }
  try {
    const slug = String((req.query && req.query.slug) || "").trim();
    if (!/^[a-z0-9-]+$/.test(slug)) {
      res.status(400).json({ error: "Slug no válido." });
      return;
    }
    const post = await store.getPost(slug, localRead(req));
    if (!post) {
      res.status(404).json({ error: "No está ese artículo." });
      return;
    }
    res.status(200).json(post);
  } catch (err) {
    res.status(store.ready() ? 502 : 503).json({ error: err.message || String(err) });
  }
};
