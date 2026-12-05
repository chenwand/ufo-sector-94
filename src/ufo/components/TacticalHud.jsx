import React, { useState } from 'react';
import Icon from './Icon';
import { assetUrl } from '../renderer/artManifest';
import './UiKit.css';
import {
  WEAPONS,
  TU_COSTS,
  GRENADE_SPEC,
  FLARE_SPEC,
  SMOKE_SPEC,
  STUN_SPEC,
  LOOT_TU_COST,
  getShotTuCost,
} from '../engine/constants';

export default function TacticalHud({
  hud,
  selectedId,
  actionMode,
  phase,
  reservedVal,
  logs,
  combatMode = 'turns',
  onSelectSoldier,
  onSetActionMode,
  onReload,
  onToggleKneel,
  onCycleReserve,
  onPickupLoot,
  onNextSoldier,
  onEndTurn,
}) {
  const isRealtime = combatMode === 'realtime';
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const sel = hud?.selected;
  const selWeapon = sel ? WEAPONS[sel.weaponId] : null;
  const recentLogs = (logs || []).slice(0, 3);

  const pickMode = (mode) => {
    onSetActionMode(actionMode === mode ? 'move' : mode);
    setMobileExpanded(false);
  };

  return (
    <>
      {/* Subtle floating combat event feed (replaces bulky permanent log box!) */}
      {recentLogs.length > 0 && (
        <div className="floating-toast-feed" aria-live="polite">
          {recentLogs.map((entry, idx) => (
            <div
              key={entry.id}
              className={`toast-line ${entry.type}`}
              style={{ opacity: idx === 0 ? 0.96 : idx === 1 ? 0.72 : 0.48 }}
            >
              {entry.text}
            </div>
          ))}
        </div>
      )}

      <footer className={`ufo-hud modern-hud ${mobileExpanded ? 'mobile-open' : 'mobile-compact'}`}>
        {/* Mobile / iPhone 1-Row Quick Action Dock */}
        {sel && selWeapon && (
          <div className="mobile-quick-bar">
            <button
              className="mq-sol-btn"
              onClick={onNextSoldier}
              disabled={phase !== 'player'}
              title="Trocar soldado"
            >
              <img src={assetUrl(`ufo-art/${sel.portraitId || sel.id}.jpg`)} alt={sel.name} />
              <div className="mq-bars">
                <span>{sel.name.split(' ')[1] || sel.name}</span>
                <small>
                  {sel.hp} HP · {sel.tu} TU · 🧠{sel.morale ?? 100}
                </small>
              </div>
            </button>

            <button
              className={`act-tile fire mq-btn ${actionMode === 'snap' ? 'selected' : ''}`}
              disabled={
                phase !== 'player' ||
                sel.tu < getShotTuCost(sel, 'snap') ||
                (!selWeapon.infiniteAmmo && sel.ammo <= 0)
              }
              onClick={() => onSetActionMode(actionMode === 'snap' ? 'move' : 'snap')}
            >
              <Icon name="snap" size={17} />
              <span>Snap</span>
            </button>

            <button
              className={`act-tile fire mq-btn ${actionMode === 'aimed' ? 'selected' : ''}`}
              disabled={
                phase !== 'player' ||
                sel.tu < getShotTuCost(sel, 'aimed') ||
                (!selWeapon.infiniteAmmo && sel.ammo <= 0)
              }
              onClick={() => onSetActionMode(actionMode === 'aimed' ? 'move' : 'aimed')}
            >
              <Icon name="aimed" size={17} />
              <span>Mira</span>
            </button>

            <button
              className={`act-tile explosive mq-btn ${actionMode === 'grenade' ? 'selected' : ''}`}
              disabled={phase !== 'player' || sel.grenades <= 0 || sel.tu < GRENADE_SPEC.tuCost}
              onClick={() => onSetActionMode(actionMode === 'grenade' ? 'move' : 'grenade')}
            >
              <Icon name="grenade" size={17} />
              <span>{sel.grenades}</span>
            </button>

            {!isRealtime && (
              <button
                className="act-tile end-turn mq-btn"
                disabled={phase !== 'player'}
                onClick={onEndTurn}
              >
                <Icon name="endturn" size={17} />
                <span>Fim</span>
              </button>
            )}

            <button
              className="act-tile mq-btn"
              onClick={() => setMobileExpanded((v) => !v)}
              title="Mais ações"
            >
              <span>{mobileExpanded ? '▼' : '▲'}</span>
            </button>
          </div>
        )}

        {/* ISLAND 1: SQUAD & ACTIVE SOLDIER */}
        <div className="hud-island hud-squad-island">
          <div className="squad-strip">
            {hud?.xcom?.map((s, idx) => (
              <button
                key={s.id}
                className={`sq-chip ${s.id === selectedId ? 'active' : ''} ${!s.alive ? 'dead' : ''}`}
                onClick={() => s.alive && onSelectSoldier(s.id, true)}
                disabled={!s.alive}
                title={`${s.name} (${s.alive ? `${s.hp}/${s.maxHp} HP • ${s.tu} TU` : 'KIA'})`}
              >
                <img src={assetUrl(`ufo-art/${s.portraitId || s.id}.jpg`)} alt={s.name} />
                <span className="sq-idx">{idx + 1}</span>
                {s.alive ? (
                  <span className="sq-hp-line">
                    <i style={{ width: `${Math.round((s.hp / s.maxHp) * 100)}%` }} />
                  </span>
                ) : (
                  <span className="sq-dead-x">✕</span>
                )}
              </button>
            ))}
          </div>

          {sel && selWeapon && (
            <div className="active-soldier-row">
              <img
                className={`active-portrait ${sel.hp < sel.maxHp * 0.45 ? 'wounded' : ''}`}
                src={assetUrl(`ufo-art/${sel.portraitId || sel.id}.jpg`)}
                alt={sel.name}
              />
              <div className="active-info">
                <div className="active-name-line">
                  <strong>{sel.name}</strong>
                  <span className="stance-tag">{sel.kneeling ? 'Ajoelhado' : sel.role}</span>
                </div>
                <div className="clean-bars">
                  <div className="cbar-row">
                    <span className="cbar-lbl">HP</span>
                    <div className="cbar-track">
                      <div
                        className="cbar-fill hp"
                        style={{ width: `${Math.round((sel.hp / sel.maxHp) * 100)}%` }}
                      />
                    </div>
                    <span className="cbar-num">
                      {sel.hp}/{sel.maxHp}
                    </span>
                  </div>
                  <div className="cbar-row">
                    <span className="cbar-lbl">TU</span>
                    <div className="cbar-track">
                      <div
                        className="cbar-fill tu"
                        style={{ width: `${Math.round((sel.tu / sel.maxTu) * 100)}%` }}
                      />
                      {reservedVal > 0 && (
                        <div
                          className="cbar-reserve"
                          style={{
                            width: `${Math.min(100, Math.round((reservedVal / sel.maxTu) * 100))}%`,
                          }}
                          title={`TU Reservado: ${reservedVal}`}
                        />
                      )}
                    </div>
                    <span className="cbar-num">
                      {sel.tu}/{sel.maxTu}
                    </span>
                  </div>
                  <div className="cbar-row" title={`Moral (${sel.morale ?? 100}/100) · Coragem ${sel.bravery ?? 68}`}>
                    <span className="cbar-lbl">MOR</span>
                    <div className="cbar-track">
                      <div
                        className="cbar-fill"
                        style={{
                          width: `${sel.morale ?? 100}%`,
                          background:
                            (sel.morale ?? 100) < 45
                              ? '#ff4d4f'
                              : (sel.morale ?? 100) < 70
                              ? '#ffa940'
                              : '#a78bfa',
                        }}
                      />
                    </div>
                    <span className="cbar-num">{sel.morale ?? 100}%</span>
                  </div>
                </div>
                <div className="active-weapon-meta">
                  <span>{selWeapon.name}</span>
                  <span className="ammo-pill">
                    {selWeapon.infiniteAmmo ? '∞ Laser' : `${sel.ammo}/${selWeapon.maxAmmo}`}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ISLAND 2: CLEAN MODERN ACTION DOCK */}
        {sel && selWeapon && (
          <div className="hud-island hud-action-island">
            <button
              className={`act-tile fire ${actionMode === 'snap' ? 'selected' : ''}`}
              disabled={
                phase !== 'player' ||
                sel.tu < getShotTuCost(sel, 'snap') ||
                (!selWeapon.infiniteAmmo && sel.ammo <= 0)
              }
              onClick={() => pickMode('snap')}
              title="Tiro Rápido [1]"
            >
              <Icon name="snap" size={20} />
              <span>Snap</span>
              <small>{getShotTuCost(sel, 'snap')}</small>
            </button>

            <button
              className={`act-tile fire ${actionMode === 'aimed' ? 'selected' : ''}`}
              disabled={
                phase !== 'player' ||
                sel.tu < getShotTuCost(sel, 'aimed') ||
                (!selWeapon.infiniteAmmo && sel.ammo <= 0)
              }
              onClick={() => pickMode('aimed')}
              title="Tiro Mirado [2]"
            >
              <Icon name="aimed" size={20} />
              <span>Mira</span>
              <small>{getShotTuCost(sel, 'aimed')}</small>
            </button>

            {selWeapon.modes.auto && (
              <button
                className={`act-tile fire ${actionMode === 'auto' ? 'selected' : ''}`}
                disabled={
                  phase !== 'player' ||
                  sel.tu < getShotTuCost(sel, 'auto') ||
                  (!selWeapon.infiniteAmmo && sel.ammo <= 0)
                }
                onClick={() => pickMode('auto')}
                title="Rajada x3 [3]"
              >
                <Icon name="auto" size={20} />
                <span>Auto</span>
                <small>{getShotTuCost(sel, 'auto')}</small>
              </button>
            )}

            <button
              className={`act-tile explosive ${actionMode === 'grenade' ? 'selected' : ''}`}
              disabled={phase !== 'player' || sel.grenades <= 0 || sel.tu < GRENADE_SPEC.tuCost}
              onClick={() => pickMode('grenade')}
              title="Granada [G]"
            >
              <Icon name="grenade" size={20} />
              <span>Granada</span>
              <small>×{sel.grenades}</small>
            </button>

            <button
              className={`act-tile ${actionMode === 'smoke' ? 'selected' : ''}`}
              disabled={phase !== 'player' || (sel.smokeGrenades || 0) <= 0 || sel.tu < SMOKE_SPEC.tuCost}
              onClick={() => pickMode('smoke')}
              title="Granada de Fumaça (+35% cobertura)"
            >
              <span style={{ fontSize: 18, lineHeight: 1 }}>🌫️</span>
              <span>Fumaça</span>
              <small>×{sel.smokeGrenades || 0}</small>
            </button>

            <button
              className={`act-tile explosive ${actionMode === 'flare' ? 'selected' : ''}`}
              disabled={phase !== 'player' || (sel.flares || 0) <= 0 || sel.tu < FLARE_SPEC.tuCost}
              onClick={() => pickMode('flare')}
              title="Sinalizador Noturno [F]"
            >
              <Icon name="flare" size={20} />
              <span>Flare</span>
              <small>×{sel.flares || 0}</small>
            </button>

            <button
              className={`act-tile ${sel.kneeling ? 'toggled' : ''}`}
              disabled={phase !== 'player' || sel.tu < TU_COSTS.KNEEL}
              onClick={onToggleKneel}
              title="Ajoelhar (+15% mira) [K]"
            >
              <Icon name="kneel" size={20} />
              <span>{sel.kneeling ? 'Em pé' : 'Ajoelhar'}</span>
              <small>{TU_COSTS.KNEEL}</small>
            </button>

            <button
              className={`act-tile heal ${actionMode === 'stun' ? 'selected' : ''}`}
              disabled={phase !== 'player' || sel.tu < STUN_SPEC.tuCost}
              onClick={() => pickMode('stun')}
              title="Bastão Atordoador (capturar alien vivo corpo-a-corpo)"
            >
              <span style={{ fontSize: 18, lineHeight: 1 }}>⚡</span>
              <span>Atordoar</span>
              <small>{STUN_SPEC.tuCost}</small>
            </button>

            {hud?.nearbyLoot && (
              <button
                className="act-tile toggled"
                disabled={phase !== 'player' || sel.tu < LOOT_TU_COST}
                onClick={onPickupLoot}
                title={`Recolher item no chão (${LOOT_TU_COST} TU)`}
              >
                <span style={{ fontSize: 18, lineHeight: 1 }}>🎒</span>
                <span>Loot</span>
                <small>{LOOT_TU_COST}</small>
              </button>
            )}

            {sel.medikits > 0 && (
              <button
                className={`act-tile heal ${actionMode === 'medikit' ? 'selected' : ''}`}
                disabled={phase !== 'player' || sel.tu < TU_COSTS.MEDIKIT}
                onClick={() => pickMode('medikit')}
                title="Medikit [H]"
              >
                <Icon name="medikit" size={20} />
                <span>Curar</span>
                <small>×{sel.medikits}</small>
              </button>
            )}

            {!selWeapon.infiniteAmmo && sel.ammo < selWeapon.maxAmmo && (
              <button
                className="act-tile"
                disabled={phase !== 'player' || sel.tu < TU_COSTS.RELOAD}
                onClick={onReload}
                title="Recarregar [R]"
              >
                <Icon name="reload" size={20} />
                <span>Recar.</span>
                <small>{TU_COSTS.RELOAD}</small>
              </button>
            )}

            <button
              className={`act-tile ${sel.reservedTuMode !== 'none' ? 'toggled' : ''}`}
              disabled={phase !== 'player'}
              onClick={onCycleReserve}
              title="Reservar TU para Tiro de Reação"
            >
              <Icon name="reserve" size={20} />
              <span>{sel.reservedTuMode === 'none' ? 'Livre' : sel.reservedTuMode}</span>
              <small>{reservedVal > 0 ? `${reservedVal}` : 'TU'}</small>
            </button>
          </div>
        )}

        {/* ISLAND 3: TURN CONTROLS */}
        <div className="hud-island hud-turn-island">
          <button
            className="turn-next-btn"
            disabled={phase !== 'player'}
            onClick={onNextSoldier}
            title="Próximo Soldado [TAB]"
          >
            <Icon name="next" size={16} />
            <span>Próx.</span>
          </button>
          {!isRealtime ? (
            <button
              className="turn-end-btn"
              disabled={phase !== 'player'}
              onClick={onEndTurn}
              title="Encerrar Turno [ENTER]"
            >
              <span>Encerrar Turno</span>
              <Icon name="endturn" size={16} />
            </button>
          ) : (
            <div
              className="turn-end-btn"
              style={{
                background: 'linear-gradient(135deg, rgba(16, 68, 42, 0.92), rgba(10, 42, 28, 0.96))',
                borderColor: 'rgba(92, 255, 157, 0.55)',
                color: '#8ce99a',
                cursor: 'default',
                pointerEvents: 'none',
              }}
            >
              <span>⚡ TEMPO REAL</span>
            </div>
          )}
        </div>
      </footer>
    </>
  );
}
