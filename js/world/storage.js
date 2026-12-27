// Edições do jogador, uma chave de armazenamento por pedaço: salvar custa O(pedaços alterados),
// não O(mundo inteiro) como no formato antigo. O terreno em si nunca é gravado (é determinístico).
import { CS, H, vox, SOLID } from './blocks.js';
import { LEGACY_OFF, heightAt, legacyHeight } from './worldgen.js';

const PREFIX = 'cachocraft3d-v2:', LEGACY_KEY = 'cachocraft3d-world-v1', DONE_KEY = 'cachocraft3d-v2-migrated';

export function createStorage(storage) {
  const edits = new Map(), dirty = new Set();
  const bucket = key => { let m = edits.get(key); if (!m) edits.set(key, m = new Map()); return m; };
  function record(x, y, z, b) {
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), key = cx + ',' + cz;
    bucket(key).set(vox(x - cx * CS, y, z - cz * CS), b);
    dirty.add(key);
  }
  // Converte o mundo fixo 128×48×128. Construções são mantidas; buracos só onde o relevo não mudou,
  // senão uma escavação antiga viraria uma bolha de ar dentro do lago novo.
  function migrate() {
    const raw = storage.getItem(LEGACY_KEY);
    if (!raw || storage.getItem(DONE_KEY)) return 0;
    let n = 0;
    for (const [k, b] of Object.entries(JSON.parse(raw))) {
      const i = +k, z = i % 128, y = Math.floor(i / 128) % 48, x = Math.floor(i / (128 * 48));
      if (!SOLID[b] && heightAt(x, z) !== legacyHeight(x, z) + LEGACY_OFF) continue;
      record(x, y + LEGACY_OFF, z, b);
      n++;
    }
    return n;
  }
  function load() {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k.startsWith(PREFIX)) continue;
      const m = bucket(k.slice(PREFIX.length)), a = storage.getItem(k).split(',');
      for (let j = 0; j + 1 < a.length; j += 2) {
        const idx = parseInt(a[j], 36), b = +a[j + 1];
        if (idx >= 0 && idx < CS * CS * H && SOLID[b] !== undefined) m.set(idx, b);
      }
    }
    const migrated = migrate();
    if (migrated && save()) storage.setItem(DONE_KEY, '1');
    return migrated;
  }
  // Retorna false se o navegador recusou (cota cheia); o que falhou continua pendente para a próxima tentativa.
  function save() {
    for (const key of [...dirty]) {
      let s = '';
      for (const [i, b] of edits.get(key)) s += (s ? ',' : '') + i.toString(36) + ',' + b;
      try { storage.setItem(PREFIX + key, s); } catch { return false; }
      dirty.delete(key);
    }
    return true;
  }
  return { edits, record, load, save };
}
