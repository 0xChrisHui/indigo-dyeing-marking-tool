export const hongKongAreas = {
  "hong-kong-island": { label: "港島", districts: ["中西區", "灣仔區", "東區", "南區"] },
  kowloon: { label: "九龍", districts: ["油尖旺區", "深水埗區", "九龍城區", "黃大仙區", "觀塘區"] },
  "new-territories": { label: "新界", districts: ["荃灣區", "屯門區", "元朗區", "北區", "大埔區", "西貢區", "沙田區", "葵青區", "離島區"] },
};

export type HongKongArea = keyof typeof hongKongAreas;
