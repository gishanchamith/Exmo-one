type SummaryBlock =
  | { kind: "heading"; level: number; text: string; key: number }
  | { kind: "paragraph"; text: string; key: number }
  | { kind: "unordered" | "ordered"; items: string[]; key: number };

function parseSummary(summary: string): SummaryBlock[] {
  const blocks: SummaryBlock[] = [];
  const lines = summary.replaceAll("\r\n", "\n").split("\n");
  let paragraph: string[] = [];
  let listType: "unordered" | "ordered" | null = null;
  let listItems: string[] = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push({ kind: "paragraph", text: paragraph.join(" "), key: blocks.length });
    paragraph = [];
  };
  const flushList = () => {
    if (!listType || !listItems.length) return;
    blocks.push({ kind: listType, items: listItems, key: blocks.length });
    listType = null;
    listItems = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    const bullet = /^[-*]\s+(.+)$/.exec(trimmed);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(trimmed);
    if (!trimmed) {
      flushParagraph();
      flushList();
    } else if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2], key: blocks.length });
    } else if (bullet || numbered) {
      flushParagraph();
      const nextType = bullet ? "unordered" : "ordered";
      if (listType && listType !== nextType) flushList();
      listType = nextType;
      listItems.push((bullet ?? numbered)![1]);
    } else {
      flushList();
      paragraph.push(trimmed);
    }
  }
  flushParagraph();
  flushList();
  return blocks;
}

function formatInline(text: string) {
  return text.split(/(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_)/g).map((part, index) => {
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
      return <strong key={index} className="font-semibold text-slate-950">{part.slice(2, -2)}</strong>;
    }
    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

export function MeetingSummaryContent({ summary }: { summary: string }) {
  const blocks = parseSummary(summary);
  return <div className="space-y-7 text-lg leading-9 text-slate-700 sm:text-xl">
    {blocks.map((block) => {
      if (block.kind === "heading") {
        const className = block.level === 1 ? "text-xl font-semibold text-slate-950" : "text-lg font-semibold text-slate-900";
        return block.level === 1 ? <h3 key={block.key} className={className}>{formatInline(block.text)}</h3> : <h4 key={block.key} className={className}>{formatInline(block.text)}</h4>;
      }
      if (block.kind === "paragraph") return <p key={block.key} className="max-w-none">{formatInline(block.text)}</p>;
      const List = block.kind === "ordered" ? "ol" : "ul";
      return <List key={block.key} className={`max-w-none space-y-3 pl-8 marker:text-teal-700 ${block.kind === "ordered" ? "list-decimal" : "list-disc"}`}>
        {block.items.map((item, index) => <li key={`${block.key}:${index}`} className="pl-1">{formatInline(item)}</li>)}
      </List>;
    })}
  </div>;
}
