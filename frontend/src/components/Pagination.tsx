import type { ReactElement } from 'react';

export interface PaginationProps {
  page: number;
  totalPages: number;
  disabled?: boolean;
  onPageChange: (nextPage: number) => void;
}

type PageItem = number | 'ellipsis-start' | 'ellipsis-end';

function getVisiblePages(page: number, totalPages: number): PageItem[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const items: PageItem[] = [1];
  const windowStart = Math.max(2, page - 1);
  const windowEnd = Math.min(totalPages - 1, page + 1);

  if (windowStart > 2) {
    items.push('ellipsis-start');
  }
  for (let p = windowStart; p <= windowEnd; p += 1) {
    items.push(p);
  }
  if (windowEnd < totalPages - 1) {
    items.push('ellipsis-end');
  }
  items.push(totalPages);
  return items;
}

export function Pagination({
  page,
  totalPages,
  disabled = false,
  onPageChange,
}: PaginationProps): ReactElement | null {
  if (totalPages <= 1) {
    return null;
  }

  const items = getVisiblePages(page, totalPages);

  return (
    <nav className="pagination" aria-label="Notes pagination">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={disabled || page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Previous
      </button>

      <ul className="pagination-pages">
        {items.map((item) =>
          typeof item === 'number' ? (
            <li key={item}>
              <button
                type="button"
                className={
                  item === page
                    ? 'btn btn-primary btn-sm pagination-page-btn'
                    : 'btn btn-secondary btn-sm pagination-page-btn'
                }
                disabled={disabled}
                aria-current={item === page ? 'page' : undefined}
                aria-label={`Page ${item}`}
                onClick={() => {
                  if (item !== page) {
                    onPageChange(item);
                  }
                }}
              >
                {item}
              </button>
            </li>
          ) : (
            <li key={item} className="pagination-ellipsis" aria-hidden="true">
              ...
            </li>
          ),
        )}
      </ul>

      <span className="pagination-summary">
        Page {page} of {totalPages}
      </span>

      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={disabled || page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
