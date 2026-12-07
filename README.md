# UFO: Sector 94

> Jogo tático de invasão alienígena em **2.5D HD-2D** inspirado no clássico *X-COM: UFO Defense (1994)*, jogável direto no navegador (Desktop, iPhone e Tablets).

**Jogue agora no GitHub Pages:** https://chenwand.github.io/ufo-sector-94/

---

## Destaques

### Dois Modos de Combate (selecionáveis no menu inicial)
- **Modo Turnos (Original):** combate tático clássico com **Time Units (TU)**, Reserva de TU para **Tiro de Reação (Overwatch)**, linha de visão real, moral/pânico, psionics e Fog of War.
- **Modo Tempo Real (Sem Pausas):** controle direto do Líder em tempo real (`WASD`/Setas ou toque/clique), seguidores autônomos com espaçamento, cobertura e fogo automático, ordens rápidas de esquadrão (`Q` Reunir / `E` Fogo Livre) e transferência automática de liderança caso o Líder caia.

### Campanha Estratégica — Base S-94
- **Radar do Setor 94 & Interceptação Aérea:** detecte OVNIs (*Scout*, *Harvester*, *Heavy Transport*), envie o caça **Águia-1** em combates aéreos e despache o **Falcão-1** para o local da queda ou pouso.
- **Base Subterrânea S-94:** gerencie Hangar, Laboratório de Pesquisa (autópsias, ligas alienígenas, armas a laser/plasma, dossiês de 1962), Quartel (promoções de patente `PVT → CAP`, renomeação e equipamentos), **Depósito de Saque** e **Cela de Contenção Alienígena** (com captura viva via Bastão Atordoador, interrogatórios e mini-batalhas internas em caso de fuga!).
- **Missões & Biomas Variados:** Fazenda Noturna, Cidade no Apagão (incluindo **Missões de Terror na Vila** com resgate de civis), Represa Industrial, Defesa da Base S-94 e o Bunker de 1962.
- **Cutscenes Narradas em Português & Trilha Dinâmica:** abertura, pouso do Falcão-1 e viradas de ato com narração em áudio + trilha sonora procedural adaptativa (QG / Combate / Alerta) e 3 slots de salvamento.

### Motor Visual HD-2D & Performance
- **Renderizador 2.5D HD-2D (Three.js)** com sprites pixel art `64×64` em 4 direções (incluindo ciclos de marcha de 6 frames para os 4 soldados), iluminação dinâmica, mezaninos elevados (`elevation`), fogo/fumaça/sinalizadores e **alternância instantânea para o modo 2D isométrico clássico**.
- **Otimizado para Mobile e Tablets:** layout responsivo sem rolagem na HUD tática e **Auto-FPS Governor** que reduz sombras/DPR automaticamente em tablets Android de entrada.

---

## Controles

### Modo Turnos (Original)
| Ação | Tecla / Controle |
| --- | --- |
| Mover / Selecionar / Abrir Porta | Clique esquerdo (ou toque duplo no celular) |
| Mover câmera | `WASD` / Setas ou arrastar com botão direito/meio |
| Girar câmera 2.5D | `Q` / `E` (ou botões `⟲` / `⟳`) |
| Modos de disparo (Rápido / Mirado / Rajada) | `1` / `2` / `3` |
| Granada / Sinalizador / Medikit | `G` / `F` / `H` |
| Ajoelhar / Recarregar | `K` / `R` |
| Próximo soldado / Encerrar turno | `Tab` / `Enter` |

### Modo Tempo Real (Sem Pausas)
| Ação | Tecla / Controle |
| --- | --- |
| Mover o Líder | `WASD` / Setas ou clique no chão |
| Atirar no alvo | Clique no inimigo |
| Reunir seguidores junto ao Líder | `Q` (ou botão superior) |
| Avançar / Fogo livre | `E` (ou botão superior) |
| Trocar controle de soldado | `Tab` ou `1`–`4` |
| Girar câmera 2.5D / Recarregar | `[` e `]` / `R` |

---

## Arquitetura do Projeto

```text
src/
  App.jsx                     # Ponto de entrada (carrega UfoCampaignShell)
  ufo/
    engine/                   # Regras puras (ES Modules sem dependência de React/Three.js)
      constants.js            # Armas, equipamentos, terrenos, objetos e custos de TU
      mapGenerator.js         # Gerador procedural 28x28 (biomas, OVNIs, mezaninos, LZ dinâmica)
      visibility.js           # Fog of War, linha de visão em 2 níveis e cálculo de cobertura
      pathfinding.js          # A* com rampas, elevação e abertura automática de portas do OVNI
      combat.js               # Balística, explosões em cadeia, fumaça, fogo e captura viva
      morale.js               # Moral, pânico, psionics e fuga de civis
      ai.js                   # IA tática por turnos
      realtimeEngine.js       # Motor contínuo por deltaTime (Líder, seguidores e IA em tempo real)
    renderer/
      hd2dRenderer.js         # Renderizador 2.5D HD-2D (Three.js + Auto-FPS Governor)
      hd2dTextures.js         # Texturas pixel art (NearestFilter) e materiais 3D
      hd2dVfx.js              # Partículas, explosões, impactos e fumaça 3D
      isoRenderer.js          # Renderizador 2D isométrico clássico em Canvas 2D
      artManifest.js          # Manifesto de assets e helper assetUrl() para subpaths
    campaign/                 # Estado da campanha, radar, pesquisa, fabricação e cutscenes
    components/               # HUD tática, QG, Radar, CutscenePlayer e modais
    audio/                    # Sintetizador SFX (Web Audio API) e trilha dinâmica
public/
  ufo-art/                    # Sprites 64x64, retratos, dossiês e cenários pintados
  ufo-audio/                  # Narrações em português (.wav)
```

---

## Desenvolvimento Local

### Requisitos
- Node.js 20+

### Comandos
```bash
# Instalar dependências
npm install

# Rodar servidor de desenvolvimento
npm run dev

# Verificar lint
npm run lint

# Gerar build de produção
npm run build
```

*(No Windows com PowerShell restrito, é possível rodar diretamente `node node_modules/vite/bin/vite.js` e `node node_modules/eslint/bin/eslint.js src/ufo src/App.jsx`.)*
