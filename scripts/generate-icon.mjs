import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZE = 256;
const SS = 2; // 2x supersampling for crisp anti-aliasing
const W = SIZE * SS;
const H = SIZE * SS;

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function clamp(v, min = 0, max = 1) {
  return v < min ? min : v > max ? max : v;
}

function mix(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function blendPixel(buf, idx, color, alpha) {
  const a = clamp(alpha);
  if (a <= 0) return;
  const inv = 1 - a;
  const dstA = buf[idx + 3] / 255;
  const outA = a + dstA * inv;
  if (outA <= 0) return;
  buf[idx] = Math.round((color[0] * a + buf[idx] * dstA * inv) / outA);
  buf[idx + 1] = Math.round((color[1] * a + buf[idx + 1] * dstA * inv) / outA);
  buf[idx + 2] = Math.round((color[2] * a + buf[idx + 2] * dstA * inv) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function roundedRectSdf(px, py, halfW, halfH, r) {
  const qx = Math.abs(px) - halfW + r;
  const qy = Math.abs(py) - halfH + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

const bgDark = hexToRgb('#141318');
const bgCenter = hexToRgb('#201D28');
const honeydew = hexToRgb('#F6FFEA');
const softPeach = hexToRgb('#FFDE96');
const coralGlow = hexToRgb('#FA855A');
const skyBlue = hexToRgb('#62C4DA');
const sunDeep = hexToRgb('#E29D62');
const coralDeep = hexToRgb('#C85A3B');

// Supersampled buffer
const hi = new Uint8ClampedArray(W * H * 4);

const cx = W / 2;
const cy = H / 2;
const halfBox = 240; // slight outer padding inside 512x512
const cornerRadius = 104;

// Orbit geometry (at 512px scale)
const orbitR = 148;
const orbitStroke = 7;
const outerOrbitR = 198;
const outerOrbitStroke = 2.5;
const sunR = 62;
const planetAngle = -0.66; // upper-right
const planetX = cx + Math.cos(planetAngle) * orbitR;
const planetY = cy + Math.sin(planetAngle) * orbitR;
const planetR = 30;
const planetGapR = 44;

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const idx = (y * W + x) * 4;
    const dx = x + 0.5 - cx;
    const dy = y + 0.5 - cy;
    const dist = Math.hypot(dx, dy);

    // 1. Rounded square mask
    const rectDist = roundedRectSdf(dx, dy, halfBox, halfBox, cornerRadius);
    const maskAlpha = clamp(0.5 - rectDist);
    if (maskAlpha <= 0) continue;

    // Warm subtle radial background
    const bgT = clamp(dist / (halfBox * 1.15));
    const bgCol = mix(bgCenter, bgDark, bgT * bgT);
    blendPixel(hi, idx, bgCol, maskAlpha);

    // 2. Subtle hairline inner border
    const borderDist = Math.abs(rectDist + 3);
    const borderAlpha = clamp(1.2 - borderDist / 1.8) * 0.16 * maskAlpha;
    if (borderAlpha > 0) {
      blendPixel(hi, idx, honeydew, borderAlpha);
    }

    // 3. Soft editorial ambient sun warmth (matte, no neon)
    const haloT = clamp(1 - dist / 215);
    if (haloT > 0) {
      const haloAlpha = haloT * haloT * 0.16 * maskAlpha;
      blendPixel(hi, idx, softPeach, haloAlpha);
    }

    // 4. Outer delicate orbit hairline
    const outerRingDist = Math.abs(dist - outerOrbitR);
    const outerAlpha = clamp(1 - outerRingDist / outerOrbitStroke) * 0.14 * maskAlpha;
    if (outerAlpha > 0) {
      blendPixel(hi, idx, honeydew, outerAlpha);
    }

    // 5. Primary Sky Blue orbit ring (#62C4DA)
    const orbitDist = Math.abs(dist - orbitR);
    const pDist = Math.hypot(x + 0.5 - planetX, y + 0.5 - planetY);
    const cutMask = clamp((pDist - planetGapR) / 2 + 0.5);
    const orbitAlpha = clamp(1.1 - orbitDist / (orbitStroke * 0.5)) * 0.88 * cutMask * maskAlpha;
    if (orbitAlpha > 0) {
      blendPixel(hi, idx, skyBlue, orbitAlpha);
    }

    // 6. Sun delicate hairline ring
    const sunRingDist = Math.abs(dist - (sunR + 18));
    const sunRingAlpha = clamp(1 - sunRingDist / 1.8) * 0.34 * maskAlpha;
    if (sunRingAlpha > 0) {
      blendPixel(hi, idx, softPeach, sunRingAlpha);
    }

    // 7. Central Sun (#FFDE96 matte ceramic shading)
    const sunAlpha = clamp(0.5 - (dist - sunR)) * maskAlpha;
    if (sunAlpha > 0) {
      const lx = x + 0.5 - (cx - sunR * 0.34);
      const ly = y + 0.5 - (cy - sunR * 0.34);
      const shadeT = clamp(Math.hypot(lx, ly) / (sunR * 1.48));
      let sunCol = shadeT < 0.45
        ? mix(mix(honeydew, softPeach, 0.55), softPeach, shadeT / 0.45)
        : mix(softPeach, sunDeep, (shadeT - 0.45) / 0.55);
      // subtle coral warmth at extreme bottom-right edge
      if (shadeT > 0.78) {
        sunCol = mix(sunCol, coralGlow, ((shadeT - 0.78) / 0.22) * 0.28);
      }
      blendPixel(hi, idx, sunCol, sunAlpha);
    }

    // 8. Orbital Planet Dot (#FA855A matte ceramic shading)
    const planetAlpha = clamp(0.5 - (pDist - planetR)) * maskAlpha;
    if (planetAlpha > 0) {
      const plx = x + 0.5 - (planetX - planetR * 0.32);
      const ply = y + 0.5 - (planetY - planetR * 0.32);
      const pShadeT = clamp(Math.hypot(plx, ply) / (planetR * 1.45));
      const pCol = pShadeT < 0.4
        ? mix(mix(softPeach, coralGlow, 0.45), coralGlow, pShadeT / 0.4)
        : mix(coralGlow, coralDeep, (pShadeT - 0.4) / 0.6);
      blendPixel(hi, idx, pCol, planetAlpha);
    }
  }
}

// Downsample 2x -> 256x256
const rgba = new Uint8Array(SIZE * SIZE * 4);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const si = ((y * SS + sy) * W + (x * SS + sx)) * 4;
        const sa = hi[si + 3] / 255;
        r += hi[si] * sa;
        g += hi[si + 1] * sa;
        b += hi[si + 2] * sa;
        a += sa;
      }
    }
    const di = (y * SIZE + x) * 4;
    if (a > 0) {
      rgba[di] = Math.round(r / a);
      rgba[di + 1] = Math.round(g / a);
      rgba[di + 2] = Math.round(b / a);
      rgba[di + 3] = Math.round((a / (SS * SS)) * 255);
    }
  }
}

// CRC32 helper for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, pixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIcoFromPng(pngBuf) {
  // ICONDIR (6 bytes) + ICONDIRENTRY (16 bytes) + PNG payload
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = ICO
  header.writeUInt16LE(1, 4); // count: 1 image

  header[6] = 0; // width: 0 means 256
  header[7] = 0; // height: 0 means 256
  header[8] = 0; // color palette
  header[9] = 0; // reserved
  header.writeUInt16LE(1, 10); // color planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(pngBuf.length, 14); // image data size
  header.writeUInt32LE(22, 18); // offset of image data

  return Buffer.concat([header, pngBuf]);
}

const outDir = path.resolve(process.cwd(), 'build');
fs.mkdirSync(outDir, { recursive: true });

const png = encodePng(SIZE, SIZE, rgba);
const ico = encodeIcoFromPng(png);

const pngPath = path.join(outDir, 'icon.png');
const icoPath = path.join(outDir, 'icon.ico');
fs.writeFileSync(pngPath, png);
fs.writeFileSync(icoPath, ico);

console.log(`Generated ${pngPath} (${png.length} bytes)`);
console.log(`Generated ${icoPath} (${ico.length} bytes)`);
