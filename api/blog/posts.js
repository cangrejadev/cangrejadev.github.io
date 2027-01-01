const store = require("../../lib/notion-blog");

function localWrite(req) {
  const host = String(req.headers.host || "");
  return host.startsWith("localhost") || host.startsWith("127.0.0.1");
}

function allowedWrite(req) {
  if (localWrite(req)) return true;
  const secret = process.env.BLOG_ADMIN_SECRET || "";
  const given = String(req.headers["x-blog-admin"] || "");
  return Boolean(secret && given && given === secret);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      const includeDrafts = localWrite(req) && String(req.url || "").indexOf("drafts=1") !== -1;
      const posts = await store.listPosts(includeDrafts);
      res.status(200).json({ posts });
      return;
    }
    if (req.method === "PUT" || req.method === "POST") {
      if (!allowedWrite(req)) {
        res.status(403).json({ error: "Guardar desde el sitio publicado pide BLOG_ADMIN_SECRET. También puedes editar el artículo en Notion." });
        return;
      }
      const payload = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
      const saved = await store.savePost(payload.meta || {}, payload.body || "", payload.previousSlug);
      res.status(200).json(saved);
      return;
    }
    res.status(405).json({ error: "Método no permitido." });
  } catch (err) {
    res.status(store.ready() ? 502 : 503).json({ error: err.message || String(err) });
  }
};
