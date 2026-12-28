import React, { useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import type { JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import {
  Bold,
  CheckSquare,
  Code,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';

/**
 * Converts basic Markdown into Tiptap JSONContent (100% OSS, zero external parsers)
 * so existing plain-text and Markdown notes open cleanly in the rich editor.
 */
export function markdownToTiptapDoc(markdown: string): JSONContent {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const content: JSONContent[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Horizontal rule
    if (/^---+$/.test(line.trim())) {
      content.push({ type: 'horizontalRule' });
      i += 1;
      continue;
    }

    // Fenced code block
    if (line.startsWith('```')) {
      const language = line.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      content.push({
        type: 'codeBlock',
        attrs: { language },
        content: codeLines.length > 0 ? [{ type: 'text', text: codeLines.join('\n') }] : [],
      });
      i += 1;
      continue;
    }

    // Heading
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
    if (headingMatch) {
      content.push({
        type: 'heading',
        attrs: { level: headingMatch[1].length },
        content: headingMatch[2] ? [{ type: 'text', text: headingMatch[2] }] : [],
      });
      i += 1;
      continue;
    }

    // Task list
    if (/^-\s+\[( |x|X)\]\s+/.test(line)) {
      const items: JSONContent[] = [];
      while (i < lines.length && /^-\s+\[( |x|X)\]\s+/.test(lines[i])) {
        const checked = /^-\s+\[(x|X)\]\s+/.test(lines[i]);
        const text = lines[i].replace(/^-\s+\[( |x|X)\]\s+/, '');
        items.push({
          type: 'taskItem',
          attrs: { checked },
          content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }],
        });
        i += 1;
      }
      content.push({ type: 'taskList', content: items });
      continue;
    }

    // Bullet list
    if (/^[-*]\s+/.test(line)) {
      const items: JSONContent[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i]) && !/^-\s+\[( |x|X)\]\s+/.test(lines[i])) {
        const text = lines[i].replace(/^[-*]\s+/, '');
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }],
        });
        i += 1;
      }
      content.push({ type: 'bulletList', content: items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items: JSONContent[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\d+\.\s+/, '');
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }],
        });
        i += 1;
      }
      content.push({ type: 'orderedList', content: items });
      continue;
    }

    // Blockquote
    if (line.startsWith('> ')) {
      const quoteLines: JSONContent[] = [];
      while (i < lines.length && lines[i].startsWith('> ')) {
        const text = lines[i].slice(2);
        quoteLines.push({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] });
        i += 1;
      }
      content.push({ type: 'blockquote', content: quoteLines });
      continue;
    }

    // Paragraph
    content.push({
      type: 'paragraph',
      content: line.length > 0 ? [{ type: 'text', text: line }] : [],
    });
    i += 1;
  }

  return {
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph', content: [] }],
  };
}

function serializeInline(nodes: JSONContent[] | undefined): string {
  if (!nodes) return '';
  return nodes
    .map((node) => {
      if (node.type === 'hardBreak') return '  \n';
      if (node.type !== 'text') return serializeInline(node.content);
      let text = node.text ?? '';
      for (const mark of node.marks ?? []) {
        if (mark.type === 'code') text = `\`${text}\``;
        else if (mark.type === 'bold') text = `**${text}**`;
        else if (mark.type === 'italic') text = `*${text}*`;
        else if (mark.type === 'strike') text = `~~${text}~~`;
        else if (mark.type === 'underline') text = `<u>${text}</u>`;
        else if (mark.type === 'link') {
          const href = String(mark.attrs?.href ?? '');
          text = `[${text}](${href})`;
        }
      }
      return text;
    })
    .join('');
}

export function tiptapJsonToMarkdown(doc: JSONContent): string {
  const blocks: string[] = [];

  const renderNode = (node: JSONContent, indent = ''): string => {
    switch (node.type) {
      case 'horizontalRule':
        return '---';
      case 'heading': {
        const level = Number(node.attrs?.level ?? 1);
        return `${'#'.repeat(Math.min(6, Math.max(1, level)))} ${serializeInline(node.content)}`;
      }
      case 'paragraph':
        return `${indent}${serializeInline(node.content)}`;
      case 'blockquote':
        return (node.content ?? []).map((child) => `> ${renderNode(child)}`).join('\n');
      case 'codeBlock': {
        const lang = String(node.attrs?.language ?? '');
        const code = (node.content ?? []).map((c) => c.text ?? '').join('');
        return `\`\`\`${lang}\n${code}\n\`\`\``;
      }
      case 'bulletList':
        return (node.content ?? [])
          .map((item) => {
            const inner = (item.content ?? []).map((c) => renderNode(c)).join('\n');
            return `${indent}- ${inner}`;
          })
          .join('\n');
      case 'orderedList':
        return (node.content ?? [])
          .map((item, idx) => {
            const inner = (item.content ?? []).map((c) => renderNode(c)).join('\n');
            return `${indent}${idx + 1}. ${inner}`;
          })
          .join('\n');
      case 'taskList':
        return (node.content ?? [])
          .map((item) => {
            const checked = Boolean(item.attrs?.checked);
            const inner = (item.content ?? []).map((c) => renderNode(c)).join('\n');
            return `${indent}- [${checked ? 'x' : ' '}] ${inner}`;
          })
          .join('\n');
      case 'table': {
        const rows = (node.content ?? []).map((row) =>
          (row.content ?? []).map((cell) =>
            (cell.content ?? []).map((c) => renderNode(c)).join(' ').trim()
          )
        );
        if (rows.length === 0) return '';
        const header = `| ${rows[0].join(' | ')} |`;
        const sep = `| ${rows[0].map(() => '---').join(' | ')} |`;
        const body = rows.slice(1).map((r) => `| ${r.join(' | ')} |`);
        return [header, sep, ...body].join('\n');
      }
      default:
        return serializeInline(node.content);
    }
  };

  for (const child of doc.content ?? []) {
    blocks.push(renderNode(child));
  }
  return blocks.join('\n\n').trim();
}

interface RichBlockEditorProps {
  initialMarkdown: string;
  onChangeMarkdown: (nextMarkdown: string) => void;
  variant?: 'block' | 'sheet';
  placeholder?: string;
}

/**
 * Lazy-loaded MIT Tiptap rich editor supporting both Word-style free-flowing sheets
 * (`variant="sheet"`) and compact Notion-style block/post-it editing (`variant="block"`).
 */
export const RichBlockEditor: React.FC<RichBlockEditorProps> = ({
  initialMarkdown,
  onChangeMarkdown,
  variant = 'block',
}) => {
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState(initialMarkdown);
  const isSheet = variant === 'sheet';

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: markdownToTiptapDoc(initialMarkdown),
    onUpdate: ({ editor: instance }) => {
      const md = tiptapJsonToMarkdown(instance.getJSON());
      setRawText(md);
      onChangeMarkdown(md);
    },
    editorProps: {
      attributes: {
        class: isSheet
          ? 'prose prose-slate dark:prose-invert max-w-none min-h-[480px] px-6 py-8 sm:px-12 sm:py-10 text-[15px] leading-7 focus:outline-none'
          : 'prose prose-sm dark:prose-invert max-w-none min-h-[120px] px-3 py-2 text-sm leading-relaxed focus:outline-none',
      },
    },
  });

  useEffect(() => {
    setRawText(initialMarkdown);
  }, [initialMarkdown]);

  if (!editor) {
    return (
      <div className="p-4 text-xs text-slate-400">Cargando editor enriquecido...</div>
    );
  }

  const wordCount = rawText.trim() ? rawText.trim().split(/\s+/).length : 0;
  const charCount = rawText.length;

  const toolBtn = (active: boolean) =>
    `rounded p-1.5 text-xs transition ${
      active
        ? 'bg-emerald-600 text-white'
        : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800'
    }`;

  return (
    <div
      className={
        isSheet
          ? 'overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950'
          : 'rounded-md border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-950'
      }
    >
      {/* Formatting ribbon (Word-style) */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 bg-slate-50/95 px-2.5 py-1.5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex flex-wrap items-center gap-0.5">
          {!rawMode && (
            <>
              <button
                type="button"
                title="Deshacer (Ctrl+Z)"
                aria-label="Deshacer"
                onClick={() => editor.chain().focus().undo().run()}
                className={toolBtn(false)}
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Rehacer (Ctrl+Y)"
                aria-label="Rehacer"
                onClick={() => editor.chain().focus().redo().run()}
                className={toolBtn(false)}
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>

              <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" />

              <button
                type="button"
                title="Título H1"
                aria-label="Título H1"
                onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                className={toolBtn(editor.isActive('heading', { level: 1 }))}
              >
                <Heading1 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Subtítulo H2"
                aria-label="Subtítulo H2"
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                className={toolBtn(editor.isActive('heading', { level: 2 }))}
              >
                <Heading2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Encabezado H3"
                aria-label="Encabezado H3"
                onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                className={toolBtn(editor.isActive('heading', { level: 3 }))}
              >
                <Heading3 className="h-3.5 w-3.5" />
              </button>

              <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" />

              <button
                type="button"
                title="Negrita (Ctrl+B)"
                aria-label="Negrita"
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={toolBtn(editor.isActive('bold'))}
              >
                <Bold className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Cursiva (Ctrl+I)"
                aria-label="Cursiva"
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={toolBtn(editor.isActive('italic'))}
              >
                <Italic className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Subrayado (Ctrl+U)"
                aria-label="Subrayado"
                onClick={() => editor.chain().focus().toggleUnderline().run()}
                className={toolBtn(editor.isActive('underline'))}
              >
                <UnderlineIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Tachado"
                aria-label="Tachado"
                onClick={() => editor.chain().focus().toggleStrike().run()}
                className={toolBtn(editor.isActive('strike'))}
              >
                <Strikethrough className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Código en línea"
                aria-label="Código en línea"
                onClick={() => editor.chain().focus().toggleCode().run()}
                className={toolBtn(editor.isActive('code'))}
              >
                <Code className="h-3.5 w-3.5" />
              </button>

              <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" />

              <button
                type="button"
                title="Lista con viñetas"
                aria-label="Lista con viñetas"
                onClick={() => editor.chain().focus().toggleBulletList().run()}
                className={toolBtn(editor.isActive('bulletList'))}
              >
                <List className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Lista numerada"
                aria-label="Lista numerada"
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
                className={toolBtn(editor.isActive('orderedList'))}
              >
                <ListOrdered className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Checklist"
                aria-label="Checklist"
                onClick={() => editor.chain().focus().toggleTaskList().run()}
                className={toolBtn(editor.isActive('taskList'))}
              >
                <CheckSquare className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Cita"
                aria-label="Cita"
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
                className={toolBtn(editor.isActive('blockquote'))}
              >
                <Quote className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Bloque de código"
                aria-label="Bloque de código"
                onClick={() => editor.chain().focus().toggleCodeBlock().run()}
                className={toolBtn(editor.isActive('codeBlock'))}
              >
                <FileCode2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Línea separadora"
                aria-label="Línea separadora"
                onClick={() => editor.chain().focus().setHorizontalRule().run()}
                className={toolBtn(false)}
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Insertar tabla 3×3"
                aria-label="Insertar tabla"
                onClick={() =>
                  editor
                    .chain()
                    .focus()
                    .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                    .run()
                }
                className={toolBtn(false)}
              >
                <TableIcon className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (rawMode) {
              editor.commands.setContent(markdownToTiptapDoc(rawText));
              setRawMode(false);
            } else {
              const md = tiptapJsonToMarkdown(editor.getJSON());
              setRawText(md);
              setRawMode(true);
            }
          }}
          className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          {rawMode ? 'Editor visual' : 'Markdown'}
        </button>
      </div>

      {rawMode ? (
        <textarea
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            onChangeMarkdown(e.target.value);
          }}
          rows={isSheet ? 22 : 6}
          className={`w-full resize-y bg-transparent font-mono text-xs leading-relaxed text-slate-900 focus:outline-none dark:text-slate-100 ${
            isSheet ? 'px-8 py-6' : 'p-3'
          }`}
        />
      ) : (
        <EditorContent editor={editor} />
      )}

      {isSheet && (
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
          <span>Hoja libre · Compatible con Markdown y sincronización GitHub</span>
          <span>
            {wordCount} palabra(s) · {charCount} caracteres
          </span>
        </div>
      )}
    </div>
  );
};

export default RichBlockEditor;
