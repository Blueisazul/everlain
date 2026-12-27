import React from 'react';

interface EverlainLogoProps {
  size?: number;
  className?: string;
  decorative?: boolean;
}

/**
 * Official Everlain brand mark derived from everlain-logo.png.
 * Resolves dynamically against Vite's BASE_URL so it works identically on `/`,
 * Tauri desktop (`tauri.localhost`), and subpath deployments (`/everlain/`).
 */
export const EverlainLogo: React.FC<EverlainLogoProps> = ({
  size = 20,
  className = '',
  decorative = false,
}) => {
  const baseUrl = import.meta.env?.BASE_URL ?? '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

  return (
    <img
      src={`${normalizedBase}everlain-logo.png`}
      alt={decorative ? '' : 'Everlain'}
      aria-hidden={decorative ? true : undefined}
      width={size}
      height={size}
      decoding="async"
      className={`shrink-0 rounded-xs object-contain ${className}`.trim()}
    />
  );
};
