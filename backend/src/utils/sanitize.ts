import sanitizeHtml from 'sanitize-html';

const ALLOWED_TAGS: string[] = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'blockquote',
  'code',
  'pre',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'a',
];

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: {
    a: ['http', 'https', 'mailto'],
  },
  allowProtocolRelative: false,
  transformTags: {
    a: (_tagName: string, attribs: sanitizeHtml.Attributes): sanitizeHtml.Tag => {
      const nextAttribs: sanitizeHtml.Attributes = { ...attribs };
      if (nextAttribs.target === '_blank') {
        nextAttribs.rel = 'noopener noreferrer';
      } else {
        delete nextAttribs.target;
      }
      return { tagName: 'a', attribs: nextAttribs };
    },
  },
};

export interface NoteSource {
  id?: string;
  _id?: { toString(): string };
  title: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface NoteResponse {
  id: string;
  title: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}

export function sanitizeRichText(html: string): string {
  return sanitizeHtml(html, SANITIZE_OPTIONS);
}

export function toNoteResponse(note: NoteSource): NoteResponse {
  const id = note.id ?? note._id?.toString() ?? '';
  return {
    id,
    title: note.title,
    content: sanitizeRichText(note.content),
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}
