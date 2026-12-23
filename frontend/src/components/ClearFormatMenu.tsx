import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import type { ClearableFormat } from '../utils/editorBlocks';

const FORMAT_LABELS: Record<ClearableFormat, string> = {
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strikeThrough: 'Strikethrough',
  link: 'Link',
  h1: 'Heading 1',
  h2: 'Heading 2',
  h3: 'Heading 3',
  pre: 'Code block',
  blockquote: 'Quote',
  ul: 'Bullet list',
  ol: 'Numbered list',
};

interface ClearFormatMenuProps {
  disabled: boolean;
  /** Reads which formats the selected text has, at the moment the menu opens. */
  getFormats: () => ClearableFormat[];
  onClear: (format: ClearableFormat | 'all') => void;
}

interface OpenMenu {
  formats: ClearableFormat[];
  position: CSSProperties;
}

const GAP = 6;
const EDGE = 8;

/** Below the button, or above it when there is clearly more room there; never off-screen. */
function placeMenu(button: HTMLElement): CSSProperties {
  const box = button.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const below = clientHeight - box.bottom - GAP - EDGE;
  const above = box.top - GAP - EDGE;
  const right = Math.max(EDGE, clientWidth - box.right);
  return below < 240 && above > below
    ? { right, bottom: clientHeight - box.top + GAP, maxHeight: above }
    : { right, top: box.bottom + GAP, maxHeight: below };
}

/** "Clear" button whose menu lists only the formatting found in the selection. */
export function ClearFormatMenu({
  disabled,
  getFormats,
  onClear,
}: ClearFormatMenuProps): ReactElement {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const isOpen = menu !== null;

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const close = (): void => setMenu(null);
    const closeOnScroll = (event: Event): void => {
      if (!menuRef.current?.contains(event.target as Node)) {
        close();
      }
    };
    const closeOutside = (event: PointerEvent): void => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
        close();
      }
    };
    // Opened by mouse, focus stays in the note, so listen on the whole page.
    const closeOnEscape = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        if (menuRef.current?.contains(document.activeElement)) {
          buttonRef.current?.focus();
        }
        close();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('scroll', closeOnScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('scroll', closeOnScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [isOpen]);

  const toggleMenu = (byKeyboard: boolean): void => {
    const button = buttonRef.current;
    if (isOpen || !button) {
      setMenu(null);
      return;
    }
    setMenu({ formats: getFormats(), position: placeMenu(button) });
    if (byKeyboard) {
      requestAnimationFrame(() => menuRef.current?.querySelector('button')?.focus());
    }
  };

  const choose = (format: ClearableFormat | 'all'): void => {
    setMenu(null);
    onClear(format);
  };

  const handleMenuKeys = (event: KeyboardEvent<HTMLElement>): void => {
    if (!isOpen) {
      return;
    }
    if (event.key === 'Tab') {
      setMenu(null);
      buttonRef.current?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const items = Array.from(menuRef.current?.querySelectorAll('button') ?? []);
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'ArrowDown' ? index + 1 : Math.max(index, 0) - 1;
      items.at(next % items.length)?.focus();
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="editor-tool-btn editor-tool-btn--clear"
        aria-label="Clear formatting"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => toggleMenu(e.detail === 0)}
        onKeyDown={handleMenuKeys}
      >
        Clear ▾
      </button>
      {menu &&
        createPortal(
          <div
            ref={menuRef}
            className="clear-menu"
            role="menu"
            aria-label="Remove formatting"
            tabIndex={-1}
            style={menu.position}
            onMouseDown={(e) => e.preventDefault()}
            onKeyDown={handleMenuKeys}
          >
            <p className="clear-menu-title">
              {menu.formats.length > 0 ? 'Remove' : 'No formatting here'}
            </p>
            {menu.formats.map((format) => (
              <button
                key={format}
                type="button"
                role="menuitem"
                className="clear-menu-item"
                onClick={() => choose(format)}
              >
                {FORMAT_LABELS[format]}
              </button>
            ))}
            {menu.formats.length > 0 && (
              <button
                type="button"
                role="menuitem"
                className="clear-menu-item clear-menu-item--all"
                onClick={() => choose('all')}
              >
                All formatting
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
