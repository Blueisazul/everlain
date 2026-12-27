import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EverlainLogo } from '../components/EverlainLogo';

describe('Everlain Brand Identity (Etapa 5)', () => {
  it('renders official everlain-logo.png asset with accessible attributes', () => {
    render(<EverlainLogo size={32} />);
    const img = screen.getByRole('img', { name: 'Everlain' });
    expect(img.getAttribute('src')).toContain('everlain-logo.png');
    expect(img.getAttribute('width')).toBe('32');
    expect(img.getAttribute('height')).toBe('32');
  });

  it('supports decorative mode without redundant screen-reader text', () => {
    const { container } = render(<EverlainLogo size={20} decorative />);
    const img = container.querySelector('img');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('aria-hidden')).toBe('true');
  });
});
