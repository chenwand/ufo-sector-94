// UFO: SECTOR 94 — Pure Campaign State Engine & localStorage Persistence
import { INITIAL_SQUAD_TEMPLATES } from '../engine/constants.js';
import {
  SECTOR_ZONES,
  UFO_TYPES,
  RESEARCH_ITEMS,
  CRAFTABLES,
  DILEMMAS,
  RECRUIT_POOL,
} from './campaignData.js';

const SAVE_KEY = 'ufo_sector94_campaign_v1';

export function createNewCampaign(difficulty = 'classic') {
  const roster = INITIAL_SQUAD_TEMPLATES.map((tpl) => ({
    ...tpl,
    portraitId: tpl.id,
    armorUpgraded: false,
    status: 'ready', // 'ready' | 'wounded' | 'kia'
    woundedMissions: 0,
    missions: 0,
    kills: 0,
    activeInSquad: true,
  }));

  return {
    version: 1,
    difficulty, // 'classic' | 'tactical'
    day: 1,
    act: 1,
    signalMeter: 14, // 0..100 — reaches 100 = Quarantine Breached defeat!
    truthScore: 0,
    silenceScore: 0,
    missionsCompleted: 0,
    ending: null, // null | 'truth' | 'silence' | 'defeat_signal' | 'defeat_squad'
    resources: {
      isotope: 1,
      alloys: 2,
      funds: 220,
    },
    inventory: {
      armor_alloy: 0,
      plasma_rifle_craft: 0,
    },
    interceptor: {
      name: 'Águia-1',
      hp: 100,
      maxHp: 100,
      repairCycles: 0,
      primaryWeapon: 'stingray',
      secondaryWeapon: 'cannon20',
      armorUpgraded: false,
      kills: 0,
    },
    research: {
      activeId: 'autopsy_gray',
      progress: {}, // id -> points
      completed: [],
      unreadDossiers: [],
    },
    contacts: [
      {
        id: 'ufo_init_1',
        kind: 'aerial_ufo', // 'aerial_ufo' | 'crash_site' | 'landed_ufo' | 'final_bunker'
        ufoTypeId: 'scout',
        zoneId: 'farm_west',
        label: 'OVNI Batedor — Fazendas do Oeste',
        x: 26,
        y: 64,
        seed: 199401,
      },
    ],
    resolvedDilemmas: [],
    pendingDilemmaId: null,
    roster,
    memorial: [],
    recruitCursor: 0,
    hqLog: [
      'OUT 1994 — Divisão S-94 ativada. Contato aéreo hostil detectado sobre as Fazendas do Oeste!',
      'Dica: Despache o caça Águia-1 no Radar para interceptar o OVNI antes de enviar o esquadrão Falcão-1.',
    ],
  };
}

export function saveCampaign(state) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCampaign() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (raw) return JSON.parse(raw);
    }
  } catch {
    return null;
  }
  return null;
}

export function clearCampaign() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(SAVE_KEY);
    }
  } catch {
    // Ignore
  }
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function checkPendingDilemma(c) {
  if (c.pendingDilemmaId) return;
  for (const d of DILEMMAS) {
    if (c.resolvedDilemmas.includes(d.id)) continue;
    if (d.triggerMissionCount && c.missionsCompleted >= d.triggerMissionCount) {
      c.pendingDilemmaId = d.id;
      return;
    }
    if (d.triggerResearchId && c.research.completed.includes(d.triggerResearchId)) {
      c.pendingDilemmaId = d.id;
      return;
    }
  }
}

function advanceResearchPoints(c, amount = 1) {
  const rid = c.research.activeId;
  if (!rid || c.research.completed.includes(rid)) return;
  const spec = RESEARCH_ITEMS.find((r) => r.id === rid);
  if (!spec) return;

  c.research.progress[rid] = (c.research.progress[rid] || 0) + amount;
  if (c.research.progress[rid] >= spec.cost) {
    c.research.completed.push(rid);
    c.research.unreadDossiers.push(rid);
    c.research.activeId = null;
    c.hqLog.unshift(`🔬 PESQUISA CONCLUÍDA: ${spec.title}! Novo Dossiê Confidencial disponível no Laboratório.`);

    // Update campaign Act progression
    if (rid === 'autopsy_gray' && c.act < 2) {
      c.act = 2;
      c.hqLog.unshift('⚠ ATO II — COLHEITA SILENCIOSA: Sondas de Colheita invadem o espaço aéreo do Setor 94!');
    }
    if (rid === 'files_1962' && c.act < 3) {
      c.act = 3;
      c.hqLog.unshift('⚠ ATO III — O SINAL ENTERRADO: Segredos de 1962 vieram à tona. Transportes Pesados detectados!');
    }
    if (rid === 'signal_frequency') {
      // Unlock Final Assault mission on the Bunker of 1962!
      if (!c.contacts.some((ct) => ct.kind === 'final_bunker')) {
        c.contacts.push({
          id: 'final_bunker_1962',
          kind: 'final_bunker',
          ufoTypeId: 'heavy_transport',
          zoneId: 'old_bunker',
          label: 'OPERAÇÃO FINAL — BUNKER 1962 (CÂMARA DO SINAL)',
          x: 78,
          y: 70,
          seed: 196294,
        });
        c.hqLog.unshift('🚨 COORDENADAS DECODIFICADAS: Assalto Final ao Bunker 1962 liberado no Radar!');
      }
    }
  }
}

// Advance Radar by 1 cycle: repair Águia-1, heal infirmary, progress research, spawn new UFO contact
export function advanceRadarScan(prev) {
  const c = clone(prev);
  c.day += 1;

  // Recover Infirmary & Interceptor repairs
  if (c.interceptor.repairCycles > 0) {
    c.interceptor.repairCycles -= 1;
    if (c.interceptor.repairCycles === 0) {
      c.interceptor.hp = c.interceptor.maxHp;
      c.hqLog.unshift('✈️ Hangar: Caça Águia-1 100% reparado e pronto para decolagem!');
    }
  }

  for (const s of c.roster) {
    if (s.status === 'wounded') {
      s.woundedMissions = Math.max(0, s.woundedMissions - 1);
      if (s.woundedMissions === 0) {
        s.status = 'ready';
        c.hqLog.unshift(`🩺 Enfermaria: ${s.name} recebeu alta e voltou ao serviço ativo.`);
      }
    }
  }

  // Slight research progress & Signal pressure
  advanceResearchPoints(c, 1);
  c.signalMeter = Math.min(100, c.signalMeter + 4);

  // Spawn an aerial UFO if fewer than 2 non-final contacts exist (progressive ship variety!)
  const regularContacts = c.contacts.filter((ct) => ct.kind !== 'final_bunker');
  if (regularContacts.length < 2) {
    const roll = Math.random();
    let ufoTypeId = 'scout';
    if (c.act === 1) {
      // Act 1: introduce Medium Harvester (30%) from Day 2+ so player sees ship variety early!
      ufoTypeId = c.day >= 2 && roll < 0.3 ? 'harvester' : 'scout';
    } else if (c.act === 2) {
      // Act 2: 25% Scout, 50% Harvester, 25% Heavy Transport
      ufoTypeId = roll < 0.25 ? 'scout' : roll < 0.75 ? 'harvester' : 'heavy_transport';
    } else {
      // Act 3: 15% Scout, 35% Harvester, 50% Heavy Transport
      ufoTypeId = roll < 0.15 ? 'scout' : roll < 0.5 ? 'harvester' : 'heavy_transport';
    }
    const usedZoneIds = new Set(regularContacts.map((ct) => ct.zoneId));
    const allZones = SECTOR_ZONES.filter((z) => z.id !== 'old_bunker');
    const freshZones = allZones.filter((z) => !usedZoneIds.has(z.id));
    const zonePool = freshZones.length > 0 ? freshZones : allZones;
    const zone = zonePool[Math.floor(Math.random() * zonePool.length)];
    const ufoSpec = UFO_TYPES[ufoTypeId];
    c.contacts.push({
      id: `ufo_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      kind: 'aerial_ufo',
      ufoTypeId,
      zoneId: zone.id,
      label: `${ufoSpec.name} (${ufoSpec.sizeLabel}) — ${zone.name}`,
      x: Math.max(12, Math.min(88, zone.x + Math.floor(Math.random() * 10 - 5))),
      y: Math.max(14, Math.min(86, zone.y + Math.floor(Math.random() * 10 - 5))),
      seed: Date.now() % 999999,
    });
    c.hqLog.unshift(`📡 RADAR: ${ufoSpec.name} [${ufoSpec.sizeLabel}] detectado em ${zone.name}!`);
  }

  checkPendingDilemma(c);

  // Alien Retaliation: Base S-94 Invasion in Act 2+ when Signal pressure is high!
  if (
    c.act >= 2 &&
    c.signalMeter >= 55 &&
    !c.baseDefenseCompleted &&
    !c.contacts.some((ct) => ct.kind === 'base_defense') &&
    (c.signalMeter >= 75 || Math.random() < 0.45)
  ) {
    c.contacts.unshift({
      id: 'base_defense_s94',
      kind: 'base_defense',
      ufoTypeId: 'harvester',
      zoneId: 'base_s94',
      label: '🚨 ALERTA VERMELHO — INVASÃO DA BASE S-94!',
      x: 34,
      y: 42,
      seed: (Date.now() % 899999) + 10000,
    });
    c.hqLog.unshift(
      '🚨 INVASÃO DA BASE S-94! Forças alienígenas romperam o Hangar! Defenda a base imediatamente!'
    );
  }

  if (c.signalMeter >= 100 && !c.ending) {
    c.ending = 'defeat_signal';
  }
  c.hqLog = c.hqLog.slice(0, 20);
  saveCampaign(c);
  return c;
}

// Apply outcome of 1994 Air Interception mini-game (Águia-1 vs UFO)
export function applyInterceptionOutcome(prev, contactId, outcome) {
  const c = clone(prev);
  const contact = c.contacts.find((ct) => ct.id === contactId);
  if (!contact) return c;

  const ufo = UFO_TYPES[contact.ufoTypeId] || UFO_TYPES.scout;
  c.interceptor.hp = Math.max(0, Math.min(c.interceptor.maxHp, outcome.interceptorHp));

  if (c.interceptor.hp <= 0) {
    c.interceptor.hp = Math.round(c.interceptor.maxHp * 0.2);
    c.interceptor.repairCycles = 2;
    c.hqLog.unshift('🔥 Águia-1 sofreu avaria grave e fez pouso de emergência! Em reparo por 2 ciclos.');
  } else if (c.interceptor.hp < c.interceptor.maxHp * 0.7) {
    c.interceptor.repairCycles = 1;
  }

  if (outcome.result === 'shot_down') {
    contact.kind = 'crash_site';
    contact.label = `Queda: ${ufo.name}`;
    c.interceptor.kills += 1;
    c.signalMeter = Math.max(0, c.signalMeter - 4);
    c.hqLog.unshift(`💥 INTERCEPTAÇÃO BEM-SUCEDIDA! Águia-1 abateu ${ufo.name}! Local de queda marcado para o Falcão-1.`);
  } else {
    // Escaped or aborted -> UFO lands intact (harder tactical battle, +50% loot!)
    contact.kind = 'landed_ufo';
    contact.label = `OVNI Pousado: ${ufo.name}`;
    c.signalMeter = Math.min(100, c.signalMeter + Math.round(ufo.signalGainOnEscape / 2));
    c.hqLog.unshift(`⚠ ${ufo.name} escapou da interceptação e pousou intacto! Tripulação completa, mas +50% de saque.`);
  }

  if (c.signalMeter >= 100 && !c.ending) {
    c.ending = 'defeat_signal';
  }
  c.hqLog = c.hqLog.slice(0, 20);
  saveCampaign(c);
  return c;
}

// Apply Battlescape 2.5D HD-2D mission results back to persistent campaign!
export function applyBattleResult(prev, contact, battleResult) {
  const c = clone(prev);
  const ufo = UFO_TYPES[contact.ufoTypeId] || UFO_TYPES.scout;
  const isLanded = contact.kind === 'landed_ufo';
  const isFinal = contact.kind === 'final_bunker';

  // Remove completed contact
  c.contacts = c.contacts.filter((ct) => ct.id !== contact.id);

  // Sync soldier kills, promotions, wounds, and Classic permadeath!
  for (const sRes of battleResult.soldiers) {
    const member = c.roster.find((r) => r.id === sRes.id);
    if (!member) continue;
    member.missions += 1;
    member.kills += sRes.kills || 0;

    // Promotions!
    if (member.kills >= 6) member.rank = 'TEN';
    else if (member.kills >= 3 && member.rank === 'PVT') member.rank = 'CPL';
    else if (member.kills >= 4 && member.rank === 'CPL') member.rank = 'SGT';

    if (!sRes.alive) {
      if (c.difficulty === 'classic') {
        member.status = 'kia';
        member.activeInSquad = false;
        c.memorial.push({
          name: member.name,
          rank: member.rank,
          kills: member.kills,
          day: c.day,
          mission: contact.label,
        });
      } else {
        // Tactical mode: severe wound instead of permadeath
        member.status = 'wounded';
        member.woundedMissions = 2;
      }
    } else if (sRes.hp < member.maxHp * 0.65) {
      member.status = 'wounded';
      member.woundedMissions = 1;
    }
  }

  // Auto-fill active squad slots from ready reserves
  const activeReady = c.roster.filter((r) => r.activeInSquad && r.status === 'ready');
  if (activeReady.length < 4) {
    for (const r of c.roster) {
      if (r.status === 'ready' && !r.activeInSquad && activeReady.length < 4) {
        r.activeInSquad = true;
        activeReady.push(r);
      }
    }
  }

  const isBaseDefense = contact.kind === 'base_defense';

  if (battleResult.victory) {
    c.missionsCompleted += 1;
    const lootMult = isBaseDefense ? 1.8 : isLanded ? 1.5 : 1.0;
    const isoGain = Math.round(ufo.lootIsotope * lootMult);
    const alloyGain = Math.round(ufo.lootAlloys * lootMult);
    const fundGain = Math.round(ufo.lootFunds * lootMult);

    c.resources.isotope += isoGain;
    c.resources.alloys += alloyGain;
    c.resources.funds += fundGain;
    c.signalMeter = Math.max(0, c.signalMeter - (isBaseDefense ? 24 : isLanded ? 10 : 7));

    if (isBaseDefense) {
      c.baseDefenseCompleted = true;
      c.hqLog.unshift(
        `🛡️ BASE S-94 DEFESA VITORIOSA! Invasores repelidos (-24% Sinal, +$${fundGain}, +${alloyGain} Ligas)!`
      );
    } else {
      c.hqLog.unshift(
        `🏆 VITÓRIA em ${contact.label}! Recuperado: +${isoGain} Isótopo-115, +${alloyGain} Ligas, +$${fundGain}.`
      );
    }

    advanceResearchPoints(c, 1);

    if (isFinal) {
      c.ending = c.truthScore >= c.silenceScore ? 'truth' : 'silence';
    }
  } else {
    if (isBaseDefense) {
      c.ending = 'defeat_signal';
      c.hqLog.unshift('💀 A BASE S-94 CAIU! Invasão alienígena destruiu o Quartel-General.');
    } else {
      c.signalMeter = Math.min(100, c.signalMeter + 18);
      c.hqLog.unshift(`💀 DERROTA em ${contact.label}! Medidor do Sinal disparou (+18%).`);
    }
  }

  // Check defeat conditions
  const aliveTotal = c.roster.filter((r) => r.status !== 'kia').length;
  if (!c.ending) {
    if (c.signalMeter >= 100) c.ending = 'defeat_signal';
    else if (aliveTotal === 0 && c.resources.funds < 120) c.ending = 'defeat_squad';
  }

  checkPendingDilemma(c);
  c.hqLog = c.hqLog.slice(0, 20);
  saveCampaign(c);
  return c;
}

export function setActiveResearch(prev, researchId) {
  const c = clone(prev);
  const spec = RESEARCH_ITEMS.find((r) => r.id === researchId);
  if (!spec || c.research.completed.includes(researchId)) return c;
  const prereqsOk = spec.prereq.every((p) => c.research.completed.includes(p));
  if (!prereqsOk) return c;
  c.research.activeId = researchId;
  c.hqLog.unshift(`🔬 Dra. Helena iniciou pesquisa: ${spec.title}.`);
  saveCampaign(c);
  return c;
}

export function markDossierRead(prev, researchId) {
  const c = clone(prev);
  c.research.unreadDossiers = c.research.unreadDossiers.filter((id) => id !== researchId);
  saveCampaign(c);
  return c;
}

export function craftItem(prev, craftId) {
  const c = clone(prev);
  const item = CRAFTABLES.find((x) => x.id === craftId);
  if (!item) return c;
  if (item.reqResearch && !c.research.completed.includes(item.reqResearch)) return c;
  if (
    c.resources.isotope < item.cost.isotope ||
    c.resources.alloys < item.cost.alloys ||
    c.resources.funds < item.cost.funds
  ) {
    return c;
  }

  c.resources.isotope -= item.cost.isotope;
  c.resources.alloys -= item.cost.alloys;
  c.resources.funds -= item.cost.funds;

  if (item.category === 'interceptor') {
    if (item.slot === 'primary') c.interceptor.primaryWeapon = item.weaponId;
    if (item.slot === 'secondary') c.interceptor.secondaryWeapon = item.weaponId;
    if (item.hullBonus && !c.interceptor.armorUpgraded) {
      c.interceptor.armorUpgraded = true;
      c.interceptor.maxHp += item.hullBonus;
      c.interceptor.hp += item.hullBonus;
    }
    c.hqLog.unshift(`🔧 Hangar: ${item.name} instalado no caça Águia-1!`);
  } else {
    c.inventory[item.id] = (c.inventory[item.id] || 0) + 1;
    c.hqLog.unshift(`🔧 Oficina: ${item.name} fabricado! Equipe no Quartel.`);
  }

  saveCampaign(c);
  return c;
}

export function equipSoldierUpgrade(prev, soldierId, upgradeType) {
  const c = clone(prev);
  const sol = c.roster.find((r) => r.id === soldierId && r.status !== 'kia');
  if (!sol) return c;

  if (upgradeType === 'armor_alloy' && !sol.armorUpgraded && !sol.chitinUpgraded && (c.inventory.armor_alloy || 0) > 0) {
    c.inventory.armor_alloy -= 1;
    sol.armorUpgraded = true;
    sol.maxHp += 25;
    c.hqLog.unshift(`🛡️ ${sol.name} equipou Colete de Liga Alienígena (+25 HP)!`);
  } else if (upgradeType === 'armor_chitin' && !sol.chitinUpgraded && (c.inventory.armor_chitin || 0) > 0) {
    c.inventory.armor_chitin -= 1;
    const hpGain = sol.armorUpgraded ? 20 : 45;
    sol.armorUpgraded = true;
    sol.chitinUpgraded = true;
    sol.maxHp += hpGain;
    c.hqLog.unshift(`🪲 ${sol.name} equipou Armadura de Quitina Carmesim (+${hpGain} HP)!`);
  } else if (
    upgradeType === 'plasma_rifle_craft' &&
    sol.weaponId !== 'plasma_rifle' &&
    (c.inventory.plasma_rifle_craft || 0) > 0
  ) {
    c.inventory.plasma_rifle_craft -= 1;
    sol.weaponId = 'plasma_rifle';
    c.hqLog.unshift(`⚡ ${sol.name} equipado com Rifle de Plasma S-94!`);
  }

  saveCampaign(c);
  return c;
}

export function toggleSoldierActive(prev, soldierId) {
  const c = clone(prev);
  const sol = c.roster.find((r) => r.id === soldierId && r.status === 'ready');
  if (!sol) return c;
  const activeCount = c.roster.filter((r) => r.activeInSquad && r.status === 'ready').length;
  if (sol.activeInSquad && activeCount <= 1) return c;
  if (!sol.activeInSquad && activeCount >= 4) return c;
  sol.activeInSquad = !sol.activeInSquad;
  saveCampaign(c);
  return c;
}

export function recruitSoldier(prev) {
  const c = clone(prev);
  if (c.resources.funds < 120) return c;
  const tpl = RECRUIT_POOL[c.recruitCursor % RECRUIT_POOL.length];
  c.recruitCursor += 1;
  c.resources.funds -= 120;
  const newId = `rec_${Date.now()}`;
  const readyActive = c.roster.filter((r) => r.activeInSquad && r.status === 'ready').length;

  c.roster.push({
    id: newId,
    portraitId: tpl.portraitId,
    name: tpl.name,
    rank: 'PVT',
    role: tpl.role,
    maxHp: 56,
    maxTu: 60,
    accuracy: 65,
    reactions: 52,
    weaponId: 'rifle',
    grenades: 2,
    medikits: tpl.role.includes('Médico') ? 2 : 0,
    flares: 2,
    suitColor: tpl.suitColor,
    visorColor: tpl.visorColor,
    armorUpgraded: false,
    status: 'ready',
    woundedMissions: 0,
    missions: 0,
    kills: 0,
    activeInSquad: readyActive < 4,
  });
  c.hqLog.unshift(`🪖 Quartel: ${tpl.name} (${tpl.role}) recrutado para a Divisão S-94!`);
  saveCampaign(c);
  return c;
}

export function resolveDilemma(prev, dilemmaId, choiceId) {
  const c = clone(prev);
  const dil = DILEMMAS.find((d) => d.id === dilemmaId);
  const ch = dil?.choices.find((x) => x.id === choiceId);
  if (!dil || !ch) return c;

  const eff = ch.apply || {};
  if (eff.signalDelta) c.signalMeter = Math.max(0, Math.min(100, c.signalMeter + eff.signalDelta));
  if (eff.fundsDelta) c.resources.funds += eff.fundsDelta;
  if (eff.isotopeDelta) c.resources.isotope += eff.isotopeDelta;
  if (eff.alloysDelta) c.resources.alloys += eff.alloysDelta;
  if (eff.truthDelta) c.truthScore += eff.truthDelta;
  if (eff.silenceDelta) c.silenceScore += eff.silenceDelta;
  if (eff.researchBoost) advanceResearchPoints(c, eff.researchBoost);

  c.resolvedDilemmas.push(dilemmaId);
  c.pendingDilemmaId = null;
  c.hqLog.unshift(`📂 DECISÃO TOMADA: "${ch.label}" (${ch.effectText})`);
  saveCampaign(c);
  return c;
}
