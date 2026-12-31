'use client';
import React from 'react';

interface WebIconProps {
  size?: number;
  className?: string;
}

/**
 * Local Web Hub icon (clean globe + magnifying lens silhouette).
 * Swap-in slot for Iconsax Free (Rounded) "global-search" SVG exported from your Iconsax account.
 * Keep proprietary attribution in NOTICE if replacing with official Iconsax Free paths (never Pro icons).
 */
export function LocalWebHubIcon({ size = 15, className }: WebIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M20.5 11.5A8.5 8.5 0 1 0 11.5 20.5" />
      <path d="M3.2 11.5H13" />
      <path d="M11.5 3c-2.6 2.5-3.4 5.5-3.4 8.5s.8 6 3.4 8.5" />
      <circle cx="17.5" cy="17.5" r="2.8" />
      <path d="m19.6 19.6 1.6 1.6" />
    </svg>
  );
}

/**
 * Cloud Native Search icon (cloud + connected bottom node silhouette).
 * Swap-in slot for Iconsax Free (Rounded) "cloud-connection" SVG exported from your Iconsax account.
 * Keep proprietary attribution in NOTICE if replacing with official Iconsax Free paths (never Pro icons).
 */
export function CloudSearchIcon({ size = 15, className }: WebIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M7.2 15.6h9.2a3.8 3.8 0 0 0 .5-7.57A5.4 5.4 0 0 0 6.5 9a3.3 3.3 0 0 0 .7 6.6Z" />
      <path d="M12 15.6v2.7" />
      <circle cx="12" cy="19.6" r="1.4" />
      <path d="M6.6 19.6h4" />
      <path d="M13.4 19.6h4" />
    </svg>
  );
}
