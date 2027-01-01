// A second launch must never use a lost context. Creating a fresh context
// for every tap also exhausts WebKit's budget before garbage collection.
// Keep at most the two blank surfaces needed for a two-row comparison.
// Scenes, renderer state and textures are disposed on every close.
export class DiagramCanvases {
  constructor() {
    this.idle = [];
  }

  take(doc) {
    while (this.idle.length) {
      const { canvas, gl } = this.idle.pop();
      if (!gl.isContextLost()) return canvas;
    }
    return doc.createElement('canvas');
  }

  release(canvas, gl) {
    canvas.remove();
    if (gl.isContextLost()) return;
    if (this.idle.length === 2) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return;
    }
    // Three's resetState leaves image upload flags intact. A new renderer
    // initializes 3D textures before its first image upload. WebGL rejects
    // those initializations if a previous 2D image left either flag set.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    // Avoid keeping full-size buffers or the previous activity's attributes.
    canvas.width = canvas.height = 1;
    for (const key of Object.keys(canvas.dataset)) delete canvas.dataset[key];
    canvas.hidden = false;
    this.idle.push({ canvas, gl });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.clear(), 60000);
  }

  clear() {
    clearTimeout(this.timer);
    for (const { gl } of this.idle) {
      if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    this.idle.length = 0;
  }
}
