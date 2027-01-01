// Original teaching illustrations. These maps emphasize distinguishing
// features, not geographical locations. Rebuild with scripts/render-models.mjs.
export const MODEL_KEYS = [
  'ceres', 'pluto', 'haumea', 'makemake', 'eris',
  'phobos', 'deimos', 'io', 'europa', 'ganymede', 'callisto',
  'mimas', 'enceladus', 'tethys', 'dione', 'rhea', 'titan', 'iapetus',
  'charon', 'titania', 'oberon', 'miranda', 'triton', 'proteus', 'nereid',
];

export const MODEL_MAPS = Object.fromEntries(MODEL_KEYS.map(key => [key, 'textures/models/' + key + '.webp']));

export function shapeModel(key, mesh) {
  if (key === 'haumea') mesh.scale.set(1.42, .74, .92);
  if (key === 'phobos' || key === 'deimos') mesh.scale.set(1.2, .87, .9);
  if (!['proteus', 'phobos', 'deimos'].includes(key)) return;
  const coords = mesh.geometry.attributes.position;
  const radius = mesh.geometry.parameters.radius;
  for (let i = 0; i < coords.count; i++) {
    const x = coords.getX(i) / radius;
    const y = coords.getY(i) / radius;
    const z = coords.getZ(i) / radius;
    const box = 1 / Math.pow(x ** 4 + y ** 4 + z ** 4, .25);
    const terrain = Math.sin(x * 9 + z * 2) * Math.sin(z * 6 - y * 5);
    const r = radius * (key === 'proteus' ? .9 * box + .02 * terrain : 1 + .062 * terrain);
    coords.setXYZ(i, r*x, r*y, r*z);
  }
  mesh.geometry.computeVertexNormals();
}
