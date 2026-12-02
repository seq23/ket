import { copyFile, mkdir, readdir } from 'node:fs/promises';

const source = new URL('../assets/placeholder-media/', import.meta.url);
const target = new URL('../dist/media/', import.meta.url);
await mkdir(target, { recursive: true });
await Promise.all((await readdir(source)).filter((file) => /-ending-\d+\.mp4$/.test(file)).map((file) =>
  copyFile(new URL(file, source), new URL(file, target))));
