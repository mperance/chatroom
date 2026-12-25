// 前端法术模块按需加载器（数值与配置统一读取共享 battle-sim.js，避免前后端重复维护）
const SIM = window.MAGEPK_SIM;

export const WORLD = SIM.WORLD;
export const ELEMENT_SPECS = SIM.ELEMENT_SPECS;
export const ELEMENT_LIST = SIM.ELEMENT_LIST;
export const COSMIC_ULT = SIM.COSMIC_ULT;
export const getSpellSpec = SIM.getSpellSpec;

const modCache = new Map();
export async function loadSpellModule(spellKey) {
  if (modCache.has(spellKey)) return modCache.get(spellKey);
  const promise = import(`./spells/${spellKey}.js`).then((m) => {
    modCache.set(spellKey, m);
    return m;
  });
  modCache.set(spellKey, promise);
  return promise;
}

export async function preloadElementSpells(elementId) {
  const el = ELEMENT_SPECS[elementId] || ELEMENT_SPECS.fire;
  await Promise.all([
    loadSpellModule(el.spells[1].key),
    loadSpellModule(el.spells[2].key),
    loadSpellModule(el.spells[3].key),
    loadSpellModule(COSMIC_ULT.key),
  ]);
}
