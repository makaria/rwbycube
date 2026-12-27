function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.trim())}`;
}

/**
 * Self-contained stylized RWBY Chibi-inspired character emblem/portrait cards
 * for testing 3x3 full-face image slicing out of the box.
 */
export const RWBY_CHIBI_FACE_ART = {
  ruby: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
      <defs>
        <radialGradient id="g" cx="50%" cy="45%" r="60%">
          <stop offset="0%" stop-color="#ef4444"/>
          <stop offset="100%" stop-color="#880000"/>
        </radialGradient>
      </defs>
      <rect width="300" height="300" fill="url(#g)"/>
      <circle cx="150" cy="145" r="96" fill="none" stroke="#1a1a1a" stroke-width="10"/>
      <path d="M150 65 C185 95 215 125 185 170 C165 200 135 200 115 170 C85 125 115 95 150 65Z" fill="#1a1a1a"/>
      <path d="M150 85 C175 110 192 132 172 162 C158 182 142 182 128 162 C108 132 125 110 150 85Z" fill="#f43f5e"/>
      <circle cx="132" cy="140" r="9" fill="#d1d5db"/>
      <circle cx="168" cy="140" r="9" fill="#d1d5db"/>
      <text x="150" y="270" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="26" fill="#fff">RUBY</text>
    </svg>
  `),
  weiss: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
      <rect width="300" height="300" fill="#f1f5f9"/>
      <circle cx="150" cy="140" r="95" fill="#e0f2fe" stroke="#38bdf8" stroke-width="8"/>
      <g stroke="#0284c7" stroke-width="8" stroke-linecap="round">
        <line x1="150" y1="62" x2="150" y2="218"/>
        <line x1="72" y1="140" x2="228" y2="140"/>
        <line x1="95" y1="85" x2="205" y2="195"/>
        <line x1="205" y1="85" x2="95" y2="195"/>
      </g>
      <circle cx="150" cy="140" r="22" fill="#fff" stroke="#0284c7" stroke-width="7"/>
      <text x="150" y="270" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="26" fill="#0f172a">WEISS</text>
    </svg>
  `),
  blake: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
      <rect width="300" height="300" fill="#141418"/>
      <circle cx="150" cy="140" r="94" fill="#23192d" stroke="#a855f7" stroke-width="8"/>
      <polygon points="95,95 120,58 138,98" fill="#141418" stroke="#e9d5ff" stroke-width="5"/>
      <polygon points="205,95 180,58 162,98" fill="#141418" stroke="#e9d5ff" stroke-width="5"/>
      <circle cx="150" cy="145" r="52" fill="#1f1f26" stroke="#c084fc" stroke-width="6"/>
      <ellipse cx="132" cy="142" rx="8" ry="12" fill="#facc15"/>
      <ellipse cx="168" cy="142" rx="8" ry="12" fill="#facc15"/>
      <text x="150" y="270" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="26" fill="#f3e8ff">BLAKE</text>
    </svg>
  `),
  yang: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
      <rect width="300" height="300" fill="#fbbf24"/>
      <circle cx="150" cy="140" r="95" fill="#fef3c7" stroke="#b45309" stroke-width="8"/>
      <path d="M150 62 C185 102 205 130 190 172 C178 205 122 205 110 172 C95 130 115 102 150 62Z" fill="#f97316"/>
      <path d="M150 96 C170 122 178 142 168 168 C160 185 140 185 132 168 C122 142 130 122 150 96Z" fill="#fde047"/>
      <text x="150" y="270" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="26" fill="#451a03">YANG</text>
    </svg>
  `),
  cinder: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
      <rect width="300" height="300" fill="#ea580c"/>
      <circle cx="150" cy="140" r="95" fill="#27272a" stroke="#fb923c" stroke-width="8"/>
      <path d="M150 68 L188 140 L150 212 L112 140 Z" fill="#f97316" stroke="#fde047" stroke-width="6"/>
      <circle cx="150" cy="140" r="18" fill="#fef08a"/>
      <text x="150" y="270" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="26" fill="#fff7ed">CINDER</text>
    </svg>
  `),
  ozpin: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
      <rect width="300" height="300" fill="#14532d"/>
      <circle cx="150" cy="140" r="92" fill="#052e16" stroke="#86efac" stroke-width="8" stroke-dasharray="18 10"/>
      <circle cx="150" cy="140" r="46" fill="none" stroke="#d1d5db" stroke-width="7"/>
      <line x1="150" y1="140" x2="150" y2="105" stroke="#d1d5db" stroke-width="7" stroke-linecap="round"/>
      <line x1="150" y1="140" x2="178" y2="156" stroke="#86efac" stroke-width="7" stroke-linecap="round"/>
      <text x="150" y="270" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="26" fill="#ecfdf5">OZPIN</text>
    </svg>
  `),
} as const;
