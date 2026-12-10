import { config } from './config.js';
import { createApp } from './app.js';
import { createRepository } from './storage/index.js';

async function main() {
  const repo = createRepository();
  const app = await createApp(repo);

  const server = app.listen(config.port, () => {
    console.log(`[RE:FOUND AI] API server listening on http://localhost:${config.port}`);
    console.log(`[RE:FOUND AI] Storage mode: ${repo.backendName}`);
    console.log(`[RE:FOUND AI] Root .env detected: ${config.envFileFound ? 'yes' : 'no'}`);
    console.log(
      `[RE:FOUND AI] AI mode: ${
        config.geminiApiKey
          ? `LIVE_GEMINI (${config.geminiModel})`
          : 'DETERMINISTIC_FALLBACK (set GEMINI_API_KEY in .env for live multimodal Gemini)'
      }`,
    );
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `[RE:FOUND AI] Port ${config.port} is already in use (EADDRINUSE). Another backend instance may already be running.`,
      );
      console.error(
        `[RE:FOUND AI] Check http://localhost:${config.port}/api/health, stop the existing backend process cleanly, or start with a different PORT.`,
      );
      process.exit(1);
    }
    console.error('[RE:FOUND AI] Server error:', err.message);
    process.exit(1);
  });
}

main().catch((err) => {
  console.error('[RE:FOUND AI] Failed to start server:', err);
  process.exit(1);
});
