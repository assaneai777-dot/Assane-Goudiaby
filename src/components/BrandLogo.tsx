import React from "react";

interface BrandLogoProps {
  size?: number;
  className?: string;
}

export const BrandLogoJ: React.FC<BrandLogoProps> = ({ size = 36, className = "" }) => {
  const gradId = React.useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0284c7" />
          <stop offset="55%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#06b6d4" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0f172a" />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="14"
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth="2.5"
      />
      <path
        d="M39 16v22c0 7.5-4.8 12-12 12-4.6 0-8.2-1.8-10.2-4.8l4.4-4.2c1.2 1.8 3.2 3 5.7 3 3.8 0 5.9-2.2 5.9-6.3V16h6.2z"
        fill={`url(#${gradId})`}
      />
      <circle cx="35.9" cy="16" r="2.5" fill="#38bdf8" />
    </svg>
  );
};
