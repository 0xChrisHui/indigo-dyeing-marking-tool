import type { RegionKey } from "@/lib/contracts";
import { assetRegionFor, gallerySplit, playgroundEntries, type GalleryCode } from "./playground-data";

export const displayPrice = { usdCents: 1500, cnyCents: 10000 } as const;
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

function pickHome(region: RegionKey) {
  const wanted: readonly GalleryCode[] = gallerySplit[assetRegionFor(region)].home;
  return regionGallery(region).filter((item) => wanted.some((code) => item.id.endsWith(`-${code}`)));
}

// The home gallery keeps five of the ten scene photos (the other five were the former Playground tiles).
export const homeGallery = (region: RegionKey) => pickHome(region);

// The Playground shows, per region, five original source images; the stage shows the plain indigo result of each.
// Files: /playground/<region>/<id>-source.webp and <id>-indigo.webp. /products keeps using regionGallery().
export function playgroundItems(region: RegionKey) {
  const assetRegion = assetRegionFor(region);
  return playgroundEntries[assetRegion].map((entry) => ({
    ...entry,
    sourceSrc: `/playground/${assetRegion}/${entry.id}-source.webp`,
    indigoSrc: `/playground/${assetRegion}/${entry.id}-indigo.webp`,
  }));
}
