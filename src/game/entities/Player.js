import Phaser from 'phaser';

export default class Player extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y) {
    super(scene, x, y, 'astro');
    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setCollideWorldBounds(true);
    this.body.setGravityY(1000);

    this.speed = 200;
    this.jumpForce = 850;
    this.isGiant = false;
    this.hasFire = false;
  }

  update(cursors) {
    if (cursors.left.isDown) {
      this.setVelocityX(-this.speed);
      this.flipX = true;
    } else if (cursors.right.isDown) {
      this.setVelocityX(this.speed);
      this.flipX = false;
    } else {
      this.setVelocityX(0);
    }

    if (cursors.up.isDown && this.body.touching.down) {
      this.setVelocityY(-this.jumpForce);
    }
  }

  powerUp(type) {
    if (type === 'mushroom') {
      this.isGiant = true;
      this.setScale(1.5);
      this.setTint(0xffffff);
      // Feedback visual adicional (brilho rápido)
      this.scene.cameras.main.flash(200, 255, 255, 255);
    } else if (type === 'flower') {
      this.hasFire = true;
      this.setTint(0x00eaff); // Azul plasma em vez de laranja, combinando com o tema espacial
      this.scene.cameras.main.flash(200, 0, 234, 255);
    }
  }

}
