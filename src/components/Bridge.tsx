export default function Bridge({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 18h20M4 18V5m16 13V5M4 8c4 8 12 8 16 0M8 13v5m4-3v3m4-5v5M2 8h2m16 0h2" />
    </svg>
  );
}
