import * as THREE from 'three';
import { AURORA_DEFAULTS } from '../utils/constants.js';

// --- pure helpers (unit-tested; no WebGL) ---

// @MX:ANCHOR: [AUTO] Capability, never user agent. SPEC-MOBILE-001 REQ-MOB-201/202
// retired the user-agent render gate everywhere else (decideQualityTier reads real
// device signals); this function was the last holdout, so every phone — flagship
// included — got the fallback. The old fallback was a camera-facing sprite scaled
// to 0.9x earthRadius and parked INSIDE the globe, which occluded Earth rather
// than decorating it, so it is gone rather than repaired: the frame-budget ladder
// already sheds 'aurora' as its first step under load, which is the real safety net.
// @MX:REASON: [AUTO] Re-introducing a user-agent branch here silently downgrades
// every phone again, and that regression is invisible in jsdom.
/**
 * @param {{isLowEnd?:boolean}} caps - isLowEnd is decideQualityTier's 'constrained' verdict.
 * @returns {'shader'|'none'}
 */
export function selectAuroraTier({ isLowEnd = false } = {}) {
  return isLowEnd ? 'none' : 'shader';
}

/**
 * Night-side visibility (REQ-620): 1 where the surface faces away from the sun, 0 on
 * the lit side and at the terminator. Mirrors the shader's dot(normal, sunDir) fade.
 * @param {THREE.Vector3} normal
 * @param {THREE.Vector3} sunDir
 * @returns {number} 0..1
 */
export function nightSideVisibility(normal, sunDir) {
  const d = normal.clone().normalize().dot(sunDir.clone().normalize());
  return Math.max(0, Math.min(1, -d));
}

/**
 * Earth's rotation axis tilted off +Y by the axial tilt (around Z, matching EarthRig's
 * earth.rotation.z tilt), so the auroral oval sits over the true geographic pole.
 * @param {number} tiltDeg
 * @param {boolean} [north=true]
 * @returns {THREE.Vector3} unit vector
 */
export function poleAxis(tiltDeg, north = true) {
  const t = THREE.MathUtils.degToRad(tiltDeg);
  const v = new THREE.Vector3(-Math.sin(t), Math.cos(t), 0);
  return north ? v : v.multiplyScalar(-1);
}

// --- visual effect (not unit-tested; additive noise curtain / billboard fallback) ---

const VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying float vUp;
  varying float vArc;
  // cheap value noise
  float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p); vec2 f = fract(p);
    float a = hash(i), b = hash(i+vec2(1.,0.)), c = hash(i+vec2(0.,1.)), d = hash(i+vec2(1.,1.));
    vec2 u = f*f*(3.-2.*f);
    return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);
  }
  void main(){
    vUp = uv.y;
    vec3 p = position;
    // Circular coordinates give both ends of the mesh identical noise.
    vArc = uv.x * 6.2831853;
    vec2 ring = vec2(cos(vArc),sin(vArc));
    float wave = noise(5.0 * ring + vec2(uTime * .28, 0.0));
    float folds = noise(11.0 * ring - vec2(0.0, uTime * .36));
    p.xz += ring * ((wave - .5) * 9.0 + (folds - .5) * 4.0) * uv.y;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  varying vec3 vWorldPos;
  varying float vUp;
  varying float vArc;
  void main(){
    // vUp is uv.y (always written as 0..1 in the vertex buffer), but perspective-
    // correct varying interpolation can still hand the fragment stage a value a
    // hair outside [0,1] (float rounding at the seam/edges). pow() with a
    // non-integer exponent is undefined for a negative base, and on real
    // hardware that undefined result was NaN -- which bloom's blur convolution
    // then smeared across every neighboring pixel, turning one bad fragment
    // into a solid black block covering the whole curtain (root-caused via a
    // live WebGL bisection: the artifact vanished the instant this clamp was
    // added, confirmed on real hardware, not reproducible from source review
    // alone).
    float vUpC = clamp(vUp, 0.0, 1.0);
    // green core -> magenta/violet tips
    vec3 col = mix(vec3(0.1, 1.0, 0.4), vec3(0.7, 0.2, 1.0), pow(vUpC, 1.5));
    // A soft base and separate, undulating rays keep the polar light
    // translucent even at the near edge of the globe.
    float arc = vArc + .018 * sin(uTime + 4.0 * vArc);
    float rays = .65 + .22 * sin(arc * 25.0) + .13 * sin(arc * 69.0);
    float height = .74 + .12 * sin(arc * 9.0 + uTime) + .13 * sin(arc * 17.0);
    float alpha = smoothstep(.0,.19,vUpC) * (1.0 - smoothstep(.18,height,vUpC)) * rays * .74;
    // night-side only: invisible on the sun-facing hemisphere.
    float night = clamp(-dot(normalize(vWorldPos), normalize(uSunDir)), 0.0, 1.0);
    gl_FragColor = vec4(col * night, alpha * night);
  }
`;

export class AuroraEffect {
  /**
   * @param {Object} [opts]
   * @param {'shader'|'billboard'} [opts.tier]
   * @param {number} [opts.earthRadius]
   * @param {THREE.Vector3} [opts.sunDirection]
   */
  constructor({ tier = 'shader', earthRadius = 100, sunDirection } = {}) {
    this.tier = tier;
    this._earthRadius = earthRadius;
    this._sunDir = (sunDirection || new THREE.Vector3(1, 0, 0.35)).clone().normalize();
    this.group = new THREE.Group();
    this.group.name = 'auroraEffect';
    this._uniforms = { uTime: { value: 0 }, uSunDir: { value: this._sunDir } };
    this._elapsed = 0;
    this._build();
  }

  _build() {
    if (this.tier === 'none') return; // constrained device: no aurora at all.
    const colatitudeDeg = 90 - AURORA_DEFAULTS.polarLatitudeDeg; // ring sits this far from the pole
    const colatRad = THREE.MathUtils.degToRad(colatitudeDeg);
    for (const north of [true, false]) {
      const mesh = this._buildCurtain(colatRad);
      this._orient(mesh, north);
      this.group.add(mesh);
    }
  }

  /**
   * Builds the curtain as a radially-extruded spherical band (a cone-frustum
   * shell), not a cylinder. A cylinder has a constant radius from a straight
   * axis, so it only touches Earth's sphere at one height; everywhere else it
   * either clips inside the globe or floats away from it. Here every vertex
   * sits along its own base-ring direction `dir`, at distance
   * `earthRadius + t * height` from Earth's center, so the foot ring
   * (t=0) is always exactly flush with the sphere's surface and the curtain
   * flares straight outward from there.
   * @param {number} colatRad - colatitude (angle from the pole axis) in radians.
   */
  _buildCurtain(colatRad) {
    const r = this._earthRadius;
    const segments = AURORA_DEFAULTS.curtainSegments;
    const heightSegments = 8;
    const height = AURORA_DEFAULTS.height;
    const cols = segments + 1; // +1 to duplicate the seam vertex for clean UV wrap
    const rows = heightSegments + 1;

    const positions = new Float32Array(rows * cols * 3);
    const uvs = new Float32Array(rows * cols * 2);
    const indices = [];

    const sinColat = Math.sin(colatRad);
    const cosColat = Math.cos(colatRad);

    for (let j = 0; j < rows; j++) {
      const t = j / heightSegments;
      const radius = r + t * height;
      for (let i = 0; i < cols; i++) {
        const phi = (i / segments) * Math.PI * 2;
        const dirX = sinColat * Math.cos(phi);
        const dirY = cosColat;
        const dirZ = sinColat * Math.sin(phi);
        const vi = j * cols + i;
        positions[vi * 3] = dirX * radius;
        positions[vi * 3 + 1] = dirY * radius;
        positions[vi * 3 + 2] = dirZ * radius;
        uvs[vi * 2] = i / segments;
        uvs[vi * 2 + 1] = t;
      }
    }

    // Two triangles per grid quad, wound so the computed normal faces outward
    // (away from Earth's center) rather than into the globe.
    for (let j = 0; j < heightSegments; j++) {
      for (let i = 0; i < segments; i++) {
        const a = j * cols + i;
        const b = j * cols + i + 1;
        const c = (j + 1) * cols + i;
        const d = (j + 1) * cols + i + 1;
        indices.push(a, c, b, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      uniforms: this._uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    return new THREE.Mesh(geo, mat);
  }

  _orient(mesh, north) {
    const axis = poleAxis(AURORA_DEFAULTS.axialTiltDeg, north);
    // Curtain vertices already encode their full position relative to Earth's
    // center (see _buildCurtain), since this.group sits at Earth's own center.
    // Only the rotation aligning local +Y (the untilted pole axis the geometry
    // was built in) to the real tilted axis is needed.
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
  }

  /**
   * @param {number} dt - Frame delta in seconds.
   */
  update(dt) {
    this._elapsed += dt;
    this._uniforms.uTime.value = this._elapsed;
  }

  /** @param {THREE.Vector3} dir */
  setSunDirection(dir) {
    this._sunDir.copy(dir).normalize();
  }

  /** @param {boolean} v */
  setVisible(v) {
    this.group.visible = v;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }
}
