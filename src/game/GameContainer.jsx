import React, { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import MainScene from './scenes/MainScene';

const GameContainer = () => {
  const gameRef = useRef(null);

  useEffect(() => {
    if (gameRef.current) return;

    const config = {
      type: Phaser.AUTO,
      width: 800,
      height: 600,
      parent: 'phaser-game-container',
      physics: {
        default: 'arcade',
        arcade: {
          gravity: { y: 1000 },
          debug: false
        }
      },
      pixelArt: true,
      scene: [MainScene]
    };


    gameRef.current = new Phaser.Game(config);

    return () => {
      if (gameRef.current) {
        gameRef.current.destroy(true);
        gameRef.current = null;
      }
    };
  }, []);

  return (
    <div id="phaser-game-container" style={{ 
      width: '800px', 
      height: '600px', 
      margin: '0 auto',
      border: '4px solid #4a148c',
      borderRadius: '8px',
      overflow: 'hidden',
      boxShadow: '0 0 20px rgba(0,0,0,0.5)'
    }} />
  );
};

export default GameContainer;
