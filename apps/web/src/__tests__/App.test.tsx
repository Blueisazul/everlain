import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App';

vi.stubGlobal(
  'fetch',
  vi.fn(async () => ({
    ok: false,
    status: 503,
    json: async () => ({ authenticated: false, user: null, session: null }),
  }))
);

describe('Everlain App — MVP UI flows', () => {
  it('renders workspace, creates a note with optional comment in parentheses, and supports contextual search', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByText('General').length).toBeGreaterThan(0);
    });

    const contentInput = screen.getByLabelText('Contenido de nueva nota');
    const commentInput = screen.getByLabelText('Comentario opcional de nueva nota');

    fireEvent.change(contentInput, { target: { value: 'alina.01 blue' } });
    fireEvent.change(commentInput, { target: { value: 'paleta primaria' } });
    fireEvent.submit(contentInput.closest('form')!);

    await waitFor(() => {
      expect(screen.getByText('alina.01 blue')).toBeInTheDocument();
      expect(screen.getByText('(paleta primaria)')).toBeInTheDocument();
    });

    // Contextual search filters the note
    const contextSearch = screen.getByLabelText('Búsqueda contextual');
    fireEvent.change(contextSearch, { target: { value: 'inexistente' } });
    await waitFor(() => {
      expect(screen.queryByText('alina.01 blue')).not.toBeInTheDocument();
    });

    fireEvent.change(contextSearch, { target: { value: '' } });
    await waitFor(() => {
      expect(screen.getByText('alina.01 blue')).toBeInTheDocument();
    });
  });
});
