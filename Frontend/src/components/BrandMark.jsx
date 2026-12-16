export default function BrandMark({ size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="28" height="28" rx="7" fill="var(--accent)" />
      <path
        d="M14 6.5L20.5 10.25V17.75L14 21.5L7.5 17.75V10.25L14 6.5Z"
        stroke="var(--accent-on)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M14 14L20.5 10.25M14 14V21.5M14 14L7.5 10.25"
        stroke="var(--accent-on)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}
