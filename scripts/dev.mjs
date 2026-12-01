// npm run dev -- <gameId> [port]   Serves one game, as each game opens on its own (default port 3100, or the next free one).
import { createServer } from 'vite';

process.env.GAME_ID = process.argv[2] ?? process.env.GAME_ID;
const port = Number(process.argv[3]) || undefined;
const server = await createServer({
  configFile: 'vite.config.ts',
  ...(port && { server: { port, strictPort: true } }),
});
await server.listen();
console.log(`\n  ${process.env.GAME_ID}`);
server.printUrls();
