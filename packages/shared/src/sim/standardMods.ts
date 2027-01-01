// Each key names both the command and portrait atlas.
const modal = { outfit: 'modal', hidden: true, blurb: '' } as const;
const MODS = {
  siwon: modal,
  kartik: modal,
  ryan: modal,
  egor: modal,
  parthiv: modal,
};

export type StandardMod = keyof typeof MODS;
type Mod = (typeof MODS)[StandardMod];

export function standardMods<T>(make: (id: StandardMod, mod: Mod) => T): Record<StandardMod, T> {
  const rows = {} as Record<StandardMod, T>;
  for (const id of Object.keys(MODS) as StandardMod[]) rows[id] = make(id, MODS[id]);
  return rows;
}
