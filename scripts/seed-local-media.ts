import { readFile } from 'node:fs/promises';
import { getPlatformProxy } from 'wrangler';
import { ENDING_PRODUCTS } from '../src/billing/products';

async function seed() {
  const proxy = await getPlatformProxy<{ MEDIA: R2Bucket }>({ remoteBindings: false, envFiles: [] });
  try {
    await Promise.all(ENDING_PRODUCTS.map(async ({ item }) => {
      const file = `${item.id}.mp4`;
      await proxy.env.MEDIA.put(file, await readFile(`assets/placeholder-media/${file}`));
    }));
    console.log(`Seeded ${ENDING_PRODUCTS.length} ending clips into local R2`);
  } finally {
    await proxy.dispose();
  }
}
void seed();
