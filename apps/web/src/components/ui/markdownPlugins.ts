import rehypeRaw from "rehype-raw";

/**
 * The preview library always enables rehype-raw, which turns HTML typed in the markdown into real
 * elements (iframes, forms, styles). Users read text written by others, so it must stay as text.
 * Checked by scripts/md-xss-check.mjs.
 */
export function stripRawHtml<T>(type: "rehype" | "remark", plugins: T[]): T[] {
  if (type !== "rehype") return plugins;
  return plugins.filter(
    (plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) !== rehypeRaw,
  );
}
