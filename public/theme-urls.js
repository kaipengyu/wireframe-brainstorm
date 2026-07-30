/** Relative BLAST asset paths → /theme/... (or absolute origin/theme/...) for preview. */
export function rewriteThemeUrls(html, origin = "") {
  if (typeof html !== "string" || !html) return html;

  const base = origin
    ? `${String(origin).replace(/\/$/, "")}/theme`
    : "/theme";

  // Already rewritten with this base, absolute http(s), data:, or hash — skip.
  const skip = new RegExp(
    `^(?:${escapeRegExp(base)}/|https?:|data:|#)`,
    "i"
  );

  let out = html;

  out = out.replace(
    /\b(href|src)=(["'])([^"']+)\2/gi,
    (match, attr, quote, url) => {
      if (skip.test(url) || url.startsWith("/theme/")) {
        // Absolute /theme/... → origin/theme/... when origin provided
        if (origin && url.startsWith("/theme/")) {
          return `${attr}=${quote}${String(origin).replace(/\/$/, "")}${url}${quote}`;
        }
        return match;
      }
      if (/^(styles\.css|custom\.css)$/i.test(url)) {
        return `${attr}=${quote}${base}/${url}${quote}`;
      }
      if (/^(?:static|images)\//i.test(url)) {
        return `${attr}=${quote}${base}/${url}${quote}`;
      }
      return match;
    }
  );

  return out;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
