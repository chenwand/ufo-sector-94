import React from 'react';

// UFO: SECTOR 94 — HUD icon kit (crisp vector glyphs, 24x24 grid, tinted via currentColor)
const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'square', strokeLinejoin: 'miter' };
const DARK = '#0b0f14';

const ICONS = {
  snap: (
    <>
      <circle cx="12" cy="12" r="7" {...S} />
      <path d="M12 2v5M12 17v5M2 12h5M17 12h5" {...S} />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    </>
  ),
  aimed: (
    <>
      <circle cx="12" cy="12" r="8" {...S} />
      <circle cx="12" cy="12" r="3.6" {...S} />
      <path d="M12 1v5M12 18v5M1 12h5M18 12h5" {...S} />
    </>
  ),
  auto: (
    <path
      d="M3.5 21V10l2.5-6 2.5 6v11zM9.5 21V10l2.5-6 2.5 6v11zM15.5 21V10l2.5-6 2.5 6v11z"
      fill="currentColor"
    />
  ),
  grenade: (
    <>
      <circle cx="12" cy="14.5" r="7.5" fill="currentColor" />
      <rect x="9.5" y="2.5" width="5" height="4.5" fill="currentColor" />
      <path d="M14.5 4.5h5l1.5 3" {...S} strokeWidth="1.6" />
      <path d="M7.5 12.5h9M7 16.5h10" stroke={DARK} strokeWidth="1.4" />
    </>
  ),
  kneel: (
    <>
      <circle cx="9" cy="5" r="2.8" fill="currentColor" />
      <path d="M6.5 9.5h6l3 4.5h5v3.5h-6.8l-2.4-3.2L10 21H4.5l1.8-8.5z" fill="currentColor" />
    </>
  ),
  medikit: (
    <>
      <rect x="2.5" y="6" width="19" height="14" fill="currentColor" />
      <path d="M8.5 6V3.5h7V6" {...S} />
      <path d="M10.2 9.5h3.6v3h3v3.6h-3v3h-3.6v-3h-3v-3.6h3z" fill={DARK} />
    </>
  ),
  flare: (
    <path
      d="M12 1.5c.8 4.2 6.5 6.2 6.5 12.5a6.5 6.5 0 0 1-13 0c0-3.2 1.8-4.8 3.2-7.2.9 1.8 1.6 2.4 2.6 2.4C11.8 7.2 12.4 5 12 1.5z"
      fill="currentColor"
    />
  ),
  reload: (
    <>
      <path d="M19.5 12A7.5 7.5 0 1 1 17 6.4" {...S} />
      <path d="M20 3v6h-6z" fill="currentColor" />
    </>
  ),
  reserve: (
    <>
      <path d="M12 2l8.5 3v6.5c0 5-3.7 8.8-8.5 10.5-4.8-1.7-8.5-5.5-8.5-10.5V5z" {...S} />
      <path d="M12 7v5.5l3.5 2" {...S} strokeWidth="1.8" />
    </>
  ),
  endturn: (
    <>
      <path d="M3 12h12M10 5.5l6.5 6.5-6.5 6.5" {...S} />
      <path d="M21 4v16" {...S} />
    </>
  ),
  next: <path d="M5 5l7 7-7 7M12 5l7 7-7 7" {...S} />,
  isotope: (
    <>
      <path d="M12 1.5l9 5.2v10.6L12 22.5l-9-5.2V6.7z" {...S} />
      <circle cx="12" cy="12" r="3" fill="currentColor" />
      <path d="M12 9V6M14.6 13.5l2.6 1.5M9.4 13.5L6.8 15" {...S} strokeWidth="1.5" />
    </>
  ),
  alloy: (
    <>
      <path d="M2.5 18.5L6 8.5h12l3.5 10z" fill="currentColor" />
      <path d="M8 12.5h8M6.5 15.5h11" stroke={DARK} strokeWidth="1.4" />
    </>
  ),
  funds: (
    <>
      <circle cx="12" cy="12" r="9.5" {...S} />
      <text x="12" y="17.2" textAnchor="middle" fontSize="14" fontWeight="bold" fill="currentColor" fontFamily="monospace">
        $
      </text>
    </>
  ),
  signal: (
    <>
      <circle cx="5.5" cy="18.5" r="2.4" fill="currentColor" />
      <path d="M5.5 11a7.5 7.5 0 0 1 7.5 7.5M5.5 4.5A14 14 0 0 1 19.5 18.5" {...S} />
    </>
  ),
  ufo: (
    <>
      <ellipse cx="12" cy="14.5" rx="10.5" ry="4" fill="currentColor" />
      <path d="M6.5 13.5a5.5 5.5 0 0 1 11 0z" {...S} strokeWidth="1.6" />
      <path d="M6 15.5h.1M12 16.7h.1M18 15.5h.1" stroke={DARK} strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  landed: (
    <>
      <ellipse cx="12" cy="11" rx="10.5" ry="3.6" fill="currentColor" />
      <path d="M7 10a5 5 0 0 1 10 0z" {...S} strokeWidth="1.6" />
      <path d="M6 14l-2 6M18 14l2 6M12 14.6V20" {...S} strokeWidth="1.8" />
    </>
  ),
  monolith: (
    <>
      <path d="M8 2.5h8l1.5 19h-11z" fill="currentColor" />
      <path d="M12 6v12M9.5 10h5M9.8 15h4.4" stroke={DARK} strokeWidth="1.3" />
    </>
  ),
  radar: (
    <>
      <circle cx="12" cy="12" r="9.5" {...S} strokeWidth="1.6" />
      <circle cx="12" cy="12" r="5" {...S} strokeWidth="1.4" />
      <path d="M12 12l7-6" {...S} strokeWidth="1.8" />
      <circle cx="16" cy="15.5" r="1.7" fill="currentColor" />
    </>
  ),
  lab: (
    <>
      <path d="M9 2.5h6M10 2.5v6.5l-5.5 9.5a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 9V2.5" {...S} strokeWidth="1.8" />
      <path d="M7.6 15.5h8.8l2 3.4a1 1 0 0 1-.9 1.6H6.5a1 1 0 0 1-.9-1.6z" fill="currentColor" />
    </>
  ),
  wrench: (
    <path
      d="M15 2.5a6 6 0 0 0-5.6 8.1L2.8 17.2a2.1 2.1 0 0 0 3 3l6.6-6.6A6 6 0 0 0 20.5 9l-3.6 3.6-3.2-.6-.6-3.2L16.7 5.2A6 6 0 0 0 15 2.5z"
      fill="currentColor"
    />
  ),
  helmet: (
    <>
      <path d="M3.5 16a8.5 8.5 0 0 1 17 0v3h-17z" fill="currentColor" />
      <rect x="7" y="12" width="10" height="3.6" fill={DARK} />
    </>
  ),
  hp: (
    <path
      d="M12 21.5S3 15.8 3 9.8a4.8 4.8 0 0 1 9-2.3 4.8 4.8 0 0 1 9 2.3c0 6-9 11.7-9 11.7z"
      fill="currentColor"
    />
  ),
  tu: <path d="M13.5 1.5L4.5 14h6.2l-1.4 8.5 9.2-13h-6.4z" fill="currentColor" />,
  skull: (
    <>
      <path
        d="M12 2.5a8.5 8.5 0 0 0-8.5 8.5c0 3 1.5 4.8 3.2 5.8V21h10.6v-4.2c1.7-1 3.2-2.8 3.2-5.8A8.5 8.5 0 0 0 12 2.5z"
        fill="currentColor"
      />
      <circle cx="8.6" cy="11.4" r="2.3" fill={DARK} />
      <circle cx="15.4" cy="11.4" r="2.3" fill={DARK} />
      <path d="M10.5 17v3M13.5 17v3" stroke={DARK} strokeWidth="1.3" />
    </>
  ),
  star: <path d="M12 2l2.9 6.4 7 .7-5.3 4.6 1.6 6.9L12 17l-6.2 3.6 1.6-6.9L2.1 9.1l7-.7z" fill="currentColor" />,
  plane: (
    <path
      d="M12 1.5l2.2 7.5 8.3 5.2v2.3L14 13.7v5l3.2 2.1v2L12 21.3 6.8 22.8v-2L10 18.7v-5L1.5 16.5v-2.3L9.8 9z"
      fill="currentColor"
    />
  ),
  dropship: (
    <>
      <rect x="4" y="10" width="16" height="7" fill="currentColor" />
      <path d="M2 9.5h20M12 5v4.5" {...S} strokeWidth="1.8" />
      <rect x="15" y="11.5" width="3" height="2.6" fill={DARK} />
      <path d="M6 19.5h12" {...S} strokeWidth="1.6" />
    </>
  ),
  alien: (
    <>
      <path d="M12 2.5c5.5 0 8 4.2 8 8.5 0 5-3.5 9-8 10.5C7.5 20 4 16 4 11c0-4.3 2.5-8.5 8-8.5z" fill="currentColor" />
      <ellipse cx="8.4" cy="11.2" rx="2.6" ry="1.6" transform="rotate(25 8.4 11.2)" fill={DARK} />
      <ellipse cx="15.6" cy="11.2" rx="2.6" ry="1.6" transform="rotate(-25 15.6 11.2)" fill={DARK} />
    </>
  ),
  fire: (
    <path
      d="M12 1.5c.8 4.2 6.5 6.2 6.5 12.5a6.5 6.5 0 0 1-13 0c0-3.2 1.8-4.8 3.2-7.2.9 1.8 1.6 2.4 2.6 2.4C11.8 7.2 12.4 5 12 1.5z"
      fill="currentColor"
    />
  ),
  cal: (
    <>
      <rect x="3" y="5" width="18" height="16" {...S} strokeWidth="1.8" />
      <path d="M3 10h18M8 2.5v5M16 2.5v5" {...S} strokeWidth="1.8" />
    </>
  ),
  menu: <path d="M3 6h18M3 12h18M3 18h18" {...S} />,
  music: (
    <>
      <path d="M9 17V5l11-2v12" {...S} strokeWidth="1.8" />
      <circle cx="6.5" cy="17.5" r="3" fill="currentColor" />
      <circle cx="17.5" cy="15.5" r="3" fill="currentColor" />
    </>
  ),
  sound: (
    <>
      <path d="M3 9.5h4l5-4.5v14l-5-4.5H3z" fill="currentColor" />
      <path d="M16 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" {...S} strokeWidth="1.6" />
    </>
  ),
  mute: (
    <>
      <path d="M3 9.5h4l5-4.5v14l-5-4.5H3z" fill="currentColor" />
      <path d="M16 9l5 6M21 9l-5 6" {...S} strokeWidth="1.8" />
    </>
  ),
};

export default function Icon({ name, size = 16, className = '', title }) {
  const body = ICONS[name];
  if (!body) return null;
  return (
    <svg
      className={`px-icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
      shapeRendering="crispEdges"
      style={{ flexShrink: 0 }}
    >
      {title ? <title>{title}</title> : null}
      {body}
    </svg>
  );
}
