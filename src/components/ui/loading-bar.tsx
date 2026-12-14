// LoadingBar primitive: an indeterminate amber bar that sweeps across a
// subtle track. Styles live in `src/styles/tempo.css` (`.loading-bar-*`) and
// match the pre-JS boot splash in index.html. Announces itself as a
// progressbar with no value (indeterminate) for assistive tech.
import * as React from 'react';
import { cn } from '@/lib/utils';

export type LoadingBarProps = React.ComponentPropsWithoutRef<'div'> & {
  /** Accessible name for the progressbar. */
  label?: string;
};

export const LoadingBar = React.forwardRef<HTMLDivElement, LoadingBarProps>(
  ({ className, label = 'Loading', ...props }, ref) => (
    <div
      ref={ref}
      role="progressbar"
      aria-label={label}
      aria-busy="true"
      className={cn('loading-bar-track', className)}
      {...props}
    >
      <div className="loading-bar-fill" />
    </div>
  ),
);
LoadingBar.displayName = 'LoadingBar';
