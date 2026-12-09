// Real-time camera-space 3D surface normal relighting renderer

export class NormalRelighter {
  constructor(canvas, albedoImg, normalsImg, size = 256) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.size = size;
    this.canvas.width = size;
    this.canvas.height = size;

    this.albedoData = this._sampleImage(albedoImg, size);
    this.normalsData = this._sampleImage(normalsImg, size);
    this.outputImgData = this.ctx.createImageData(size, size);

    // Pre-decode surface normals from Nano Banana 3 RGB encoding:
    // R = (1 - nx)/2 * 255  => nx = 1 - 2*(R/255)
    // G = (1 + ny)/2 * 255  => ny = 2*(G/255) - 1
    // B = (1 + nz)/2 * 255  => nz = 2*(B/255) - 1
    const count = size * size;
    this.nx = new Float32Array(count);
    this.ny = new Float32Array(count);
    this.nz = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const p = i * 4;
      let x = 1.0 - 2.0 * (this.normalsData[p] / 255.0);
      let y = 2.0 * (this.normalsData[p + 1] / 255.0) - 1.0;
      let z = 2.0 * (this.normalsData[p + 2] / 255.0) - 1.0;
      const len = Math.hypot(x, y, z) || 1.0;
      this.nx[i] = x / len;
      this.ny[i] = y / len;
      this.nz[i] = z / len;
    }

    this.showNormalsOnly = false;
    this.light = { x: 0.55, y: 0.45, z: 0.7 };
    this.render();
  }

  _sampleImage(img, size) {
    const off = document.createElement("canvas");
    off.width = size;
    off.height = size;
    const octx = off.getContext("2d");
    octx.drawImage(img, 0, 0, size, size);
    return octx.getImageData(0, 0, size, size).data;
  }

  setLightFromPointer(normX, normY) {
    // normX, normY in [-1, 1] where +y is up
    const x = Math.max(-1, Math.min(1, normX));
    const y = Math.max(-1, Math.min(1, normY));
    const z = 0.72;
    const len = Math.hypot(x, y, z) || 1;
    this.light.x = x / len;
    this.light.y = y / len;
    this.light.z = z / len;
  }

  setShowNormals(flag) {
    this.showNormalsOnly = Boolean(flag);
  }

  render() {
    const out = this.outputImgData.data;
    const count = this.size * this.size;

    if (this.showNormalsOnly) {
      out.set(this.normalsData);
      this.ctx.putImageData(this.outputImgData, 0, 0);
      return;
    }

    const lx = this.light.x;
    const ly = this.light.y;
    const lz = this.light.z;
    const alb = this.albedoData;

    // Half-vector with view = (0, 0, 1)
    let hx = lx;
    let hy = ly;
    let hz = lz + 1.0;
    const hlen = Math.hypot(hx, hy, hz) || 1.0;
    hx /= hlen;
    hy /= hlen;
    hz /= hlen;

    for (let i = 0; i < count; i++) {
      const p = i * 4;
      const nx = this.nx[i];
      const ny = this.ny[i];
      const nz = this.nz[i];

      const ndotl = Math.max(0.0, nx * lx + ny * ly + nz * lz);
      const ndoth = Math.max(0.0, nx * hx + ny * hy + nz * hz);
      const spec = Math.pow(ndoth, 18.0) * 0.22;
      const rim = Math.pow(Math.max(0.0, 1.0 - Math.max(0.0, nz)), 2.2) * 0.14;

      // Warm golden-hour diffuse + soft cool coastal ambient
      const ambR = 0.38;
      const ambG = 0.41;
      const ambB = 0.48;

      const litR = ambR + ndotl * 0.88 + spec * 1.1 + rim * 0.95;
      const litG = ambG + ndotl * 0.78 + spec * 0.9 + rim * 0.65;
      const litB = ambB + ndotl * 0.64 + spec * 0.65 + rim * 0.35;

      out[p] = Math.min(255, alb[p] * litR);
      out[p + 1] = Math.min(255, alb[p + 1] * litG);
      out[p + 2] = Math.min(255, alb[p + 2] * litB);
      out[p + 3] = alb[p + 3];
    }

    this.ctx.putImageData(this.outputImgData, 0, 0);
  }
}
