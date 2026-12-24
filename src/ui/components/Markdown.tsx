import type { ReactNode } from "react";

/**
 * Shows the small part of Markdown that tasks use. Everything becomes a React text node,
 * so HTML in an issue is shown as text. That includes comments: the agent will read them too.
 * Only http and https links can be opened.
 */
export function Markdown({ text }: { text: string }) {
  return <div className="markdown">{blocks(text.replaceAll("\r\n", "\n"))}</div>;
}

function blocks(text: string): ReactNode[] {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  const take = (match: (line: string) => boolean): string[] => {
    const from = i;
    while (i < lines.length && match(lines[i] as string)) i += 1;
    return lines.slice(from, i);
  };
  while (i < lines.length) {
    const line = lines[i] as string;
    const key = i;
    const fence = /^\s*(```|~~~)/.exec(line)?.[1];
    if (fence) {
      i += 1;
      const code = take((l) => !l.trim().startsWith(fence));
      i += 1;
      out.push(<pre key={key} tabIndex={0}><code>{code.join("\n")}</code></pre>);
    } else if (/^#{1,6}\s/.test(line)) {
      i += 1;
      out.push(<h3 key={key}>{inline(line.replace(/^#+\s+/, ""))}</h3>);
    } else if (LIST.test(line)) {
      const number = /^\s*(\d+)[.)]/.exec(line)?.[1];
      const items: string[] = [];
      for (const l of take((x) => LIST.test(x) || /^\s{2,}\S/.test(x))) {
        if (LIST.test(l)) items.push(l.replace(LIST, ""));
        else items.push(`${items.pop() ?? ""} ${l.trim()}`);
      }
      const children = items.map((item, n) => <li key={n}>{listItem(item)}</li>);
      out.push(number ? <ol key={key} start={Number(number)}>{children}</ol> : <ul key={key}>{children}</ul>);
    } else if (line.trim() === "") i += 1;
    else {
      const paragraph = take((l) => l.trim() !== "" && !LIST.test(l) && !/^(#{1,6}\s|\s*(```|~~~))/.test(l));
      out.push(<p key={key}>{inline(paragraph.join("\n"))}</p>);
    }
  }
  return out;
}

const LIST = /^\s*(?:[-*+]|\d+[.)])\s+/;

function listItem(line: string): ReactNode {
  const text = line.trim();
  const box = /^\[([ xX])\]\s*/.exec(text);
  if (!box) return inline(text);
  return (
    <>
      <span aria-hidden="true">{box[1] === " " ? "☐" : "☑"} </span>
      {inline(text.slice(box[0].length))}
    </>
  );
}

// "**" beside a slash is part of a path such as "lib/**", not bold text.
const INLINE = /`([^`]+)`|(?<![/\w*])\*\*(?![\s/])([^*]+)(?<![\s/])\*\*(?![/\w*])|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>)\]]+[^\s<>)\].,;:!?])/g;

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    out.push(text.slice(last, m.index));
    const [whole, code, bold, label, target, bare] = m;
    const url = target ?? bare;
    if (code !== undefined) out.push(<code key={m.index}>{code}</code>);
    else if (bold !== undefined) out.push(<strong key={m.index}>{bold}</strong>);
    else out.push(<a key={m.index} href={url} target="_blank" rel="noreferrer nofollow">{label ?? url}</a>);
    last = m.index + whole.length;
  }
  out.push(text.slice(last));
  return out;
}
