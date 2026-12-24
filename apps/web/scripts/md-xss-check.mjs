// Checks that HTML typed in markdown is shown as text and never becomes an element.
// Renders with the installed preview library and the filter the app uses.
// Run: node apps/web/scripts/md-xss-check.mjs
import { readFileSync, realpathSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// The library imports its stylesheet, which Node cannot load
registerHooks({
  load: (url, context, next) =>
    url.endsWith(".css")
      ? { format: "module", source: "", shortCircuit: true }
      : next(url, context),
});

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const ui = join(web, "src/components/ui");

// Resolve the preview from the editor package, as the app does. A second copy of rehype-raw
// (for example after an upgrade) would defeat the filter and must fail here.
const editor = realpathSync(join(web, "node_modules/@uiw/react-md-editor"));
const preview = join(dirname(editor), "react-markdown-preview/esm/index.js");
const { default: MarkdownPreview } = await import(pathToFileURL(preview));
const { stripRawHtml } = await import(pathToFileURL(join(ui, "markdownPlugins.ts")));

const requireFromWeb = createRequire(join(web, "package.json"));
const { createElement } = requireFromWeb("react");
const { renderToStaticMarkup } = requireFromWeb("react-dom/server");

const render = (source) =>
  renderToStaticMarkup(
    createElement(MarkdownPreview, { source, pluginsFilter: stripRawHtml }),
  );

const FORBIDDEN = [
  /<(script|iframe|form|input|style|meta|base|link|object|embed)\b/i,
  /<[^>]*\ssrcdoc=/i,
  /<[^>]*\sstyle="[^"]*position/i,
  /<[^>]*\son[a-z]+=/i,
];

const HOSTILE = [
  "<form action=//x><input type=password></form>",
  "<style>body{display:none}</style>",
  '<meta http-equiv="refresh" content="0;url=//x">',
  "<base href=//x>",
  "<link rel=stylesheet href=//x>",
  '<div style="position:fixed;inset:0">x</div>',
  '<iframe srcdoc="<b>x</b>"></iframe>',
  "<script>x</script>",
  'inline <b onmouseover="x">text</b> and <iframe srcdoc="x"></iframe>',
  "- item\n\n  <form action=//x>\n\n> <style>x</style>",
  'text <!--rehype:style=position:fixed;inset:0&onclick=x-->',
];

// Ordinary markdown must keep working
const ORDINARY = [
  ["# Title", /<h1/],
  ["**bold** and `code`", /<strong>bold<\/strong>.*<code>code<\/code>/],
  ["[task](/dashboard/tasks/1)", /<a href="\/dashboard\/tasks\/1"/],
  ["| a |\n|---|\n| 1 |", /<table>/],
  ["```js\nconst a = 1;\n```", /<pre[^>]*>.*token keyword/s],
  ["> [!NOTE]\n> hello", /markdown-alert/],
  ["use List<Task> here", /List&lt;Task&gt;/],
];

const failures = [];
for (const source of HOSTILE) {
  const html = render(source);
  for (const pattern of FORBIDDEN) {
    if (pattern.test(html)) {
      failures.push(`${pattern} rendered\n  source: ${source}\n  output: ${html}`);
    }
  }
}
for (const [source, expected] of ORDINARY) {
  const html = render(source);
  if (!expected.test(html)) {
    failures.push(`${expected} missing\n  source: ${source}\n  output: ${html}`);
  }
}

// Both the preview and the editor's own preview pane must use the filter
const component = readFileSync(join(ui, "MarkdownEditor.tsx"), "utf8");
for (const usage of [
  "PREVIEW_OPTIONS = { pluginsFilter: stripRawHtml }",
  "previewOptions={PREVIEW_OPTIONS}",
  "<MDPreview source={source} pluginsFilter={stripRawHtml} />",
]) {
  if (!component.includes(usage)) {
    failures.push(`MarkdownEditor.tsx does not contain: ${usage}`);
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n\n"));
  process.exit(1);
}
console.log("OK");
