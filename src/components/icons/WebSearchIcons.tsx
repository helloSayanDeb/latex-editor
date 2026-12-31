'use client';
import React from 'react';

interface WebIconProps {
  size?: number;
  className?: string;
}

/**
 * Local Web Hub icon (globe + magnifying lens silhouette).
 * Intended swap-in slot for Iconsax Free (Rounded) "global-search" SVG exported from your Iconsax account.
 * Keep proprietary attribution in NOTICE if replacing with official Iconsax Free paths (never Pro icons).
 */
export function LocalWebHubIcon({ size = 16, className }: WebIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 1 0-9 9" />
      <path d="M8.5 3.6c-1.8 2.4-2.8 5.4-2.8 8.4s1 6 2.8 8.4" />
      <path d="M15.5 3.6c1.2 1.6 2 3.5 2.4 5.5" />
      <path d="M3.6 9h16.8" />
      <path d="M3.6 15H12" />
      <circle cx="17.8" cy="17.8" r="2.9" />
      <path d="m20 20 1.4 1.4" />
    </svg>
  );
}

/**
 * Cloud Native Search icon (cloud + connected bottom node silhouette).
 * Intended swap-in slot for Iconsax Free (Rounded) "cloud-connection" SVG exported from your Iconsax account.
 * Keep proprietary attribution in NOTICE if replacing with official Iconsax Free paths (never Pro icons).
 */
export function CloudSearchIcon({ size = 16, className }: WebIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M7.2 15.8h9.2a3.8 3.8 0 0 0 .5-7.57A5.4 5.4 0 0 0 6.5 9.2a3.3 3.3 0 0 0 .7 6.6Z" />
      <path d="M12 15.8v2.6" />
      <circle cx="12" cy="19.6" r="1.4" />
      <path d="M6.8 19.6h3.8" />
      <path d="M13.4 19.6h3.8" />
    </svg>
  );
}
