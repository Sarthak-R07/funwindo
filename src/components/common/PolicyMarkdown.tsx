import React from "react";

interface PolicyMarkdownProps {
  markdown: string;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((segment, index) => {
    if (segment.startsWith("**") && segment.endsWith("**") && segment.length > 4) {
      return (
        <strong key={index} className="font-semibold text-[#090F24]">
          {segment.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={index}>{segment}</React.Fragment>;
  });
}

/**
 * Renders structured SitePolicy Markdown safely without raw HTML injection.
 */
export function PolicyMarkdown({ markdown }: PolicyMarkdownProps) {
  const lines = markdown.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let blockIndex = 0;

  const flushList = () => {
    if (listItems.length === 0) {
      return;
    }
    const items = [...listItems];
    listItems = [];
    blocks.push(
      <ul
        key={`list-${blockIndex++}`}
        className="my-4 space-y-2.5 pl-5 text-sm leading-relaxed text-slate-700 sm:text-base"
      >
        {items.map((item, idx) => (
          <li key={idx} className="list-disc marker:text-[#F97316]">
            {renderInlineFormatting(item)}
          </li>
        ))}
      </ul>,
    );
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      flushList();
      continue;
    }

    if (line.startsWith("- ") || line.startsWith("* ")) {
      listItems.push(line.slice(2).trim());
      continue;
    }

    flushList();

    if (line.startsWith("# ")) {
      blocks.push(
        <h2
          key={`h1-${blockIndex++}`}
          className="mt-6 first:mt-0 font-display text-2xl font-bold text-[#090F24] sm:text-3xl"
        >
          {renderInlineFormatting(line.slice(2).trim())}
        </h2>,
      );
    } else if (line.startsWith("## ")) {
      blocks.push(
        <h3
          key={`h2-${blockIndex++}`}
          className="mt-7 font-display text-xl font-semibold text-[#090F24] sm:text-2xl"
        >
          {renderInlineFormatting(line.slice(3).trim())}
        </h3>,
      );
    } else if (line.startsWith("### ")) {
      blocks.push(
        <h4
          key={`h3-${blockIndex++}`}
          className="mt-5 font-display text-lg font-semibold text-[#090F24]"
        >
          {renderInlineFormatting(line.slice(4).trim())}
        </h4>,
      );
    } else if (line.startsWith("> ")) {
      blocks.push(
        <blockquote
          key={`quote-${blockIndex++}`}
          className="my-4 rounded-xl border-l-4 border-[#E2B74B] bg-amber-50/70 px-4 py-3 text-sm leading-relaxed text-slate-800"
        >
          {renderInlineFormatting(line.slice(2).trim())}
        </blockquote>,
      );
    } else {
      blocks.push(
        <p
          key={`p-${blockIndex++}`}
          className="my-3.5 text-sm leading-relaxed text-slate-700 sm:text-base"
        >
          {renderInlineFormatting(line)}
        </p>,
      );
    }
  }

  flushList();

  return <div className="space-y-1">{blocks}</div>;
}
