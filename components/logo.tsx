export function Logo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#143d2c" />
      <path
        d="M32 12 50 19.2V34c0 10.2-11.2 17.4-18 21-6.8-3.6-18-10.8-18-21V19.2L32 12z"
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
      />
      <path d="M32 24.5v14M25 31.5h14" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}
