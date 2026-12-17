// Draws the printed markings of the breadboard (rail stripes, + and - signs,
// row letters, column numbers) onto an HTML canvas, then turns it into a texture.
import * as THREE from 'three';
import { COLUMNS, ROWS } from '../model/breadboard';
import { BOARD } from './boardSize';

const PIXELS_PER_PITCH = 48;

export function createBoardTexture(): THREE.CanvasTexture {
  const width = BOARD.width * PIXELS_PER_PITCH;
  const height = BOARD.depth * PIXELS_PER_PITCH;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Converts a board position (in pitch units) to a pixel position on the canvas.
  const px = (x: number) => (x - BOARD.minX) * PIXELS_PER_PITCH;
  const pz = (z: number) => (z - BOARD.minZ) * PIXELS_PER_PITCH;

  // Rail stripes: red marks the + rail, blue marks the - rail.
  const stripe = (z: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(px(1), pz(z) - 3, px(61) - px(1), 6);
  };
  stripe(-3.75, '#c8312b');
  stripe(-1.35, '#2b5cc8');
  stripe(12.35, '#2b5cc8');
  stripe(14.75, '#c8312b');

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // + and - signs at both ends of each rail.
  ctx.font = `bold ${PIXELS_PER_PITCH * 1.1}px system-ui, sans-serif`;
  const sign = (text: string, z: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillText(text, px(0), pz(z));
    ctx.fillText(text, px(62), pz(z));
  };
  sign('+', -3, '#c8312b');
  sign('-', -2, '#2b5cc8');
  sign('-', 13, '#2b5cc8');
  sign('+', 14, '#c8312b');

  // Row letters at both ends of the terminal area.
  ctx.fillStyle = '#4a4e56';
  ctx.font = `${PIXELS_PER_PITCH * 0.7}px system-ui, sans-serif`;
  const rowZ = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11];
  ROWS.forEach((row, i) => {
    ctx.fillText(row.toUpperCase(), px(-1.2), pz(rowZ[i]));
    ctx.fillText(row.toUpperCase(), px(63.2), pz(rowZ[i]));
  });

  // Column numbers: 1, then every fifth column, above row A and below row J.
  for (let column = 1; column <= COLUMNS; column++) {
    if (column !== 1 && column % 5 !== 0) continue;
    ctx.fillText(String(column), px(column - 1), pz(-0.75));
    ctx.fillText(String(column), px(column - 1), pz(11.75));
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}