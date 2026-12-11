export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="28" height="28" rx="6" fill="#3B82F6" />
        <path
          d="M8.5 9.5H19.5M8.5 14H15.5M8.5 18.5H13"
          stroke="white"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="19" cy="18.5" r="2.2" fill="white" />
      </svg>
      <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
        CLIENTFLOW AI
      </span>
    </span>
  );
}
