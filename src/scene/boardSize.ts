// The outline of the board in pitch units, shared by the 3D code.
// It leaves a small margin around the outermost holes.
const minX = -2;
const maxX = 64;
const minZ = -4.5;
const maxZ = 15.5;

export const BOARD = {
  minX,
  maxX,
  minZ,
  maxZ,
  width: maxX - minX,
  depth: maxZ - minZ,
  centerX: (minX + maxX) / 2,
  centerZ: (minZ + maxZ) / 2,
  // the center channel runs between z = 5 and z = 6
  channelMinZ: 5,
  channelMaxZ: 6,
  // plastic thickness: the body below the channel, and the raised top layer
  bodyHeight: 2.4,
  topHeight: 0.6,
};