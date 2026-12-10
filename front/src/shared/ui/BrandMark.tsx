/** Isotipo de Nodo Propiedades: casa con el nodo (arena) en la puerta. */
export function BrandMark({ className = 'shell__logo' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="currentColor" opacity="0.14" />
      <path d="M8 24V14.5L16 8l8 6.5V24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="16" cy="18" r="2.6" fill="var(--np-accent)" />
      <path d="M16 20.6V24" stroke="var(--np-accent)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
