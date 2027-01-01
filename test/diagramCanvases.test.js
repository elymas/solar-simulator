import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiagramCanvases } from '../src/play/DiagramCanvases.js';

function makeGL() {
  const loseContext = vi.fn();
  return {
    isContextLost: vi.fn(() => false),
    loseContext,
    getExtension: () => ({ loseContext }),
    UNPACK_FLIP_Y_WEBGL: 1,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 2,
    UNPACK_ALIGNMENT: 3,
    pixelStorei: vi.fn(),
  };
}

afterEach(() => vi.useRealTimers());

describe('short-lived canvases for the rocket and size diagrams', () => {
  it('reuses a blank surface, leaving no 2D image flags or comparison metadata', () => {
    vi.useFakeTimers();
    const surfaces = new DiagramCanvases();
    const gl = makeGL();
    const first = surfaces.take(document);
    first.dataset.count = '109';
    document.body.append(first);
    surfaces.release(first,gl);
    expect(first.isConnected).toBe(false);
    expect([first.width,first.height]).toEqual([1,1]);
    expect(first.dataset.count).toBeUndefined();
    expect(gl.pixelStorei.mock.calls).toEqual([[1,false],[2,false],[3,4]]);
    expect(surfaces.take(document)).toBe(first);
    vi.advanceTimersByTime(60001);
    expect(gl.loseContext).not.toHaveBeenCalled();
    surfaces.release(first,gl);
    vi.advanceTimersByTime(60001);
    expect(gl.loseContext).toHaveBeenCalledTimes(1);
    expect(surfaces.take(document)).not.toBe(first);
  });

  it('never lends a lost surface and keeps at most two idle surfaces', () => {
    const surfaces = new DiagramCanvases();
    const contexts = [makeGL(),makeGL(),makeGL()];
    const canvases = contexts.map(() => surfaces.take(document));
    canvases.forEach((canvas,i) => surfaces.release(canvas,contexts[i]));
    expect(contexts[2].loseContext).toHaveBeenCalledTimes(1);
    contexts[1].isContextLost.mockReturnValue(true);
    expect(surfaces.take(document)).toBe(canvases[0]);
    surfaces.release(canvases[0],contexts[0]);
    surfaces.clear();
    expect(contexts[0].loseContext).toHaveBeenCalledTimes(1);
    expect(contexts[1].loseContext).not.toHaveBeenCalled();
  });
});
