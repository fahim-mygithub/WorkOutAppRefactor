// The small entry button for the load calculator, used in the list view header
// and the card-mode header.
import { Calculator } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';

export function LoadCalculatorButton({
  exerciseTitle,
  onClick,
  size = 'sm',
  variant = 'ghost',
}: {
  exerciseTitle: string;
  onClick: () => void;
  size?: 'sm' | 'md';
  variant?: 'ghost' | 'secondary';
}) {
  return (
    <IconButton variant={variant} size={size} aria-label={`Loading for ${exerciseTitle}`} onClick={onClick}>
      <Calculator size={size === 'sm' ? 15 : 18} />
    </IconButton>
  );
}
