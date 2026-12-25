/**
 * The film studio round the tree. Its own directions, metres from the foot of the tree: x to the right, y up, z back, away from the light wall. The same numbers as in
 * journey-assets/studio/studio.py, where it was built and where the light of its lamps was worked out.
 */
import { Matrix4, Vector3 } from "three";
import { FOOT } from "../seasons/year";
import { f } from "../util";

const RAD = Math.PI / 180;
/** From the lens to the light wall. */
const WAY = new Vector3(Math.sin(-62 * RAD), 0, Math.cos(-62 * RAD));
const RIGHT = new Vector3(-WAY.z, 0, WAY.x);
export const FLOOR = -6;
export const HALL = { x: [-46, 46], z: [-32, 88] } as const;
/** The light wall: a piece of a round tower, its middle, how wide, half its opening, its top. */
const WALL = { x: 0, z: 8, r: 34, open: 75 * RAD, top: 16 };
/** Where the painted picture on it is right: the wall is looked at from here. */
export const SEAT = new Vector3(0, -3, 40);
/** Studio → world. */
export const PLACE = new Matrix4().makeBasis(RIGHT, new Vector3(0, 1, 0), WAY.clone().negate()).setPosition(FOOT);
export const CAR = { at: new Vector3(-17, FLOOR + 0.36, 48), turn: 152 * RAD };
export const BIRD = new Vector3(11, 7.4, 55);
export const WATER = { at: new Vector3(-34, FLOOR, 27), turn: 52 * RAD };
/** The round lamp: how large; where it waits, and where it comes down to. */
export const ROUND = { r: 4.2, up: new Vector3(0, 13.6, 30), down: new Vector3(0, 3, 30) };

/** Needs uFoot. World → studio, and the light wall as a ray meets it. */
export const SPACE = /* glsl */ `
uniform float uHall,uPin; uniform vec3 uSeat;
const vec3 RI=vec3(${RIGHT.toArray().map(f).join()}), WA=vec3(${WAY.toArray().map(f).join()});
vec3 into(vec3 v){ return vec3(dot(v,RI),v.y,-dot(v,WA)); }
vec3 outof(vec3 v){ return RI*v.x+vec3(0.,v.y,0.)-WA*v.z; }
/* How far to it, from e in direction d (studio); less than nothing: it is missed. m: so much more of it than there is. */
float onwall(vec3 e,vec3 d,float m){ vec2 o=e.xz-vec2(${f(WALL.x)},${f(WALL.z)}); float a=dot(d.xz,d.xz), b=dot(o,d.xz), c=dot(o,o)-${f(WALL.r ** 2)}, h=b*b-a*c; if(h<0.||a<1e-6) return -1.; float t=(sqrt(h)-b)/a; vec2 q=o+d.xz*t; float y=e.y+d.y*t; return t>0.&&y>${f(FLOOR)}-m&&y<${f(WALL.top)}+m&&-q.y>${f(WALL.r * Math.cos(WALL.open))}-m?t:-1.; }
`;
export { WALL };
