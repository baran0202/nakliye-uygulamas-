import React from 'react';

interface KargaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

/**
 * KARGA VIP Obsidian & Champagne-Gold minimalist geometric raven crest.
 */
export const KargaLogo: React.FC<KargaLogoProps> = ({
  size = 'md',
  showWordmark = true,
  className = '',
}) => {
  const boxClass =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg'
      : size === 'lg'
      ? 'w-11 h-11 rounded-2xl'
      : 'w-8 h-8 rounded-xl';
  const svgClass = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-4.5 h-4.5';
  const textClass =
    size === 'sm'
      ? 'text-base tracking-[0.14em]'
      : size === 'lg'
      ? 'text-2xl tracking-[0.18em]'
      : 'text-lg sm:text-xl tracking-[0.16em]';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span
        className={`${boxClass} bg-gradient-to-br from-[#1B1B20] to-[#08080A] border border-[#D4AF37]/45 shadow-[0_2px_12px_rgba(212,175,55,0.18)] inline-flex items-center justify-center shrink-0`}
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={svgClass}
          aria-hidden="true"
        >
          {/* Minimalist geometric raven head & swept wing */}
          <path
            d="M4 21.5L13.5 8.5C15.1 6.3 17.8 5.5 20.5 6.3L28 8.6L22.2 11.4L24.5 14.5L17.2 15.8L25.5 24.5H17.8L12.6 18.6L8.2 24.5H4V21.5Z"
            fill="url(#kargaGold)"
          />
          <circle cx="18.6" cy="9.4" r="1.2" fill="#09090B" />
          <defs>
            <linearGradient
              id="kargaGold"
              x1="4"
              y1="6"
              x2="28"
              y2="25"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#F3DC86" />
              <stop offset="0.55" stopColor="#D4AF37" />
              <stop offset="1" stopColor="#A88220" />
            </linearGradient>
          </defs>
        </svg>
      </span>
      {showWordmark && (
        <span
          data-no-translate="true"
          className={`${textClass} font-extrabold uppercase text-[#F5F5F7] leading-none`}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          KARGA
        </span>
      )}
    </span>
  );
};
