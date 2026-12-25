interface Env {
  EVAL_TRACES: R2Bucket;
}

const ALLOWED_KEY_RE =
  /^(index\.json|runs\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.(?:json|jsonl))$/;

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const params = context.params.path;
  const key = Array.isArray(params) ? params.join("/") : String(params || "");

  if (!key || key.includes("..") || !ALLOWED_KEY_RE.test(key)) {
    return new Response("Invalid key", { status: 400 });
  }

  const obj = await context.env.EVAL_TRACES.get(key);
  if (!obj) {
    return new Response("Not found", { status: 404 });
  }

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  headers.set("vary", "Accept-Encoding");
  headers.set("x-content-type-options", "nosniff");
  if (!headers.has("content-type")) {
    headers.set(
      "content-type",
      key.endsWith(".json")
        ? "application/json; charset=utf-8"
        : "application/x-ndjson; charset=utf-8"
    );
  }
  if (!headers.has("cache-control")) {
    headers.set(
      "cache-control",
      key.endsWith("index.json")
        ? "public, max-age=300"
        : "public, max-age=31536000, immutable"
    );
  }
  headers.set("access-control-allow-origin", "*");

  const isGzip = obj.httpMetadata?.contentEncoding === "gzip";
  const acceptsGzip = (context.request.headers.get("accept-encoding") || "").includes("gzip");

  if (isGzip && acceptsGzip) {
    headers.set("content-encoding", "gzip");
    return new Response(obj.body, {
      headers,
      encodeBody: "manual",
    } as ResponseInit);
  }

  if (isGzip && !acceptsGzip && obj.body) {
    headers.delete("content-encoding");
    return new Response(obj.body.pipeThrough(new DecompressionStream("gzip")), {
      headers,
    });
  }

  return new Response(obj.body, { headers });
};
