# Project Rules — UFO: Sector 94 (`super-astro-world` workspace)

## 1. Consultoria Crítica & Melhores Práticas (Sempre Ativo)
- Antes de implementar pedidos novos ou alterações arquiteturais, **analise criticamente** se a ideia faz sentido, se existe abordagem mais limpa/performática ou se há riscos ocultos.
- Explique prós, contras e recomendações em português direto e acessível (o usuário pode não conhecer os termos técnicos ou padrões de mercado).
- Não crie skills, abstrações ou dependências externas sem necessidade real comprovada.

## 2. Arquitetura do Projeto
- **Separação estrita Motor vs. Renderizador**:
  - Toda regra tática de `UFO: Sector 94` (mapa, Time Units, Fog of War, linha de visão, A*, combate balístico, fogo/fumaça, IA alienígena) vive em `src/ufo/engine/` como ES Modules puros (sem dependência de React, DOM ou Three.js) com extensões `.js` explícitas nos imports relativos para rodar tanto no Vite quanto direto no Node.
  - Renderizadores (`src/ufo/renderer/hd2dRenderer.js` em Three.js 2.5D HD-2D e `src/ufo/renderer/isoRenderer.js` em Canvas 2D) apenas leem estado e renderizam — manter ambos sincronizados para novos elementos visuais (unidades, fogo, fumaça, flares, efeitos).
- **Preservação**: manter `src/game/` (*Super Astro World*) intacto e acessível pelo alternador em `src/App.jsx`, salvo instrução explícita em contrário.
- **Modularização**: evitar concentrar nova lógica pesada em `src/ufo/UfoGame.jsx` (extrair hooks/subcomponentes quando adicionar telas como Geoscape, Base ou Pesquisa).

## 3. Padrão Visual HD-2D & Performance Three.js
- Todas as texturas pixel art no Three.js DEVEM usar `THREE.NearestFilter` (mag/min), `generateMipmaps = false` e `THREE.SRGBColorSpace`.
- Sprites de personagens (`64x64` transparentes em `public/ufo-art/sprites/`) devem usar `alphaTest: 0.45`, `side: THREE.DoubleSide` e projetar sombras reais (`castShadow = true`).
- Para adicionar novos personagens, aliens ou frames de animação, **use obrigatoriamente a skill local** `.agents/skills/hd2d-sprite-pipeline/SKILL.md` e inspecione visualmente os PNGs finais com `read_file`.
- **Memória WebGL**: evitar alocar novas `BufferGeometry` / `Material` por frame dentro do loop de renderização (`requestAnimationFrame`); preferir reutilização/pooling e chamar `.dispose()` ao remover recursos dinâmicos.

## 4. Ambiente Windows & Verificação Obrigatória
- Neste ambiente Windows, o PowerShell pode bloquear `npm.ps1` por política de execução; prefira:
  - `node node_modules/eslint/bin/eslint.js src/ufo src/App.jsx`
  - `node node_modules/vite/bin/vite.js build`
  - `npm.cmd install <pacote>` (quando precisar instalar dependências)
- Antes de concluir qualquer alteração de código, rode ESLint (0 erros / 0 warnings) e `vite build` para confirmar que o build passa limpo.
