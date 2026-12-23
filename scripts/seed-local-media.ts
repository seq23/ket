import { readFile } from 'node:fs/promises';
import { getPlatformProxy } from 'wrangler';
import { ENDING_PRODUCTS, PROTECTED_EPISODES } from '../src/billing/products';

async function seed() {
  const proxy = await getPlatformProxy<{ MEDIA: R2Bucket }>({ remoteBindings: false, envFiles: [] });
  try {
    const items = [...ENDING_PRODUCTS.map(({ item }) => item), ...PROTECTED_EPISODES];
    await Promise.all(items.map(async (item) => {
      const file = `${item.id}.mp4`;
      await proxy.env.MEDIA.put(file, await readFile(`assets/placeholder-media/${file}`));
    }));
    console.log(`Seeded ${items.length} protected clips into local R2`);
  } finally {
    await proxy.dispose();
  }
}
void seed();
