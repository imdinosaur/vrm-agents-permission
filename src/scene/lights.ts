import { DirectionalLight, HemisphereLight, type Light } from 'three';

/** 右上方的太陽，加上四周的光。 */
export function createLights(): Light[] {
  const sun = new DirectionalLight('#fff4e5', 2.4);
  sun.position.set(3, 6, 4.5);
  return [sun, new HemisphereLight('#ffffff', '#d5c8b8', 1.5)];
}
