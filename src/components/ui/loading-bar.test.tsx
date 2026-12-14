import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LoadingBar } from './loading-bar';

describe('LoadingBar', () => {
  it('renders an indeterminate progressbar with a default label', () => {
    render(<LoadingBar />);
    const bar = screen.getByRole('progressbar', { name: 'Loading' });
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(bar).toHaveClass('loading-bar-track');
  });

  it('accepts a custom label and className', () => {
    render(<LoadingBar label="Loading workout" className="w-40" />);
    expect(screen.getByRole('progressbar', { name: 'Loading workout' })).toHaveClass('w-40');
  });
});
