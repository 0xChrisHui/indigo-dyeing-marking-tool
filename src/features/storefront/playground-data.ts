import type { RegionKey } from "@/lib/contracts";

// Each region owns ten gallery images (assets under public/gallery/<region>/NN.webp). The home page shows five of
// them in the gallery and the other five as the Playground's sample tiles; /products still lists all ten.
// The split was drawn at random once and is written down here, so server rendering, hydration and snapshots agree.
export const galleryCodes = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"] as const;
export type GalleryCode = (typeof galleryCodes)[number];
export type AssetRegion = Exclude<RegionKey, "global">;
type Five = readonly [GalleryCode, GalleryCode, GalleryCode, GalleryCode, GalleryCode];
type Split = { readonly home: Five; readonly playground: Five };

// Global has no gallery of its own and reuses the us assets (and therefore the us split).
export const gallerySplit: Readonly<Record<AssetRegion, Split>> = {
  cn: { home: ["02", "03", "05", "06", "09"], playground: ["01", "04", "07", "08", "10"] },
  us: { home: ["06", "07", "08", "09", "10"], playground: ["01", "02", "03", "04", "05"] },
  eu: { home: ["01", "03", "05", "07", "10"], playground: ["02", "04", "06", "08", "09"] },
  latam: { home: ["02", "04", "05", "08", "09"], playground: ["01", "03", "06", "07", "10"] },
  me: { home: ["01", "03", "06", "08", "10"], playground: ["02", "04", "05", "07", "09"] },
};

// What the Playground shows. Around the stage sit the original source images (step 1 of the pipeline, stored as
// <id>-source.webp); the stage shows the plain indigo-dyed result of the picked entry (step 2, <id>-indigo.webp).
// The scene photos (step 3) stay on the home gallery and /products. Files live in public/playground/<region>/.
// The entries are the five scene codes of gallerySplit[...].playground, except that cn swaps cn-04 (ginkgo leaf, drawn
// at random) for the Naiwa frog so the Chinese Playground opens on it; cn-04 is still listed on /products.
// `license` is the license name as shown, or "public-domain" / "unknown" (both resolved to localized text).
// Rights of the source images are NOT cleared: see "Playground" in docs/decisions/storefront.md.
export type MotifKey = `${AssetRegion}-${GalleryCode}` | "cn-naiwa";
export type PlaygroundEntry = {
  readonly id: MotifKey;
  readonly design: string;
  readonly credit: string;
  readonly license: string;
  readonly url?: string;
  readonly naiwa?: true;
};

export const playgroundEntries: Readonly<Record<AssetRegion, readonly PlaygroundEntry[]>> = {
  cn: [
    { id: "cn-naiwa", design: "g6-002", credit: "naiwa archive (中国奶龙协会.com)", license: "unknown", url: "https://xn--fiq7v44hwtepyd969l.com/archive.php", naiwa: true },
    { id: "cn-01", design: "g6-038", credit: "t.cj.sina.com.cn", license: "unknown", url: "https://t.cj.sina.com.cn/articles/view/7096019974/1a6f4ac0602001wws2" },
    { id: "cn-07", design: "g6-005", credit: "finance.sina.cn", license: "unknown", url: "https://finance.sina.cn/2026-05-26/detail-inhzfshk8954992.d.html" },
    { id: "cn-08", design: "g6-050", credit: "International Dunhuang Programme (British Library)", license: "CC0 1.0", url: "https://commons.wikimedia.org/wiki/File:Dunhuang_Star_Chart_BLX273_OR8210S3326R2_8.jpg" },
    { id: "cn-10", design: "g6-077", credit: "liftarn (Openclipart)", license: "CC0 1.0", url: "https://openclipart.org/detail/326298/panda-bear-silhouette-2" },
  ],
  us: [
    { id: "us-01", design: "g6-051", credit: "The Metropolitan Museum of Art", license: "CC0 1.0", url: "https://www.metmuseum.org/art/collection/search/4421" },
    { id: "us-02", design: "g6-072", credit: "LunaEclipse", license: "CC0 1.0", url: "https://commons.wikimedia.org/wiki/File:Sankofa_bird_symbol.svg" },
    { id: "us-03", design: "g6-079", credit: "PhyloPic", license: "CC0 1.0", url: "https://www.phylopic.org/images/d65f6782-5a32-4b77-8448-4081bf1dfa02/bos-bison" },
    { id: "us-04", design: "g6-080", credit: "Gabriela Palomo-Munoz (PhyloPic)", license: "CC BY 4.0", url: "https://www.phylopic.org/images/10d068f3-e9c8-4b0c-8edd-38b613181985/meleagris-gallopavo" },
    { id: "us-05", design: "g6-081", credit: "kuba (Openclipart)", license: "CC0 1.0", url: "https://openclipart.org/detail/96427/hat" },
  ],
  eu: [
    { id: "eu-02", design: "g6-062", credit: "Project Gutenberg (Graham Johnston)", license: "public-domain", url: "https://www.gutenberg.org/ebooks/41617" },
    { id: "eu-04", design: "g6-071", credit: "W. C. Plenderleath, scan by Roger Griffith", license: "public-domain", url: "https://commons.wikimedia.org/wiki/File:White_Horse_of_Uffington.jpg" },
    { id: "eu-06", design: "g6-082", credit: "Piotr Siedlecki, GDJ (Openclipart)", license: "CC0 1.0", url: "https://openclipart.org/detail/220750/eiffel-tower-silhouette" },
    { id: "eu-08", design: "g6-084", credit: "Habitator terrae, SGOvD webmaster", license: "CC BY-SA 3.0", url: "https://commons.wikimedia.org/wiki/File:Owl_of_Minerva.svg" },
    { id: "eu-09", design: "g6-085", credit: "Delapouite (game-icons.net)", license: "CC BY 3.0", url: "https://commons.wikimedia.org/wiki/File:Windmill_-_Delapouite_-_game-icons.svg" },
  ],
  latam: [
    { id: "latam-01", design: "g6-024", credit: "Caro Asercion (game-icons.net)", license: "CC BY 3.0", url: "https://commons.wikimedia.org/wiki/File:Axolotl_-_Caro_Asercion_-_game-icons.svg" },
    { id: "latam-03", design: "g6-098", credit: "Huhsunqu", license: "CC BY-SA 2.5", url: "https://commons.wikimedia.org/wiki/File:Tawa_chakana.svg" },
    { id: "latam-06", design: "g6-101", credit: "SVG Repo", license: "CC0 1.0", url: "https://www.svgrepo.com/svg/92311/agave-plant-silhouette-of-mexico" },
    { id: "latam-07", design: "g6-102", credit: "Linkedstore S.A. (Nimbus)", license: "MIT", url: "https://icons-api.karaztherapy.ma/icons/nimbus/mate" },
    { id: "latam-10", design: "g6-013", credit: "Caro Asercion (game-icons.net)", license: "CC BY 3.0", url: "https://commons.wikimedia.org/wiki/File:Capybara_-_Caro_Asercion_-_game-icons.svg" },
  ],
  me: [
    { id: "me-02", design: "g6-046", credit: "KennyOMG", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Pyramids_of_the_Giza_Necropolis.jpg" },
    { id: "me-04", design: "g6-086", credit: "Icon Pantry", license: "Icon Pantry free commercial license", url: "https://iconpantry.com/icons/dallah" },
    { id: "me-05", design: "g6-087", credit: "Steven Traver (PhyloPic)", license: "CC0 1.0", url: "https://www.phylopic.org/images/e52676dd-272c-4b14-8c99-ea5dc98942e5/camelus-dromedarius" },
    { id: "me-07", design: "g6-096", credit: "Alexi Helligar, A. Parrot", license: "CC BY-SA 3.0", url: "https://commons.wikimedia.org/wiki/File:Ankh_(SVG)_01.svg" },
    { id: "me-09", design: "g6-094", credit: "Andy Wilson (PhyloPic)", license: "CC0 1.0", url: "https://www.phylopic.org/images/2a94bd08-2911-4173-a6b8-11ec42594b77/falco-peregrinus" },
  ],
};

export function assetRegionFor(region: RegionKey): AssetRegion {
  return region === "global" ? "us" : region;
}

// The upload tile is live everywhere except /cn. The preview API rejects region "cn" for uploads: direct uploads
// from mainland China are unproven (docs/plan.md 14.6), so /cn offers samples only until a route is verified.
export function uploadAvailable(region: RegionKey) {
  return region !== "cn";
}

// Upload limits shared by the Playground client; they mirror the customize upload contract (JPEG, PNG or WebP up to
// 15 MB, plus HEIC/HEIF that the browser converts to JPEG first).
export const acceptedTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const acceptAttribute = [...acceptedTypes, ".heic", ".heif"].join(",");
export const uploadLimit = 15 * 1024 * 1024;
export const maxAttempts = 3;
