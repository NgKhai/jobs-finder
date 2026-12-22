import type { ComponentProps } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
const styles = cva(
  'inline-flex justify-center items-center gap-2 rounded-lg text-sm font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-ink text-surface hover:opacity-85',
        outline: 'border border-line bg-surface hover:bg-muted',
        ghost: 'hover:bg-muted',
      },
      size: { default: 'h-9 px-3', icon: 'size-9' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);
export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<'button'> & VariantProps<typeof styles> & { asChild?: boolean }) {
  const Element = asChild ? Slot : 'button';
  return (
    <Element
      data-slot="button"
      className={twMerge(clsx(styles({ variant, size }), className))}
      {...props}
    />
  );
}
