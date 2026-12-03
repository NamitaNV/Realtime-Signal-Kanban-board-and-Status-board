export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg
      className="logo-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <rect x="7" y="8" width="5" height="16" rx="2.5" fill="white" fillOpacity="0.94" />
      <rect x="14" y="8" width="5" height="10" rx="2.5" fill="white" fillOpacity="0.62" />
      <rect x="21" y="8" width="5" height="13" rx="2.5" fill="white" fillOpacity="0.82" />
    </svg>
  )
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`logo ${compact ? 'logo-compact' : ''}`.trim()}>
      <LogoMark />
      {!compact && (
        <span className="logo-word">
          Flow<span>board</span>
        </span>
      )}
    </span>
  )
}
