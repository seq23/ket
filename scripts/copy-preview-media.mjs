import { copyFile, mkdir } from 'node:fs/promises';
import { ENDING_PRODUCTS, PROTECTED_EPISODES } from '../src/billing/products.ts';

const source = new URL('../assets/placeholder-media/', import.meta.url);
const target = new URL('../dist/media/', import.meta.url);
await mkdir(target, { recursive: true });
const items = [...ENDING_PRODUCTS.map(({ item }) => item), ...PROTECTED_EPISODES];
await Promise.all(items.map(({ id }) => copyFile(new URL(`${id}.mp4`, source), new URL(`${id}.mp4`, target))));
console.log(`Copied ${items.length} protected clips into the web review export`);
