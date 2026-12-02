import Phaser from 'phaser';
import Player from '../entities/Player';
import QuestionBlock from '../entities/Block';

export default class MainScene extends Phaser.Scene {
  constructor() {
    super('MainScene');
  }

  preload() {
    const graphics = this.make.graphics();
    
    // Helper para desenhar de um mapa de cores
    const drawPixelArt = (key, data, palette, size = 32) => {
        graphics.clear();
        const pixelSize = size / data.length;
        for (let y = 0; y < data.length; y++) {
            for (let x = 0; x < data[y].length; x++) {
                const colorCode = data[y][x];
                if (colorCode !== ' ') {
                    graphics.fillStyle(palette[colorCode], 1);
                    graphics.fillRect(x * pixelSize, y * pixelSize, pixelSize, pixelSize);
                }
            }
        }
        graphics.generateTexture(key, size, size);
    };

    // --- ASTRO (32x32) ---
    const astroPalette = {
        'B': 0x0277bd, // Azul escuro
        'A': 0x00e5ff, // Azul claro (Astro)
        'W': 0xffffff, // Branco
        'V': 0x263238, // Visor
        'G': 0x90a4ae, // Cinza (Botas/Mochila)
        'R': 0xe0f7fa, // Reflexo Capacete
    };
    const astroData = [
        "      RRRRRRR     ",
        "     RRRRRRRRRR   ",
        "    RRRRRRRRRRRR  ",
        "   RRRRRVVVVVVRR  ",
        "   RRRRVVVVVVVVVR ",
        "   RRRRVVVVVVVVVR ",
        "   RRRRRVVVVVVVRR ",
        "    RRRRRRRRRRRR  ",
        "     RRRRRRRRRR   ",
        "  GG AAAAAAAA     ",
        "  GG AAAAAAAA     ",
        "  GG AAAAAAAA     ",
        "     AAAAAAAA     ",
        "     AAAAAAAA     ",
        "     AAAAAAAA     ",
        "     AAAAAAAA     ",
        "     AA    AA     ",
        "    GGG   GGG     "
    ];
    drawPixelArt('astro', astroData, astroPalette, 32);

    // --- QBLOCK (32x32) ---
    const qPalette = {
        'O': 0xffa000, // Laranja
        'Y': 0xffd600, // Amarelo
        'W': 0xffffff, // Branco
        'B': 0x000000, // Preto
    };
    const qData = [
        "BBBBBBBBBBBBBBBB",
        "BYYYYYYYYYYYYYOB",
        "BYYYYYYYYYYYYYOB",
        "BYYBBBBBBBBBBYOB",
        "BYYBWWWWWWWWBYOB",
        "BYYBWWWWBBWWBYOB",
        "BYYBBB BWWWWBYOB",
        "BYY    BWWWWBYOB",
        "BYY   BWWWWB BYOB",
        "BYY  BWWWWBB BYOB",
        "BYY  BWWWWBB BYOB",
        "BYY  BBBBBB  BYOB",
        "BYY          BYOB",
        "BYY   BBBB   BYOB",
        "BYY   BBBB   BYOB",
        "BBBBBBBBBBBBBBBB"
    ];
    drawPixelArt('qblock', qData, qPalette, 32);

    // --- GROUND (32x32) ---
    const gPalette = {
        'P': 0x311b92, // Roxo Escuro
        'M': 0x5e35b1, // Médio
        'L': 0xb388ff, // Luz/Grama
    };
    const gData = [
        "LLLLLLLLLLLLLLLL",
        "LLLLLLLLLLLLLLLL",
        "MMMMMMMMMMMMMMMM",
        "MPMPMPMPMPMPMPMP",
        "PPPPPPPPPPPPPPPP",
        "PPPPPPPPPPPPPPPP",
        "PPPPPPPPPPPPPPPP",
        "PPPPPPPPPPPPPPPP"
    ];
    drawPixelArt('ground', gData, gPalette, 32);

    // Itens simples
    graphics.clear();
    graphics.fillStyle(0xffd700).fillCircle(16, 16, 10);
    graphics.generateTexture('coin', 32, 32);
    graphics.clear();
    graphics.fillStyle(0xff1744).fillCircle(16, 16, 10);
    graphics.generateTexture('mushroom', 32, 32);
    graphics.clear();
    graphics.fillStyle(0x00b0ff).fillCircle(16, 16, 10);
    graphics.generateTexture('flower', 32, 32);
  }





  create() {
    // Cores de fundo (Gradient simulado ou cor sólida profunda)
    this.cameras.main.setBackgroundColor('#0b0e14');
    
    // Adicionar estrelas estáticas ao fundo
    for (let i = 0; i < 100; i++) {
        const x = Phaser.Math.Between(0, 800);
        const y = Phaser.Math.Between(0, 600);
        const star = this.add.circle(x, y, Phaser.Math.FloatBetween(0.5, 1.5), 0xffffff, Phaser.Math.FloatBetween(0.3, 0.8));
        
        // Pequena animação de cintilação
        this.tweens.add({
            targets: star,
            alpha: 0.1,
            duration: Phaser.Math.Between(1000, 3000),
            yoyo: true,
            repeat: -1,
            delay: Phaser.Math.Between(0, 2000)
        });
    }

    // Criar chão e plataformas

    this.platforms = this.physics.add.staticGroup();
    
    // Chão base
    for (let i = 0; i < 40; i++) {
        this.platforms.create(i * 32 + 16, 584, 'ground');
    }
    
    // Plataformas elevadas (Level Design)
    this.platforms.create(600, 450, 'ground');
    this.platforms.create(632, 450, 'ground');
    this.platforms.create(664, 450, 'ground');
    
    this.platforms.create(200, 350, 'ground');
    this.platforms.create(232, 350, 'ground');

    // Criar Jogador
    this.player = new Player(this, 100, 450);
    
    // Criar Blocos ? com as probabilidades de 50/30/20
    this.qBlocks = this.physics.add.staticGroup();
    this.qBlocks.add(new QuestionBlock(this, 300, 400));
    this.qBlocks.add(new QuestionBlock(this, 332, 400));
    this.qBlocks.add(new QuestionBlock(this, 364, 400));
    
    this.qBlocks.add(new QuestionBlock(this, 632, 300));
    
    // Colisões
    this.physics.add.collider(this.player, this.platforms);
    this.physics.add.collider(this.player, this.qBlocks, (p, b) => b.hit(p));
    
    // Inputs
    this.cursors = this.input.keyboard.createCursorKeys();
  }


  update() {
    this.player.update(this.cursors);
  }
}
