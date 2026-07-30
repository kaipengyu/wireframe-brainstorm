const THEME_BASE = "/theme";

/** Relative BLAST asset paths → same-origin /theme/... for iframe/blob preview. */
export function rewriteThemeUrls(html) {
  if (typeof html !== "string" || !html) return html;

  let out = html;

  // href="styles.css" | href='custom.css' (not already /theme/ or http)
  out = out.replace(
    /\b(href|src)=(["'])(?!\/theme\/|https?:|data:|#)(styles\.css|custom\.css)\2/gi,
    `$1=$2${THEME_BASE}/$3$2`
  );

  // static/... and images/... under href/src (incl. svg <use href>)
  out = out.replace(
    /\b(href|src)=(["'])(?!\/theme\/|https?:|data:|#)((?:static|images)\/[^"']+)\2/gi,
    `$1=$2${THEME_BASE}/$3$2`
  );

  return out;
}
