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
    title: true, // /ufo-art/cover_title.jpg
    hangar: true, // /ufo-art/hangar_aguia.jpg
    bunker: true, // /ufo-art/briefing_bunker.jpg
  },
  endings: {
    truth: true, // /ufo-art/ending_truth.jpg
    silence: true, // /ufo-art/ending_silence.jpg
    defeat: true, // /ufo-art/ending_defeat.jpg
  },
  dossiers: {
    autopsy_gray: true, // /ufo-art/dossier_autopsy_gray.jpg
    alien_alloys: true, // /ufo-art/dossier_alien_alloys.jpg
    laser_aviation: true, // /ufo-art/dossier_laser_aviation.jpg
    plasma_weapons: true, // /ufo-art/dossier_plasma_weapons.jpg
    files_1962: true, // /ufo-art/dossier_files_1962.jpg
    signal_frequency: true, // /ufo-art/dossier_signal_frequency.jpg
  },
  craftables: {
    armor_alloy: true, // /ufo-art/item_armor_alloy.jpg
    plasma_rifle_craft: true, // /ufo-art/item_plasma_rifle_craft.jpg
    avalanche_missiles: true, // /ufo-art/item_avalanche_missiles.jpg
    air_laser: true, // /ufo-art/item_air_laser.jpg
    air_plasma: true, // /ufo-art/item_air_plasma.jpg
    air_armor: true, // /ufo-art/item_air_armor.jpg
  },
};
