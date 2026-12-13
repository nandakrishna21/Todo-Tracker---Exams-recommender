import { useEffect, useState } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";

marked.setOptions({ breaks: true, gfm: true });

export function Markdown({ content, className = "" }: { content: string; className?: string }) {
  const [html, setHtml] = useState("");

  useEffect(() => {
    let active = true;
    Promise.resolve(marked.parse(content || ""))
      .then((parsed) => {
        if (active) {
          setHtml(DOMPurify.sanitize(parsed as string));
        }
      })
      .catch(() => {
        if (active) setHtml(DOMPurify.sanitize(`<p>${content}</p>`));
      });
    return () => {
      active = false;
    };
  }, [content]);

  return (
    <div
      className={`prose-life text-sm ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
