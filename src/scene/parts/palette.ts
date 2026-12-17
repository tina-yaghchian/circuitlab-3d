// Colors and the preview tint used by the 3D parts. They live in their own file
// because Vite's fast refresh (the instant reload when you save) only works when a
// .tsx file exports nothing but components.
import { createContext } from 'react';
import type { WireColor } from '../../model/circuit';

// When a part is drawn as a placement preview ("ghost"), every material of it
// is tinted green or red and made see-through. A React context passes the tint
// down to every material without adding a prop to every component in between.
// null means: no tint, draw the real colors.
export const TintContext = createContext<string | null>(null);

export const WIRE_HEX: Record<WireColor, string> = {
  red: '#d12f2f',
  black: '#1d1f23',
  blue: '#2860c8',
  green: '#2f9e44',
  yellow: '#e7c21f',
  orange: '#e8772e',
  white: '#e9ecef',
};

// Real colors for the resistor color code.
export const BAND_HEX: Record<string, string> = {
  black: '#1b1b1b', brown: '#6b3a1e', red: '#c62828', orange: '#ef6c00',
  yellow: '#f2c200', green: '#2e7d32', blue: '#1565c0', violet: '#6a1b9a',
  grey: '#8a8a8a', white: '#f2f2f2', gold: '#c9a227',
};