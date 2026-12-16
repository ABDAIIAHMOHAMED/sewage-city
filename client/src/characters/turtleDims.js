// Shared turtle head dimensions (used by geometry and the skin shader's beak zone).
export const HEAD = {
  cx: 0,
  cy: 1.7,
  cz: 0.125,
  r: 0.118,
  sx: 0.95,
  sy: 0.88,
  sz: 1.3,
};
// Beak (keratin) zone in rest-pose character space: z ramp start/end, upper y limit
export const BEAK = {
  zStart: HEAD.cz + HEAD.r * HEAD.sz * 0.62,
  zFull: HEAD.cz + HEAD.r * HEAD.sz * 0.76,
  yTop: HEAD.cy + HEAD.r * 0.08,
};
