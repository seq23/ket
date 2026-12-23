// Placeholder icon, adaptive icon and splash, marked DRAFT so none can be mistaken for the real brand art.
import sharp from 'sharp';

const ink = '#16121d';
const gold = '#f4c76b';
const mark = (size, { background = true, scale = 1 } = {}) => {
  const box = size * scale;
  const offset = (size - box) / 2;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    ${background ? `<rect width="${size}" height="${size}" fill="${ink}"/>` : ''}
    <g transform="translate(${offset} ${offset}) scale(${scale})">
      <text x="${size / 2}" y="${size * 0.56}" font-family="Helvetica, Arial, sans-serif" font-weight="800" font-size="${size * 0.34}"
        letter-spacing="${size * 0.02}" text-anchor="middle" fill="${gold}">KET</text>
      <text x="${size / 2}" y="${size * 0.7}" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${size * 0.09}"
        letter-spacing="${size * 0.02}" text-anchor="middle" fill="#ffffff">DRAFT</text>
    </g></svg>`);
};

await sharp(mark(1024)).png().toFile('assets/icons/icon.png');
await sharp(mark(1024, { background: false, scale: 0.62 })).png().toFile('assets/icons/adaptive-icon.png');
await sharp(mark(1024, { background: false, scale: 0.5 })).png().toFile('assets/icons/splash-icon.png');
