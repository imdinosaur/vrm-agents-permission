/** 殘影的著色程式：只剩一種色調，像賽璐珞動畫一樣分成亮、暗兩塊，邊緣有一圈深色的線。 */
import { BackSide, Color, type IUniform, type Material, Matrix4, type Mesh, ShaderMaterial, type Side, type Texture } from 'three';

/** 亮的地方和線條的顏色，從藍到綠；剛留下的在最前面，越舊越後面。 */
const PALETTE = [
  { paint: new Color('#4aa0ff'), ink: new Color('#0b2a72') },
  { paint: new Color('#6fe0f5'), ink: new Color('#0c5a86') },
  { paint: new Color('#6df0a8'), ink: new Color('#0a6a4a') },
] as const;
/** 幾秒後變成最舊的顏色。 */
const COOLING = 1.3;
/** 描邊多粗：離鏡頭 1 公尺時是幾公尺；越遠越粗，畫面上看起來才一樣。 */
const LINE_WIDTH = 0.0013;
/** 描邊當作比實際遠多少公尺；衣服內層的背面離表面很近，不往後推就會蓋住整件衣服。 */
const LINE_BEHIND = 0.06;
/** 殘影當作比實際遠多少公尺，才會整個在本尊後面，手往前伸時也不會蓋到臉；每舊一秒再遠一點，新的才在舊的前面。 */
const BEHIND = { all: 1.5, perSecond: 1.5 } as const;

const VERTEX = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  uniform mat4 eye;
  uniform mat4 lens;
  uniform float aside;
  uniform float seconds;
  varying vec3 vFacing;
  varying vec3 vToEye;
  varying vec2 vPicture;
  void main() {
    #include <beginnormal_vertex>
    #include <morphinstance_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    vec4 world = modelMatrix * vec4( transformed, 1.0 );
    world.x += aside;
    vec4 seen = eye * world;
    #ifdef OUTLINED
      seen.xyz += normalize( transformedNormal ) * - seen.z * ${LINE_WIDTH};
    #endif
    vToEye = - seen.xyz;
    vFacing = transformedNormal;
    vPicture = uv;
    gl_Position = lens * seen;
    // 只改前後順序，畫出來的大小和位置不變。
    float back = ${BEHIND.all} + seconds * ${BEHIND.perSecond};
    #ifdef OUTLINED
      back += ${LINE_BEHIND};
    #endif
    vec4 behind = lens * ( seen - vec4( 0.0, 0.0, back, 0.0 ) );
    gl_Position.z = behind.z / behind.w * gl_Position.w;
  }`;

const FRAGMENT = /* glsl */ `
  uniform vec3 paint;
  uniform vec3 ink;
  uniform float strength;
  uniform vec3 tint;
  uniform float cutoff;
  #ifdef PICTURED
    uniform sampler2D picture;
  #endif
  varying vec3 vFacing;
  varying vec3 vToEye;
  varying vec2 vPicture;
  void main() {
    vec4 painted = vec4( tint, 1.0 );
    #ifdef PICTURED
      painted *= texture2D( picture, vPicture );
    #endif
    if ( painted.a < cutoff ) discard;
    #ifdef OUTLINED
      gl_FragColor = vec4( ink, strength );
    #else
      // 只看原本顏色的深淺，臉和衣服的花樣才認得出來。
      float shade = sqrt( clamp( dot( painted.rgb, vec3( 0.3, 0.59, 0.11 ) ), 0.0, 1.0 ) );
      vec3 normal = normalize( vFacing ) * ( gl_FrontFacing ? 1.0 : - 1.0 );
      vec3 sun = normalize( ( viewMatrix * vec4( - 0.35, 0.8, 0.5, 0.0 ) ).xyz );
      float lit = smoothstep( - 0.03, 0.05, dot( normal, sun ) );
      float outline = smoothstep( 0.34, 0.2, abs( dot( normal, normalize( vToEye ) ) ) );
      float tone = mix( 0.12, 1.0, shade * shade ) * mix( 0.55, 1.0, lit ) * ( 1.0 - 0.7 * outline );
      gl_FragColor = vec4( mix( ink, paint, tone ), strength );
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** 一個殘影現在的樣子。 */
export interface GhostLook {
  /** 留下多久了（秒）。 */
  age: number;
  /** 0 = 看不見，1 = 完整。 */
  strength: number;
  /** 放在本尊右邊多遠（公尺），往左是負的。 */
  aside: number;
  /** 留下那一刻的鏡頭：在哪裡、看到多大的範圍。鏡頭會跟著本尊跑，不用當時的，殘影看起來就會跟著轉。 */
  readonly eye: Matrix4;
  readonly lens: Matrix4;
}

/** 原本材質裡用得到的東西。 */
interface Painted extends Material {
  readonly map?: Texture | null;
  readonly color?: Color;
  readonly emissiveMap?: Texture | null;
  readonly emissive?: Color;
  readonly isOutline?: boolean;
}

/** 描邊、完全透明的部分（平常藏起來的表情）不用畫。 */
const isShown = (material: Painted): boolean => material.visible && !material.isOutline && material.opacity > 0.01;
/** 貼在表面上的半透明圖案（眉毛、腮紅）沒有自己的形狀，不用描邊。 */
const isSolid = (material: Material): boolean => isShown(material) && !material.transparent;

/** 看起來的顏色。有的模型不想受光線影響，底色是黑的，顏色都放在發光的貼圖裡。 */
function lookOf({ map = null, color, emissiveMap, emissive }: Painted): { readonly picture: Texture | null; readonly tint: Color } {
  if (emissiveMap && color?.getHex() === 0) return { picture: emissiveMap, tint: emissive?.clone() ?? new Color('#fff') };
  return { picture: map, tint: color?.clone() ?? new Color('#fff') };
}

type GhostUniforms = Record<'paint' | 'ink' | 'tint', IUniform<Color>> &
  Record<'strength' | 'aside' | 'seconds' | 'cutoff', IUniform<number>> &
  Record<'eye' | 'lens', IUniform<Matrix4>> & { picture: IUniform<Texture | null> };

/** 所有殘影共用一份材質，每個殘影要畫之前再換成自己的顏色。 */
export class GhostMaterial extends ShaderMaterial {
  declare uniforms: GhostUniforms;

  /** outlined：只畫往外撐開一點的背面，露出來的那一圈就是描邊。 */
  constructor(original: Painted, outlined: boolean) {
    const { alphaTest, transparent, side } = original;
    const { picture, tint } = lookOf(original);
    super({
      name: 'afterimage',
      transparent: true,
      side: outlined ? BackSide : (side as Side),
      defines: { ...(picture ? { PICTURED: '' } : {}), ...(outlined ? { OUTLINED: '' } : {}) },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        paint: { value: new Color() },
        ink: { value: new Color() },
        strength: { value: 1 },
        eye: { value: new Matrix4() },
        lens: { value: new Matrix4() },
        aside: { value: 0 },
        seconds: { value: 0 },
        picture: { value: picture },
        tint: { value: tint },
        cutoff: { value: transparent || alphaTest > 0 ? 0.5 : 0 },
      },
    });
  }

  wear({ age, strength, aside, eye, lens }: Readonly<GhostLook>): void {
    const place = Math.min(age / COOLING, 1) * (PALETTE.length - 1);
    const index = Math.min(Math.floor(place), PALETTE.length - 2);
    const [newer, older] = [PALETTE[index]!, PALETTE[index + 1]!];
    this.uniforms.paint.value.lerpColors(newer.paint, older.paint, place - index);
    this.uniforms.ink.value.lerpColors(newer.ink, older.ink, place - index);
    this.uniforms.strength.value = strength;
    this.uniforms.eye.value.copy(eye);
    this.uniforms.lens.value.copy(lens);
    this.uniforms.aside.value = aside;
    this.uniforms.seconds.value = age;
    this.uniformsNeedUpdate = true;
  }
}

/** 照原本的材質各做一份，描邊和表面分開；沒有東西要畫的不做。 */
export function ghostMaterials({ material }: Mesh, hidden: ShaderMaterial): (ShaderMaterial | ShaderMaterial[])[] {
  const originals = [material].flat();
  return [true, false].flatMap((outlined) => {
    const isDrawn = outlined ? isSolid : isShown;
    if (!originals.some(isDrawn)) return [];
    const made = originals.map((original) => (isDrawn(original) ? new GhostMaterial(original, outlined) : hidden));
    return [Array.isArray(material) ? made : made[0]!];
  });
}
