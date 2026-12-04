import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** logic.js stays plain CommonJS so `node test.js` runs it directly; the browser build gets ES exports. */
const domainLogic = (): Plugin => ({
  name: 'domain-logic-esm',
  enforce: 'pre',
  transform(code, id) {
    if (!/[\\/]logic\.js$/.test(id.split('?')[0]) || id.includes('node_modules')) return;
    const m = code.match(/if \(typeof module !== 'undefined'\) \{\s*module\.exports = (\{[\s\S]*?\});\s*\}/);
    if (!m) throw new Error('logic.js: module.exports block not found');
    return { code: code.replace(m[0], () => `export ${m[1]};`), map: null };
  },
});

export default defineConfig({ base: './', plugins: [domainLogic(), react(), viteSingleFile()] });
