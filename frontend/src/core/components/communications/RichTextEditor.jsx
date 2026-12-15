/**
 * Rich-text message editor for Communications › New email (docs/adr/0012-communications-email.md, Amendment 3).
 *
 * TipTap with a small toolbar: bold, italic, underline, two heading sizes, bulleted and numbered lists, quote,
 * link, image by web address, and the {{name}} / {{festival_name}} merge fields. It produces HTML; the server cleans
 * it against the same allow-list before anything is saved, previewed or sent, so the editor is a convenience, not a
 * safety measure.
 *
 * Props: value (HTML), onChange(html, isEmpty), placeholder, disabled.
 * Setting value from outside (a template, or clearing after Send) replaces the content.
 */

import React, { useEffect } from 'react';
import { useEditor, EditorContent, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { Placeholder } from '@tiptap/extensions';
import { promptText, notify } from '../common/AppDialogs';

const isWebUrl = (v) => /^https?:\/\/[^\s]+$/i.test(v);
const isLink = (v) => isWebUrl(v) || /^mailto:[^\s@]+@[^\s@]+$/i.test(v);

/** True when the editor has no words and no image. */
function editorIsEmpty(editor) {
  if (!editor) return true;
  return !editor.getText().trim() && !editor.getHTML().includes('<img');
}

function ToolButton({ label, title, active, disabled, onClick, className = '' }) {
  return (
    <button
      type="button"
      className={`fc-rte-btn ${active ? 'is-active' : ''} ${className}`}
      aria-pressed={active === undefined ? undefined : Boolean(active)}
      title={title}
      aria-label={title}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()} // keep the selection in the editor
      onClick={onClick}
    >
      {label}
    </button>
  );
}

export default function RichTextEditor({ value, onChange, placeholder = 'Write your message…', disabled = false }) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https', protocols: ['mailto'] },
      }),
      Image.configure({ inline: false, allowBase64: false }),
      Placeholder.configure({ placeholder }),
    ],
    content: value || '',
    editable: !disabled,
    editorProps: { attributes: { class: 'fc-rte-content', 'aria-label': 'Message', role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: ({ editor: ed }) => onChange?.(ed.getHTML(), editorIsEmpty(ed)),
  });

  // Content set from outside (a template, or cleared after Send)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const current = editor.getHTML();
    const next = value || '';
    if (next !== current && !(next === '' && editorIsEmpty(editor))) editor.commands.setContent(next, { emitUpdate: false });
  }, [value, editor]);

  useEffect(() => { editor?.setEditable(!disabled); }, [disabled, editor]);

  const state = useEditorState({
    editor,
    selector: ({ editor: ed }) => (ed ? {
      bold: ed.isActive('bold'), italic: ed.isActive('italic'), underline: ed.isActive('underline'),
      h2: ed.isActive('heading', { level: 2 }), h3: ed.isActive('heading', { level: 3 }),
      bullet: ed.isActive('bulletList'), ordered: ed.isActive('orderedList'), quote: ed.isActive('blockquote'), link: ed.isActive('link'),
    } : {}),
  }) || {};

  if (!editor) return null;
  const chain = () => editor.chain().focus();

  const setLink = async () => {
    const current = editor.getAttributes('link').href || '';
    const href = await promptText('Web address for the link (https://…), or an email as mailto:name@example.com. Leave empty to remove the link.', current, { title: 'Link', confirmLabel: 'Apply', multiline: false });
    if (href === null || href === undefined) return;
    const v = String(href).trim();
    if (!v) { chain().extendMarkRange('link').unsetLink().run(); return; }
    const url = /^[a-z]+:/i.test(v) ? v : `https://${v}`;
    if (!isLink(url)) { notify('Use a web address starting with https:// or an email as mailto:', { tone: 'danger' }); return; }
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain().insertContent({ type: 'text', text: v, marks: [{ type: 'link', attrs: { href: url } }] }).run();
    } else {
      chain().extendMarkRange('link').setLink({ href: url }).run();
    }
  };

  const addImage = async () => {
    const src = await promptText('Web address of the image (https://…). The image must already be online.', '', { title: 'Image', confirmLabel: 'Add image', multiline: false });
    const v = String(src || '').trim();
    if (!v) return;
    if (!isWebUrl(v)) { notify('Use an image web address starting with https://', { tone: 'danger' }); return; }
    chain().setImage({ src: v, alt: '' }).run();
  };

  const field = (name) => chain().insertContent(`{{${name}}}`).run();

  return (
    <div className={`fc-rte ${disabled ? 'is-disabled' : ''}`}>
      <div className="fc-rte-toolbar" role="toolbar" aria-label="Formatting">
        <ToolButton label={<strong>B</strong>} title="Bold" active={state.bold} onClick={() => chain().toggleBold().run()} />
        <ToolButton label={<em>I</em>} title="Italic" active={state.italic} onClick={() => chain().toggleItalic().run()} />
        <ToolButton label={<u>U</u>} title="Underline" active={state.underline} onClick={() => chain().toggleUnderline().run()} />
        <span className="fc-rte-sep" aria-hidden="true" />
        <ToolButton label="H2" title="Heading" active={state.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()} />
        <ToolButton label="H3" title="Small heading" active={state.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()} />
        <span className="fc-rte-sep" aria-hidden="true" />
        <ToolButton label="• List" title="Bulleted list" active={state.bullet} onClick={() => chain().toggleBulletList().run()} />
        <ToolButton label="1. List" title="Numbered list" active={state.ordered} onClick={() => chain().toggleOrderedList().run()} />
        <ToolButton label="Quote" title="Quote" active={state.quote} onClick={() => chain().toggleBlockquote().run()} />
        <span className="fc-rte-sep" aria-hidden="true" />
        <ToolButton label="Link" title="Add or change a link" active={state.link} onClick={setLink} />
        <ToolButton label="Image" title="Add an image by web address" onClick={addImage} />
        <span className="fc-rte-sep" aria-hidden="true" />
        <ToolButton label="{{name}}" title="Insert each person's name" onClick={() => field('name')} className="is-field" />
        <ToolButton label="{{festival_name}}" title="Insert the festival's name" onClick={() => field('festival_name')} className="is-field" />
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
