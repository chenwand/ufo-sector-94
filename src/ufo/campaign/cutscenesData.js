// UFO: SECTOR 94 — Cinematic Cutscene Scripts & Dynamic Falcão-1 Landing Sequence

export const CAMPAIGN_CUTSCENES = {
  intro_1994: {
    id: 'intro_1994',
    slides: [
      {
        image: 'ufo-art/cutscene_intro_1994.jpg',
        tag: 'OUTUBRO DE 1994 // 02:14 AM // VALE DO SETOR 94',
        title: 'O APAGÃO NO VALE',
        text: 'Sem aviso prévio, toda a rede elétrica das fazendas e da vila do Setor 94 entra em colapso. Acima das nuvens, um feixe verde-esmeralda rasga a madrugada enquanto os radares antigos captam uma assinatura metálica impossível.',
        accent: '#5cff9d',
        kenBurns: 'zoom-in',
        fx: 'intro_beam',
        audio: 'ufo-audio/intro_1.wav',
        sfx: 'psionic',
      },
      {
        image: 'ufo-art/base_overview.jpg',
        tag: 'INSTALAÇÃO SUBTERRÂNEA S-94 // PROTOCOLO ÔMEGA',
        title: 'DIVISÃO S-94 ATIVADA',
        text: 'Abaixo das montanhas do norte, o bunker secreto reativa seus reatores. A Dra. Helena Vasconcelos prepara o Laboratório, o Eng. Ferro arma o caça Águia-1 no Hangar, e o Conselho entrega o comando total da operação a você.',
        accent: '#38bdf8',
        kenBurns: 'pan-right',
        audio: 'ufo-audio/intro_2.wav',
        sfx: 'turn',
      },
      {
        image: 'ufo-art/cover_title.jpg',
        tag: 'DIRETRIZ PRIORITÁRIA // COMANDO TÁTICO',
        title: 'INTERCEPTAR. RECUPERAR. DESCOBRIR.',
        text: 'Abata os invasores nos céus com o Águia-1, desembarque o esquadrão com o Falcão-1 e desvende o que os alienígenas vieram buscar no Setor 94 antes que o Sinal atinja 100%.',
        accent: '#ffd43b',
        kenBurns: 'zoom-out',
        audio: 'ufo-audio/intro_3.wav',
        sfx: 'alarm',
      },
    ],
  },

  act2_harvest: {
    id: 'act2_harvest',
    slides: [
      {
        image: 'ufo-art/cutscene_act2_harvest.jpg',
        tag: 'ATO II // COLHEITA SILENCIOSA',
        title: 'AS SONDAS DE COLHEITA CHEGARAM',
        text: 'A autópsia confirmou o pior: os primeiros batedores eram apenas a vanguarda. Enormes Sondas de Colheita agora sobrevoam a Represa Norte e as fazendas, escoltadas por Mutons blindados e predadores biológicos.',
        accent: '#5cff9d',
        kenBurns: 'zoom-in',
        fx: 'harvest',
        audio: 'ufo-audio/act2_1.wav',
        sfx: 'psionic',
      },
      {
        image: 'ufo-art/base_research.jpg',
        tag: 'LABORATÓRIO S-94 // DRA. HELENA VASCONCELOS',
        title: 'CORRIDA CONTRA O TEMPO',
        text: 'Precisamos capturar tecnologia de Plasma, reforçar nossas armaduras e decodificar os arquivos confidenciais de 1962. O que quer que esteja dormindo sob o vale está começando a acordar.',
        accent: '#38bdf8',
        kenBurns: 'pan-left',
        sfx: 'turn',
      },
    ],
  },

  act3_signal: {
    id: 'act3_signal',
    slides: [
      {
        image: 'ufo-art/cutscene_act3_signal.jpg',
        tag: 'ATO III // O SINAL ENTERRADO (1962)',
        title: 'O SEGREDO DO BUNKER 1962',
        text: 'Os arquivos secretos revelam a verdade: em 1962, um monólito alienígena foi enterrado sob concreto armado no extremo leste do vale. O sinal que atrai toda a frota invasora vem de dentro da nossa própria terra.',
        accent: '#c084fc',
        kenBurns: 'zoom-in',
        fx: 'monolith',
        audio: 'ufo-audio/act3_1.wav',
        sfx: 'psionic',
      },
      {
        image: 'ufo-art/briefing_bunker.jpg',
        tag: 'ALERTA MÁXIMO // ASSALTO FINAL',
        title: 'O DESTINO DO SETOR 94',
        text: 'Transportes Pesados estão convergindo para a Câmara do Sinal. Decodifique a frequência final, equipe seus veteranos com o melhor arsenal da base e decida o destino da humanidade no Bunker 1962.',
        accent: '#ff6b6b',
        kenBurns: 'zoom-out',
        sfx: 'alarm',
      },
    ],
  },
};

export function buildLandingCutscene(missionConfig, squad = []) {
  const sectorLabel = missionConfig?.label || 'ZONA DE CONTATO — SETOR 94';
  const squadNames = (squad || []).map((s) => `[${s.rank || 'PVT'}] ${s.name}`).join(' • ');
  return {
    id: `landing_${missionConfig?.id || 'skirmish'}`,
    isLanding: true,
    autoAdvanceMs: 4200,
    slides: [
      {
        image: 'ufo-art/cutscene_falcao_landing.jpg',
        tag: `FALCÃO-1 // APROXIMAÇÃO TÁTICA // ${sectorLabel.toUpperCase()}`,
        title: 'POUSO CONFIRMADO — RAMPA ABERTA!',
        text: squadNames
          ? `Turbinas em desaceleração. Holofotes acesos na névoa noturna. Esquadrão desembarcando em zona hostil: ${squadNames}.`
          : 'Turbinas em desaceleração. Holofotes acesos na névoa noturna. Esquadrão X-COM desembarcando em zona hostil!',
        accent: '#ffa940',
        kenBurns: 'landing-touchdown',
        fx: 'landing',
        audio: 'ufo-audio/landing.wav',
        sfx: 'landing',
      },
    ],
  };
}
