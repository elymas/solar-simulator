import * as THREE from 'three';

/**
 * OrbitalMechanics computes Keplerian orbital elements for planet positions.
 * Uses simplified Keplerian elements with Newton-Raphson iteration for
 * solving Kepler's equation.
 */
export class OrbitalMechanics {
  /**
   * Calculate the orbital position of a planet at a given simulation time.
   * @param {Object} planetData - Planet data containing orbital parameters.
   * @param {number} planetData.distanceDisplay - Semi-major axis in display units.
   * @param {number} planetData.orbitalPeriod - Orbital period in days.
   * @param {number} planetData.eccentricity - Orbital eccentricity (0 = circular).
   * @param {number} planetData.inclination - Orbital inclination in degrees.
   * @param {number} timeDays - Current simulation time in days.
   * @returns {{ x: number, y: number, z: number }} Position in display coordinates.
   */
  // @MX:ANCHOR: [AUTO] Every planet, dwarf, and satellite screen position routes through this — invariant orbital contract.
  // @MX:REASON: [AUTO] fan_in >= 3 (PlanetFactory._createPlanet + update + generateOrbitPath callers). Longitude of ascending node (Ω) and argument of periapsis (ω) are intentionally omitted, so all orbits share a node at angle 0; high-inclination/high-eccentricity dwarfs (Pluto, Eris) therefore render schematically. Accepted limitation per SPEC-SIM-001, not a defect.
  static calculatePosition(planetData, timeDays) {
    const { distanceDisplay: a, orbitalPeriod, eccentricity: e, inclination } = planetData;

    if (!orbitalPeriod || !a) {
      return { x: 0, y: 0, z: 0 };
    }

    // Mean anomaly: M = (2 * PI / T) * t
    const M = ((2 * Math.PI) / orbitalPeriod) * timeDays + THREE.MathUtils.degToRad(planetData.phaseDeg || 0);

    // Solve Kepler's equation: M = E - e * sin(E)
    // Using Newton-Raphson iteration
    const E = OrbitalMechanics._solveKepler(M, e);

    // Keep the focus at the Sun. Parameterising the display ellipse with E
    // preserves the physical period even for the magnified comet diagram.
    const drawE = planetData.displayEccentricity ?? e;
    const x = a * (Math.cos(E) - drawE);
    const z = a * Math.sqrt(1 - drawE * drawE) * Math.sin(E);

    // Apply inclination rotation around x-axis
    const incRad = THREE.MathUtils.degToRad(inclination || 0);
    const y = z * Math.sin(incRad);
    // +Y is north in Three.js. A prograde orbit starts toward -Z from
    // the +X node, in the same sense as Earth's positive Y spin.
    const zFinal = -z * Math.cos(incRad);

    return { x, y, z: zFinal };
  }

  /**
   * Solve Kepler's equation M = E - e * sin(E) using Newton-Raphson method.
   * @param {number} M - Mean anomaly in radians.
   * @param {number} e - Eccentricity.
   * @param {number} [maxIterations=10] - Maximum iterations for convergence.
   * @returns {number} Eccentric anomaly E in radians.
   */
  static _solveKepler(M, e, maxIterations = 10) {
    // Initial guess
    let E = M;

    for (let i = 0; i < maxIterations; i++) {
      const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= dE;

      // Converged when correction is negligible
      if (Math.abs(dE) < 1e-8) {
        break;
      }
    }

    return E;
  }

  /**
   * Generate an array of points along an elliptical orbit path.
   * Used for rendering orbit lines.
   * @param {Object} planetData - Planet data containing orbital parameters.
   * @param {number} [segments=128] - Number of segments for the orbit path.
   * @returns {Float32Array} Flat array of xyz positions.
   */
  static generateOrbitPath(planetData, segments = 128) {
    const { distanceDisplay: a, eccentricity: e, inclination } = planetData;

    if (!a) {
      return new Float32Array(0);
    }

    const ecc = planetData.displayEccentricity ?? e ?? 0;
    const incRad = THREE.MathUtils.degToRad(inclination || 0);
    const positions = new Float32Array(segments * 3);

    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;

      // Elliptical radius at this angle (using polar equation of ellipse)
      const r = (a * (1 - ecc * ecc)) / (1 + ecc * Math.cos(angle));

      const x = r * Math.cos(angle);
      const z = r * Math.sin(angle);

      // Apply inclination
      positions[i * 3] = x;
      positions[i * 3 + 1] = z * Math.sin(incRad);
      positions[i * 3 + 2] = -z * Math.cos(incRad);
    }

    return positions;
  }
}
