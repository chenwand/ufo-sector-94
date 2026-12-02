import React, { Suspense, lazy, useState } from 'react';
import UfoCampaignShell from './ufo/UfoCampaignShell';
import './App.css';

// Lazy-load Super Astro World (Phaser 3 ~1.4MB) only when switched to!
const GameContainer = lazy(() => import('./game/GameContainer'));

function App() {
  const [activeGame, setActiveGame] = useState('ufo'); // 'ufo' | 'astro'

  if (activeGame === 'ufo') {
    return <UfoCampaignShell onSwitchGame={() => setActiveGame('astro')} />;
  }

  return (
    <div className="App">
      <header className="game-header">
        <h1>SUPER ASTRO WORLD</h1>
        <div className="hud-simple">
          <span>FLORESTA CÓSMICA</span>
          <button
            onClick={() => setActiveGame('ufo')}
            style={{
              marginLeft: '12px',
              background: '#182430',
              color: '#5cff9d',
              border: '1px solid #5cff9d',
              padding: '4px 10px',
              cursor: 'pointer',
              fontFamily: 'monospace',
              fontWeight: 'bold',
            }}
          >
            🛸 UFO: SECTOR 94
          </button>
        </div>
      </header>
      <main className="game-wrapper">
        <Suspense
          fallback={
            <div style={{ padding: '40px', color: '#7ce8ff', fontFamily: 'monospace' }}>
              Carregando Super Astro World...
            </div>
          }
        >
          <GameContainer />
        </Suspense>
      </main>
      <footer className="game-controls">
        <div className="controls-card">
          <p><strong>🎮 CONTROLES</strong></p>
          <p>SETAS: MOVER | ESPAÇO: faz nada</p>
        </div>
      </footer>
    </div>
  );
}

export default App;
