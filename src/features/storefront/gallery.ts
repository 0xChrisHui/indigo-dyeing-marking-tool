import type { RegionKey } from "@/lib/contracts";

const displayPrice = { usdCents: 1500, cnyCents: 10000 } as const;
const codes = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"] as const;

export function regionGallery(region: RegionKey) {
  const assetRegion = region === "global" ? "us" : region;
  return codes.map((code, index) => ({
    id: `${assetRegion}-${code}` as const,
    number: index + 1,
    src: `/gallery/${assetRegion}/${code}.webp`,
    width: 1200,
    height: 675,
    displayPrice,
  }));
}
