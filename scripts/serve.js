#!/usr/bin/env node
/* Static file server for local development. No npm install required. */
"use strict";

var http = require("http");
var fs = require("fs");
var path = require("path");

var root = path.resolve(__dirname, "..");
var port = Number(process.env.PORT) || 8000;

var types = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".htm": "text/html; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function send(res, status, body, type) {
  res.writeHead(status, { "Content-Type": type || "text/plain; charset=utf-8" });
  res.end(body);
}

var server = http.createServer(function (req, res) {
  var urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  if (urlPath.indexOf("\0") !== -1) {
    send(res, 400, "Bad request");
    return;
  }
  var filePath = path.normalize(path.join(root, urlPath));
  if (filePath !== root && filePath.indexOf(root + path.sep) !== 0) {
    send(res, 403, "Forbidden");
    return;
  }
  fs.stat(filePath, function (err, stat) {
    if (!err && stat.isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }
    fs.readFile(filePath, function (readErr, data) {
      if (readErr) {
        var notFound = path.join(root, "404.html");
        fs.readFile(notFound, function (missingErr, missing) {
          if (missingErr) send(res, 404, "Not found");
          else send(res, 404, missing, "text/html; charset=utf-8");
        });
        return;
      }
      send(res, 200, data, types[path.extname(filePath).toLowerCase()] || "application/octet-stream");
    });
  });
});

server.listen(port, function () {
  console.log("Serving " + root + " at http://localhost:" + port);
});
