import Phaser from 'phaser';

export default class QuestionBlock extends Phaser.GameObjects.Sprite {
  constructor(scene, x, y) {
    super(scene, x, y, 'qblock');
    scene.add.existing(this);
    scene.physics.add.existing(this, true); // Static body

    this.isUsed = false;
  }

  hit(player) {
    if (this.isUsed || player.body.velocity.y > 0) return;

    // Apenas se o jogador bater por baixo
    if (player.body.touching.up) {
        this.isUsed = true;
        this.setTint(0x888888); // Escurecer após uso
        
        // Efeito de pulo do bloco
        this.scene.tweens.add({
            targets: this,
            y: this.y - 10,
            duration: 100,
            yoyo: true,
            onComplete: () => this.spawnItem()
        });
    }
  }

  spawnItem() {
    const rand = Math.random() * 100;
    let itemType;
    let itemTexture;

    if (rand < 50) {
      itemType = 'coin';
      itemTexture = 'coin';
    } else if (rand < 80) { // 50 + 30
      itemType = 'mushroom';
      itemTexture = 'mushroom';
    } else { // Os 20% restantes
      itemType = 'flower';
      itemTexture = 'flower';
    }

    const item = this.scene.physics.add.sprite(this.x, this.y - 32, itemTexture);
    
    if (itemType === 'coin') {
        this.scene.tweens.add({
            targets: item,
            y: item.y - 50,
            alpha: 0,
            duration: 500,
            onComplete: () => item.destroy()
        });
        // Incrementar moedas no HUD (pendente integração)
        console.log("Moeda coletada!");
    } else {
        item.setGravityY(500);
        this.scene.physics.add.collider(item, this.scene.platforms);
        this.scene.physics.add.overlap(this.scene.player, item, () => {
            this.scene.player.powerUp(itemType);
            item.destroy();
        });
    }
  }
}
