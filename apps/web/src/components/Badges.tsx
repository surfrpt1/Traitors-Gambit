interface BadgeProps {
  className?: string;
  title?: string;
}

/** Amber eye badge marking one of your own secret sleepers. */
export function SpyBadge({ className = 'h-4 w-4', title }: BadgeProps) {
  return (
    <span
      className={`flex items-center justify-center rounded-full bg-ember text-obsidian shadow ${className}`}
      title={title}
    >
      <svg viewBox="0 0 16 16" className="h-[68%] w-[68%]" fill="none" aria-hidden="true">
        <path
          d="M1.5 8S4 3.6 8 3.6 14.5 8 14.5 8 12 12.4 8 12.4 1.5 8 1.5 8z"
          stroke="currentColor"
          strokeWidth="1.3"
        />
        <circle cx="8" cy="8" r="1.6" fill="currentColor" />
      </svg>
    </span>
  );
}

/** Crimson emblem marking a publicly revealed traitor. */
export function TraitorBadge({ className = 'h-4 w-4', title }: BadgeProps) {
  return (
    <span
      className={`flex items-center justify-center rounded-full bg-blood/90 text-obsidian shadow ${className}`}
      title={title}
    >
      <svg viewBox="0 0 16 16" className="h-[68%] w-[68%]" fill="none" aria-hidden="true">
        <path
          d="M8 2.2l1.9 5.9L8 13.8 6.1 8.1z M4 5.2l3.2 2.4M12 5.2L8.8 7.6"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}