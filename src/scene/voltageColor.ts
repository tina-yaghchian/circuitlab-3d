// The color scale for voltages: blue at the lowest, teal in the middle, amber at
// the highest. Blue and amber stay easy to tell apart for people with the common
// forms of color blindness, unlike red and green.
import * as THREE from 'three';

const LOW = '#2459b8';
const MIDDLE = '#2bb3a6';
const HIGH = '#f09a2a';

// A wire that is not connected to the battery has no voltage: neutral grey.
export const NO_VOLTAGE = '#6b7280';
export const SHORT_CIRCUIT = '#e5484d';

// The same three colors as a CSS gradient, for the legend in the View panel.
export const VOLTAGE_GRADIENT = `linear-gradient(to right, ${LOW}, ${MIDDLE}, ${HIGH})`;

// fraction runs from 0 (lowest voltage) to 1 (highest).
export function voltageColor(fraction: number): string {
  const color = new THREE.Color();
  if (fraction < 0.5) color.lerpColors(new THREE.Color(LOW), new THREE.Color(MIDDLE), fraction * 2);
  else color.lerpColors(new THREE.Color(MIDDLE), new THREE.Color(HIGH), fraction * 2 - 1);
  return `#${color.getHexString()}`;
}