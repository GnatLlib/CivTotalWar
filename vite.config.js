import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url)).replaceAll('\\', '/');
// The Claude app sets PORT when 5173 is taken, so each worktree can run its own copy of the game.
const port = Number(process.env.PORT);

export default defineConfig({
  server: {
    port: port || 5173,
    strictPort: !!port,
    // Worktrees live inside this folder; edits there belong to someone else's dev server.
    watch: { ignored: [`${root}.claude/worktrees/**`] },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
