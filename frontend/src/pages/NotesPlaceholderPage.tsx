import type { ReactElement } from 'react';

export function NotesPlaceholderPage(): ReactElement {
  return (
    <section className="card card--taped card--tilted">
      <h1 className="card-title">Notes</h1>
      <p className="card-subtitle">Your notes will appear here.</p>
    </section>
  );
}
