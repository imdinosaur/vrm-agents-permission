/** 檔名是「角色_身材.vrm」，例如 claude_chibi_3ht.vrm 是 claude 的 chibi_3ht。 */
function partsOf(name: string): { readonly character: string; readonly build: string } {
  const [character = '', ...build] = name.replace(/\.vrm$/i, '').split('_');
  return { character, build: build.join('_') };
}

/** 一起演時誰先上場：選中的排第一，接著是不同的角色（身材盡量和選中的一樣），角色不夠時才輪到重複的。 */
export function castOf(names: readonly string[], chosen: string): readonly [chosen: string, ...others: string[]] {
  const { build } = partsOf(chosen);
  const others = names.filter((name) => name !== chosen);
  const alike = others.filter((name) => partsOf(name).build === build);
  const ordered = [chosen, ...alike, ...others.filter((name) => !alike.includes(name))];
  const isFirst = (name: string, index: number) => ordered.findIndex((one) => partsOf(one).character === partsOf(name).character) === index;
  const repeated = ordered.filter((name, index) => !isFirst(name, index));
  return [chosen, ...ordered.filter(isFirst).slice(1), ...repeated];
}
