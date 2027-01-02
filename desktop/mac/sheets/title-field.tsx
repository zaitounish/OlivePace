import { useLayoutEffect, useRef } from "react";

// The name of the thing is the title of its sheet. It wraps, but holds a single line of text.
export function TitleField(p: { label: string; placeholder?: string; most: number; value: string; onChange: (value: string) => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const node = field.current!;
    const fit = () => {
      node.style.height = "auto";
      node.style.height = `${node.scrollHeight}px`;
    };
    fit();
    // It has no size before the sheet is shown.
    const watch = new ResizeObserver(fit);
    watch.observe(node.parentElement!);
    return () => watch.disconnect();
  }, [p.value]);
  return (
    <textarea ref={field} className="title" rows={1} dir="auto" aria-label={p.label} placeholder={p.placeholder ?? p.label} maxLength={p.most} spellCheck={false} value={p.value}
      onChange={(event) => p.onChange(event.target.value.replace(/\s*\n\s*/g, " "))}
      onKeyDown={(event) => { if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) event.preventDefault(); }} />
  );
}
