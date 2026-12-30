/**
 * 石頭和 FUI 網格的著色程式。都是另外疊在本尊外面的一層，不改模型原本的材質。
 *
 * 網格的做法取自 vrm-agents 的全像投影。桌面的視窗是透明的，所以網格底下要有一層半透明的深藍色，
 * 在白色的視窗上才看得清楚；發光也改用一般的混合。
 */
import { BackSide, Color, FrontSide, type IUniform, type Material, ShaderMaterial, type Side, Vector2 } from 'three';
import { cutoffOf, lookOf, type Painted } from '../painted';
import { CRUMBLE } from './timing';

/** 每一層共用，改一次就全部一起變。高度都以身高為 1，照站著時算。 */
export interface StoneUniforms {
  readonly seconds: IUniform<number>;
  /** 腳下的高度，和身高（公尺）。 */
  readonly span: IUniform<Vector2>;
  /** 倒下：繞著 pivot 轉 tilt，再往上移 lift；見 toppling.ts。 */
  readonly pivot: IUniform<Vector2>;
  readonly tilt: IUniform<number>;
  readonly lift: IUniform<number>;
  /** 網格從躺著重新站起來多少（0～1）。 */
  readonly risen: IUniform<number>;
  /** 這個高度以下是石頭。 */
  readonly stony: IUniform<number>;
  /** 石頭的邊緣多粗糙；掃描時是整齊的一條線。 */
  readonly rough: IUniform<number>;
  /** 1 = 不是石頭的地方是網格，0 = 是本尊。 */
  readonly gridded: IUniform<number>;
  /** 網格時，這個高度以下已經變回本尊。 */
  readonly solid: IUniform<number>;
  /** 石頭碎掉第幾秒；負的 = 沒有碎。 */
  readonly broken: IUniform<number>;
}

export const stoneUniforms = (): StoneUniforms => ({
  seconds: { value: 0 },
  span: { value: new Vector2(0, 1) },
  pivot: { value: new Vector2() },
  tilt: { value: 0 },
  lift: { value: 0 },
  risen: { value: 0 },
  stony: { value: -1 },
  rough: { value: 0 },
  gridded: { value: 0 },
  solid: { value: -1 },
  broken: { value: -1 },
});

const COLORS = {
  pale: { value: new Color('#e9e8e4') },
  dark: { value: new Color('#6b6c70') },
  ink: { value: new Color('#4c4d52') },
  deep: { value: new Color('#0a2748') },
  blue: { value: new Color('#5fb4ff') },
  wire: { value: new Color('#6fd0ff') },
  hot: { value: new Color('#e6fbff') },
};

/**
 * 疊的時候要比本尊近多少公尺，才不會和本尊互相穿插；只影響前後順序，畫出來的位置不變。
 * 描邊要在表面後面一段：衣服內層的背面離表面很近，不然會蓋住整件衣服。
 */
const NEARER = { mask: 0.008, outline: 0.022, grid: 0.03, wires: 0.04, stone: 0.075 } as const;
/** 網格變回本尊時，遮住本尊的那一層撐開多少（公尺），連描邊也要遮住。其他時候不撐開，不然會在後面的石頭上挖出一圈縫。 */
const SWOLLEN = 0.005;
/** 描邊多粗：離鏡頭 1 公尺時是幾公尺。 */
const LINE_WIDTH = 0.0013;
/** 網格每一格多大（公尺）。 */
export const CELL = 0.045;
/** 重新站起來時，頭比腳晚多少出發（0～1）；飛行途中，線散開多遠（公尺）。 */
const LATE = 0.8;
const SCATTER = 0.12;
/** 飛行途中最多少畫多少線（0～1）。 */
const MISSING = 0.65;

/** 一塊碎石多大，以身高為 1。 */
const CHUNK = 0.15;
/** 掉下來多快（公尺／秒²）；比真的慢一點，才看得清楚。 */
const GRAVITY = 7;
/** 裂縫最後多寬，以一塊碎石為 1。 */
const CRACK_WIDTH = 0.07;
/** 每一塊最多晚幾秒才掉；撞到地上之後，彈一下要幾秒。 */
const STAGGER = 0.3;
const HOP = 0.16;
/** 堆成一堆之後，還有原本的幾成高。 */
const HEAP = 0.3;

const NOISE = /* glsl */ `
  float hash( vec3 p ) {
    p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yxz + 33.33 );
    return fract( ( p.x + p.y ) * p.z );
  }
  float noise( vec3 p ) {
    vec3 cell = floor( p );
    vec3 f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    vec2 o = vec2( 0.0, 1.0 );
    return mix(
      mix( mix( hash( cell ), hash( cell + o.yxx ), f.x ), mix( hash( cell + o.xyx ), hash( cell + o.yyx ), f.x ), f.y ),
      mix( mix( hash( cell + o.xxy ), hash( cell + o.yxy ), f.x ), mix( hash( cell + o.xyy ), hash( cell + o.yyy ), f.x ), f.y ),
      f.z );
  }`;

/**
 * 石頭碎掉：把空間隨機切成一塊一塊，同一塊裡的頂點一起掉下來、一起轉。
 * 開始掉之前，只在兩塊的交界畫出裂縫；開始掉了，跨在兩塊之間的三角形會被拉長，就不畫了。
 */
const CHUNKS = /* glsl */ `
  uniform float broken;
  /** 屬於哪一塊；三個頂點不同塊時，vChunkAround 會在中間變來變去。 */
  flat varying vec3 vChunk;
  varying vec3 vChunkAround;
  /** 還沒掉之前在哪裡，以一塊碎石為 1。 */
  varying vec3 vChunkAt;
  varying float vFalling;
  /** 離這裡最近的那一塊的中心；border：離交界多近，0 = 就在交界上。 */
  vec3 chunkAt( vec3 at, out float border ) {
    vec3 home = floor( at );
    vec3 found = home;
    float nearest = 1000.0;
    float second = 1000.0;
    for ( int x = - 1; x <= 1; x ++ ) for ( int y = - 1; y <= 1; y ++ ) for ( int z = - 1; z <= 1; z ++ ) {
      vec3 cell = home + vec3( x, y, z );
      vec3 middle = cell + vec3( hash( cell ), hash( cell + 17.0 ), hash( cell + 41.0 ) );
      float away = distance( at, middle );
      if ( away < nearest ) { second = nearest; nearest = away; found = middle; }
      else second = min( second, away );
    }
    border = second - nearest;
    return found;
  }`;

const BREAK = /* glsl */ `
  ${CHUNKS}
  vec3 turned( vec3 v, vec3 axis, float angle ) {
    return v * cos( angle ) + cross( axis, v ) * sin( angle ) + axis * dot( axis, v ) * ( 1.0 - cos( angle ) );
  }
  void crumble( inout vec3 at, inout vec3 facing ) {
    float size = span.y * ${CHUNK.toFixed(3)};
    float border;
    vChunkAt = at / size;
    vChunk = chunkAt( vChunkAt, border );
    vChunkAround = vChunk;
    vec3 middle = vChunk * size;
    vec3 luck = vec3( hash( vChunk * 9.0 ), hash( vChunk * 9.0 + 17.0 ), hash( vChunk * 9.0 + 41.0 ) );
    float falling = max( 0.0, broken - ${CRUMBLE.fall.from.toFixed(2)} - luck.x * ${STAGGER.toFixed(2)} );
    vFalling = step( 0.0001, falling );
    // 原本在上面的，掉下來還是在上面，才會堆成一堆。
    float landed = min( middle.y, size * 0.4 + middle.y * ${HEAP.toFixed(2)} );
    float landing = sqrt( 2.0 * ( middle.y - landed ) / ${GRAVITY.toFixed(1)} );
    float hop = clamp( ( falling - landing ) / ${HOP.toFixed(2)}, 0.0, 1.0 );
    float height = max( landed, middle.y - 0.5 * ${GRAVITY.toFixed(1)} * falling * falling ) + sin( hop * PI ) * size * 0.2;
    float roll = smoothstep( 0.0, landing + ${HOP.toFixed(2)}, falling );
    vec3 axis = normalize( luck - 0.5 + vec3( 0.001 ) );
    float angle = ( luck.y - 0.5 ) * 2.6 * roll;
    at = vec3( middle.x + ( luck.z - 0.5 ) * size * 1.8 * roll, height, middle.z + ( luck.y - 0.5 ) * size * roll ) + turned( at - middle, axis, angle );
    facing = turned( facing, axis, angle );
  }`;

const VERTEX = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  uniform vec2 span;
  uniform vec2 pivot;
  uniform float tilt;
  uniform float lift;
  uniform float risen;
  uniform float unit;
  uniform float nearer;
  varying vec3 vFacing;
  varying vec3 vToEye;
  varying vec2 vPicture;
  varying float vHeight;
  varying float vFlying;
  varying float vChance;
  varying vec3 vGrain;
  ${NOISE}
  #ifdef BREAKS
    ${BREAK}
  #endif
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
    vHeight = ( world.y - span.x ) / span.y;
    // 用還沒擺姿勢的位置算石頭的紋路，才會黏在身上。
    vGrain = position * unit;
    // 每個高度各自從躺著的地方轉回站著的地方，腳先到、頭最後到。
    float came = smoothstep( 0.0, 1.0, risen * ${(1 + LATE).toFixed(2)} - clamp( vHeight, 0.0, 1.0 ) * ${LATE.toFixed(2)} );
    float left = 1.0 - came;
    float turn = tilt * left;
    mat2 lean = mat2( cos( turn ), sin( turn ), - sin( turn ), cos( turn ) );
    world.xy = pivot + lean * ( world.xy - pivot ) + vec2( 0.0, lift * left );
    vFlying = 4.0 * came * left;
    #ifdef WIRES
      // 飛行途中線擠在一起，隨機少畫一些，看起來才像拆開的零件。
      vec3 piece = floor( vGrain / ${(CELL * 2).toFixed(3)} );
      vChance = hash( piece + 71.0 );
      world.xyz += ( vec3( hash( piece ), hash( piece + 17.0 ), hash( piece + 41.0 ) ) - 0.5 ) * vFlying * ${(SCATTER * 2).toFixed(2)};
    #endif
    vFacing = transformedNormal;
    vFacing.xy = lean * vFacing.xy; // 鏡頭是平視正前方，所以和 world 的方向一樣
    #ifdef BREAKS
      if ( broken >= 0.0 ) crumble( world.xyz, vFacing );
    #endif
    vec4 seen = viewMatrix * world;
    #ifdef OUTLINED
      seen.xyz += normalize( vFacing ) * - seen.z * ${LINE_WIDTH};
    #endif
    #ifdef MASK
      seen.xyz += normalize( vFacing ) * ${SWOLLEN} * step( 1.0, risen );
    #endif
    vToEye = - seen.xyz;
    vPicture = uv;
    gl_Position = projectionMatrix * seen;
    vec4 before = projectionMatrix * ( seen + vec4( 0.0, 0.0, nearer, 0.0 ) );
    gl_Position.z = before.z / before.w * gl_Position.w;
  }`;

const FRAGMENT_HEAD = /* glsl */ `
  uniform float seconds;
  uniform float stony;
  uniform float rough;
  uniform float gridded;
  uniform float solid;
  varying vec3 vFacing;
  varying vec3 vToEye;
  varying vec2 vPicture;
  varying float vHeight;
  varying float vFlying;
  varying vec3 vGrain;
  ${NOISE}
  /** 離石頭的邊緣多遠；正的是石頭。 */
  float stoneDepth() {
    return stony - vHeight - ( noise( vGrain * 26.0 ) - 0.5 ) * rough;
  }
  float lightness( vec3 color ) {
    return sqrt( clamp( dot( color, vec3( 0.3, 0.59, 0.11 ) ), 0.0, 1.0 ) );
  }`;

const PICTURE = /* glsl */ `
  uniform vec3 tint;
  uniform float cutoff;
  #ifdef PICTURED
    uniform sampler2D picture;
  #endif
  vec3 painted() {
    vec4 color = vec4( tint, 1.0 );
    #ifdef PICTURED
      color *= texture2D( picture, vPicture );
    #endif
    if ( color.a < cutoff ) discard;
    return color.rgb;
  }`;

/** 只記深度：先畫，本尊被它擋住的地方就不會畫出來。 */
const MASK = /* glsl */ `
  ${FRAGMENT_HEAD}
  void main() {
    bool isGrid = gridded > 0.5 && vHeight > solid;
    if ( stoneDepth() < 0.0 && ! isGrid ) discard;
    gl_FragColor = vec4( 0.0 );
  }`;

const STONE = /* glsl */ `
  ${FRAGMENT_HEAD}
  ${PICTURE}
  ${CHUNKS}
  uniform vec3 pale;
  uniform vec3 dark;
  uniform vec3 ink;
  void main() {
    float depth = stoneDepth();
    if ( depth < 0.0 ) discard;
    if ( broken >= 0.0 && distance( vChunk, vChunkAround ) > 0.001 ) {
      if ( vFalling > 0.0 ) discard;
      float border;
      vec3 chunk = chunkAt( vChunkAt, border );
      // 每一塊周圍的裂縫先後出現，越來越寬；邊緣不要太直。
      float open = smoothstep( 0.0, 0.3, broken - hash( chunk * 5.0 ) * ${(CRUMBLE.crack - 0.3).toFixed(2)} );
      if ( border < open * ${CRACK_WIDTH.toFixed(3)} * ( 0.4 + 1.2 * noise( vGrain * 60.0 ) ) ) discard;
    }
    #ifdef OUTLINED
      gl_FragColor = vec4( ink, 1.0 );
    #else
      // 只留原本顏色的深淺，臉和衣服的花樣像刻上去的。
      float shade = lightness( painted() );
      vec3 normal = normalize( vFacing ) * ( gl_FrontFacing ? 1.0 : - 1.0 );
      float light = dot( normal, normalize( vec3( - 0.35, 0.8, 0.5 ) ) );
      float lit = 0.7 * smoothstep( - 0.05, 0.1, light ) + 0.3 * smoothstep( - 0.6, 1.0, light );
      float grain = noise( vGrain * 240.0 ) * 0.5 + noise( vGrain * 70.0 ) * 0.5;
      float crack = smoothstep( 0.014, 0.0, abs( noise( vGrain * 13.0 ) - 0.5 ) ) * smoothstep( 0.5, 0.62, noise( vGrain * 5.0 + 7.0 ) );
      float tone = mix( 0.15, 1.0, shade ) * mix( 0.45, 1.0, lit );
      tone = tone * ( 0.84 + 0.22 * grain ) * ( 1.0 - 0.5 * crack );
      // 正在變成石頭的邊緣，顏色深一點。
      tone *= mix( 0.55, 1.0, smoothstep( 0.0, 0.035, depth ) );
      gl_FragColor = vec4( mix( dark, pale, clamp( tone, 0.0, 1.0 ) ), 1.0 );
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** 網格的範圍；sweep：石頭變成網格、網格變回本尊的那一條線最亮。 */
const GRID = /* glsl */ `
    if ( stoneDepth() > 0.0 || vHeight < solid ) discard;
    float sweep = smoothstep( 0.06, 0.0, vHeight - stony ) + smoothstep( 0.07, 0.0, vHeight - solid );
    sweep = min( sweep, 1.0 );`;

const BODY = /* glsl */ `
  ${FRAGMENT_HEAD}
  ${PICTURE}
  uniform vec3 deep;
  uniform vec3 blue;
  uniform vec3 hot;
  void main() {
    ${GRID}
    float shade = lightness( painted() );
    float facing = abs( dot( normalize( vFacing ), normalize( vToEye ) ) );
    float scan = 0.85 + 0.15 * sin( gl_FragCoord.y * 1.5708 - seconds * 6.0 );
    vec3 color = mix( deep, blue, shade * shade * 0.6 ) * scan + blue * pow( 1.0 - facing, 2.5 ) * 0.5;
    gl_FragColor = vec4( mix( color, hot, sweep * 0.8 ), mix( 0.72, 0.18, vFlying ) + 0.25 * sweep );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const LINES = /* glsl */ `
  ${FRAGMENT_HEAD}
  uniform vec3 wire;
  uniform vec3 hot;
  varying float vChance;
  void main() {
    ${GRID}
    if ( vChance < vFlying * ${MISSING.toFixed(2)} ) discard;
    // 側面的線在畫面上擠在一起，淡一點才不會糊成一片。
    float facing = abs( dot( normalize( vFacing ), normalize( vToEye ) ) );
    gl_FragColor = vec4( mix( wire, hot, sweep ), mix( 0.25, 0.85, facing ) * mix( 1.0, 0.5, vFlying ) );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** unit：頂點的位置乘上多少才是公尺。 */
interface Making {
  readonly uniforms: StoneUniforms;
  readonly unit: number;
}

/** 只記深度，把石頭和網格底下的本尊擋掉。 */
export const maskMaterial = ({ uniforms, unit }: Making, original: Material): ShaderMaterial =>
  new ShaderMaterial({
    name: 'stone-mask',
    side: original.side as Side,
    colorWrite: false,
    defines: { MASK: '' },
    vertexShader: VERTEX,
    fragmentShader: MASK,
    uniforms: { ...uniforms, unit: { value: unit }, nearer: { value: NEARER.mask } },
  });

/** kind：石頭的表面、石頭的描邊（只畫往外撐開一點的背面），或網格底下的那一層。 */
export function surfaceMaterial({ uniforms, unit }: Making, original: Painted, kind: 'stone' | 'outline' | 'grid'): ShaderMaterial {
  const { picture, tint } = lookOf(original);
  const isGrid = kind === 'grid';
  return new ShaderMaterial({
    name: `stone-${kind}`,
    side: kind === 'outline' ? BackSide : (original.side as Side),
    transparent: isGrid,
    defines: { ...(picture ? { PICTURED: '' } : {}), ...(kind === 'outline' ? { OUTLINED: '' } : {}), ...(isGrid ? {} : { BREAKS: '' }) },
    vertexShader: VERTEX,
    fragmentShader: isGrid ? BODY : STONE,
    uniforms: {
      ...uniforms,
      ...COLORS,
      unit: { value: unit },
      nearer: { value: NEARER[kind] },
      picture: { value: picture },
      tint: { value: tint },
      cutoff: { value: cutoffOf(original) },
    },
  });
}

export const wireMaterial = ({ uniforms, unit }: Making): ShaderMaterial =>
  new ShaderMaterial({
    name: 'stone-wires',
    side: FrontSide,
    transparent: true,
    depthWrite: false,
    wireframe: true,
    defines: { WIRES: '' },
    vertexShader: VERTEX,
    fragmentShader: LINES,
    uniforms: { ...uniforms, ...COLORS, unit: { value: unit }, nearer: { value: NEARER.wires } },
  });
