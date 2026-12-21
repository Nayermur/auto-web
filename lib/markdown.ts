import { Marked } from "marked";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const md = new Marked({
  gfm: true,
  renderer: {
    // Never pass raw HTML from article text through to the page.
    html({ text }) {
      return escapeHtml(text);
    },
    link({ href, title, tokens }) {
      const label = this.parser.parseInline(tokens);
      const safe = /^(https?:|\/|#)/i.test(href) ? href : "#";
      const ext = /^https?:/i.test(safe);
      return `<a href="${escapeHtml(safe)}"${title ? ` title="${escapeHtml(title)}"` : ""}${ext ? ' rel="nofollow noopener" target="_blank"' : ""}>${label}</a>`;
    },
    image({ text }) {
      return escapeHtml(text ?? "");
    },
  },
});

export function renderMarkdown(src: string): string {
  return md.parse(src, { async: false }) as string;
}

export function plainText(src: string, max = 200): string {
  const t = src.replace(/[#>*_`\[\]()-]/g, " ").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}
