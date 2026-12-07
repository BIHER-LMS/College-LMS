import React from 'react';

export type SharedStatusVariant = 'success' | 'warning' | 'error' | 'info' | 'neutral';

interface StatusBadgeProps {
  label: string;
  variant?: SharedStatusVariant;
  className?: string;
}

const VARIANT_CLASSES: Record<SharedStatusVariant, string> = {
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  error: 'bg-error-container text-on-error-container border-error/30',
  info: 'bg-primary-fixed text-on-primary-fixed-variant border-primary/20',
  neutral: 'bg-surface-container-low text-on-surface-variant border-outline-variant',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  variant = 'neutral',
  className = '',
}) => (
  <span
    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${VARIANT_CLASSES[variant]} ${className}`}
  >
    {label}
  </span>
);
