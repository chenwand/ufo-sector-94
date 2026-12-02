// UFO: SECTOR 94 — Art Asset Manifest & Base-Path URL Helper
// Prevents 404 noise in browser console and ensures assets work on both localhost and GitHub Pages subpaths.

export function assetUrl(relPath) {
  const base =
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/';
  return `${base}${relPath.replace(/^\/+/, '')}`;
}

export const ART_MANIFEST = {
  falcao1: true, // /ufo-art/sprites/falcao1.png
  props: {
    tractor: true, // /ufo-art/sprites/prop_tractor.png
    car: true, // /ufo-art/sprites/prop_car.png
    lamp_post: true, // /ufo-art/sprites/prop_lamp_post.png
    crate: true, // /ufo-art/sprites/prop_crate.png
    ufo_console: true, // /ufo-art/sprites/prop_ufo_console.png
    monolith: true, // /ufo-art/sprites/prop_monolith.png
  },
  officers: {
    helena: true, // /ufo-art/officer_helena.jpg
    ferro: true, // /ufo-art/officer_ferro.jpg
    mercer: true, // /ufo-art/officer_mercer.jpg
  },
  covers: {
    title: false, // /ufo-art/cover_title.jpg (queued for next quota cycle)
    hangar: false, // /ufo-art/hangar_aguia.jpg (queued for next quota cycle)
    bunker: false, // /ufo-art/briefing_bunker.jpg (queued for next quota cycle)
  },
};
