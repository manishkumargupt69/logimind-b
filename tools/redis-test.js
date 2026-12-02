const { createClient } = require('redis');

const urls = [
  { label: 'Dev       (DB 0)', url: 'redis://127.0.0.1:6379/0' },
  { label: 'Staging   (DB 1)', url: 'redis://127.0.0.1:6379/1' },
  { label: 'Prod      (DB 2)', url: 'redis://127.0.0.1:6379/2' },
];

async function test({ label, url }) {
  const client = createClient({ url, socket: { connectTimeout: 5000, reconnectStrategy: false } });
  client.on('error', () => {}); // suppress default error log
  try {
    await client.connect();
    const pong = await client.ping();
    console.log(`✅  ${label} → ${pong}`);
  } catch (e) {
    console.log(`❌  ${label} → FAIL: ${e.message}`);
  } finally {
    await client.quit().catch(() => {});
  }
}

(async () => {
  console.log('Testing Redis connections...\n');
  for (const entry of urls) await test(entry);
  console.log('\nDone.');
})();
