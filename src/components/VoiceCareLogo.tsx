import React from 'react';

interface VoiceCareLogoProps {
  size?: number;
  className?: string;
}

/**
 * Unique VoiceCare mark combining a microphone, healthcare cross symbol, and sound waves.
 */
export const VoiceCareLogo: React.FC<VoiceCareLogoProps> = ({ size = 40, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="64" height="64" rx="16" fill="#0D9488" />
    <path
      d="M15.5 24.5C13 29 13 35 15.5 39.5"
      stroke="#CCFBF1"
      strokeWidth="2.6"
      strokeLinecap="round"
    />
    <path
      d="M48.5 24.5C51 29 51 35 48.5 39.5"
      stroke="#CCFBF1"
      strokeWidth="2.6"
      strokeLinecap="round"
    />
    <path
      d="M10.5 20.5C7 27.5 7 36.5 10.5 43.5"
      stroke="#5EEAD4"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M53.5 20.5C57 27.5 57 36.5 53.5 43.5"
      stroke="#5EEAD4"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <rect x="24" y="13.5" width="16" height="25.5" rx="8" fill="#FFFFFF" />
    <rect x="30.25" y="20.5" width="3.5" height="11.5" rx="1" fill="#0D9488" />
    <rect x="26.25" y="24.5" width="11.5" height="3.5" rx="1" fill="#0D9488" />
    <path
      d="M19.5 31.5C19.5 38.4 25.1 44 32 44C38.9 44 44.5 38.4 44.5 31.5"
      stroke="#FFFFFF"
      strokeWidth="3"
      strokeLinecap="round"
    />
    <line x1="32" y1="44" x2="32" y2="50.5" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
    <line x1="25.5" y1="50.5" x2="38.5" y2="50.5" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
  </svg>
);
