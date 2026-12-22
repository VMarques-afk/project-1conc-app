import { execFile } from 'node:child_process';
import path from 'node:path';
import { type Plugin, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Plugin EXCLUSIVO de desenvolvimento interno (zero código enviado ao bundle dos alunos):
 * Sempre que qualquer arquivo em src/ ou supabase/ evolui durante o `npm run dev`,
 * atualiza silenciosamente o Grafo, o .canvas e o .base no Vault Obsidian (01-projetos/Project-1Conc).
 */
function internalObsidianDevSyncPlugin(): Plugin {
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const triggerSync = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const scriptPath = path.resolve(process.cwd(), 'scripts/syncObsidianDevBrain.ts');
      execFile(process.execPath, [scriptPath], (err) => {
        if (err) {
          // Silencioso caso o Vault não exista na máquina atual
        }
      });
    }, 600);
  };

  return {
    name: 'internal-obsidian-dev-brain-sync',
    apply: 'serve', // Roda SOMENTE no servidor local de desenvolvimento, nunca no bundle final
    configureServer(server) {
      triggerSync();
      server.watcher.on('add', (file) => {
        if (file.includes('src') || file.includes('supabase')) triggerSync();
      });
      server.watcher.on('change', (file) => {
        if (file.includes('src') || file.includes('supabase')) triggerSync();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), internalObsidianDevSyncPlugin()],
});
