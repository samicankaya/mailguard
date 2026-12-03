/**
 * MailGuard mark: an envelope whose flap is a check mark, with the long arm
 * running out past the top-right corner. Drawn in currentColor so it follows
 * the text colour in light and dark mode. Decorative next to the "mailguard"
 * wordmark, so it's hidden from screen readers.
 */
export function LogoMark({ height = 20 }: { height?: number }) {
  return (
    <svg
      viewBox="0.5 5 31.5 24"
      height={height}
      width={(height * 31.5) / 24}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M2 9h24v16H2z" />
      <path d="M2 9l8 8 20.5-10.25" />
    </svg>
  );
}
