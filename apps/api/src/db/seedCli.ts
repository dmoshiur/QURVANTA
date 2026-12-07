import { getStore } from './index.js';
import { ensureSeedData } from './seed.js';

async function main() {
  const force = process.argv.includes('--force');
  const store = getStore();
  await ensureSeedData(store, { force });
  console.log(`Seed complete (mode=${store.mode}, force=${force}).`);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
