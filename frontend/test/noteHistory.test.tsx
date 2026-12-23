import { fireEvent, render, screen } from '@testing-library/react';
import { NoteHistoryDialog } from '../src/components/NoteHistoryDialog';
import { listNoteVersions } from '../src/services/notes';
import { countWords, diffWords } from '../src/utils/textDiff';

jest.mock('../src/services/notes', () => ({ listNoteVersions: jest.fn() }));
const mockList = jest.mocked(listNoteVersions);

describe('diffWords', () => {
  it('marks only the words that changed', () => {
    const parts = diffWords('buy milk and eggs today', 'buy bread and eggs');
    expect(parts).toEqual([
      { type: 'same', text: 'buy ' },
      { type: 'removed', text: 'milk' },
      { type: 'added', text: 'bread' },
      { type: 'same', text: ' and eggs' },
      { type: 'removed', text: ' today' },
    ]);
    expect(countWords(parts, 'removed')).toBe(2);
  });

  it('always adds up to both texts, also for very long ones', () => {
    const long = (word: string): string =>
      Array.from({ length: 3000 }, (_, i) => word + i).join(' ');
    for (const [before, after] of [
      ['', 'new'],
      ['a b c a b', 'b a c b'],
      [long('x'), long('y')],
    ]) {
      const parts = diffWords(before, after);
      const without = (type: string): string =>
        parts
          .filter((part) => part.type !== type)
          .map((part) => part.text)
          .join('');
      expect(without('added')).toBe(before);
      expect(without('removed')).toBe(after);
    }
  });
});

describe('NoteHistoryDialog', () => {
  const props = {
    noteId: 'n1',
    current: { title: 'Plan', content: '<p>new text</p>' },
    onRestore: jest.fn(),
    onClose: jest.fn(),
    onSessionExpired: jest.fn(),
  };

  beforeAll(() => {
    // jsdom has no modal dialogs
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function close() {
      this.open = false;
    };
  });

  it('shows what changed and restores the chosen version', async () => {
    try {
      const versions = [
        { id: 'v2', title: 'Plan', content: '<p>newer text</p>', savedAt: '2026-12-20T10:00:00Z' },
        { id: 'v1', title: 'First', content: '<p>old text</p>', savedAt: '2026-12-19T10:00:00Z' },
      ];
      mockList.mockResolvedValue(versions);
      render(<NoteHistoryDialog {...props} />);

      fireEvent.click(await screen.findByRole('button', { name: /First/ }));
      expect(screen.getByRole('region', { name: 'Changes' }).innerHTML).toContain('<del>old</del>');
      fireEvent.click(screen.getByRole('button', { name: 'Restore this version' }));
      expect(props.onRestore).toHaveBeenCalledWith(versions[1]);
    } catch (error: unknown) {
      throw new Error('Restore version test failed', { cause: error });
    }
  });

  it('explains an empty history', async () => {
    try {
      mockList.mockResolvedValue([]);
      render(<NoteHistoryDialog {...props} />);
      expect(await screen.findByText(/No earlier versions yet/)).toBeTruthy();
    } catch (error: unknown) {
      throw new Error('Empty history test failed', { cause: error });
    }
  });

  it('shows an error when loading fails', async () => {
    try {
      mockList.mockRejectedValue(new Error('offline'));
      render(<NoteHistoryDialog {...props} />);
      expect((await screen.findByRole('alert')).textContent).toContain(
        'Unable to load the history',
      );
    } catch (error: unknown) {
      throw new Error('History error test failed', { cause: error });
    }
  });
});
