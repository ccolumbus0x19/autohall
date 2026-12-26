import { describe, expect, it } from "vitest";
import {
  MAX_OPTIMIZED_BYTES,
  MAX_ORIGINAL_BYTES,
  computeCompressionStats,
  computeTargetDimensions,
  detectImageFormat,
  detectImageFormatFromBytes,
  formatBytesCompact,
  generateVehicleImageStoragePath,
  isSupportedInputFormat,
  isValidVehicleImagePath,
  isValidWebPBytes,
  sanitizeOriginalFilename,
  toWebPFilename,
} from "@/lib/images/format-detection";
import {
  vehicleImageRegisterSchema,
  vehicleImageReorderSchema,
} from "@/lib/validations/schemas";

const DEALERSHIP_ID = "11111111-1111-1111-1111-111111111111";
const VEHICLE_ID = "22222222-2222-2222-2222-222222222222";
const OTHER_DEALERSHIP_ID = "33333333-3333-3333-3333-333333333333";

function strToBytes(s: string): number[] {
  return Array.from(s).map((c) => c.charCodeAt(0));
}

function makeFtypHeader(majorBrand: string, compatibleBrands: string[] = []): Uint8Array<ArrayBuffer> {
  const compat = compatibleBrands.flatMap((b) => strToBytes(b.padEnd(4, " ").slice(0, 4)));
  const totalSize = 16 + compat.length;
  const arr = [
    0x00,
    0x00,
    0x00,
    totalSize,
    ...strToBytes("ftyp"),
    ...strToBytes(majorBrand.padEnd(4, " ").slice(0, 4)),
    0x00,
    0x00,
    0x00,
    0x00,
    ...compat,
  ];
  const buffer = new ArrayBuffer(arr.length);
  const view = new Uint8Array(buffer);
  view.set(arr);
  return view;
}

describe("Détection de format d'image par magic bytes", () => {
  it("détecte JPEG, PNG, WebP, GIF, BMP, TIFF", () => {
    expect(detectImageFormatFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(
      detectImageFormatFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ).toBe("png");
    expect(
      detectImageFormatFromBytes(
        new Uint8Array([...strToBytes("RIFF"), 0x24, 0x00, 0x00, 0x00, ...strToBytes("WEBP")])
      )
    ).toBe("webp");
    expect(detectImageFormatFromBytes(new Uint8Array(strToBytes("GIF89a")))).toBe("gif");
    expect(detectImageFormatFromBytes(new Uint8Array([0x42, 0x4d, 0x00, 0x00]))).toBe("bmp");
    expect(detectImageFormatFromBytes(new Uint8Array([0x49, 0x49, 0x2a, 0x00]))).toBe("tiff");
  });

  it("détecte HEIC, HEIF et AVIF via la box ISO BMFF ftyp", () => {
    expect(detectImageFormatFromBytes(makeFtypHeader("heic"))).toBe("heic");
    expect(detectImageFormatFromBytes(makeFtypHeader("mif1", ["heic", "mif1"]))).toBe("heic");
    expect(detectImageFormatFromBytes(makeFtypHeader("mif1"))).toBe("heif");
    expect(detectImageFormatFromBytes(makeFtypHeader("avif", ["mif1"]))).toBe("avif");
  });

  it("rejette SVG, PDF et fichiers arbitraires même avec une fausse extension .jpg", async () => {
    const svgBytes = new Uint8Array(strToBytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>'));
    expect(detectImageFormatFromBytes(svgBytes)).toBe("svg");
    expect(isSupportedInputFormat("svg")).toBe(false);

    const fakeJpgPdf = new File(["%PDF-1.7 fake image content"], "photo.jpg", {
      type: "image/jpeg",
    });
    const inspection = await detectImageFormat(fakeJpgPdf);
    expect(inspection.format).toBe("unknown");
    expect(inspection.isSupported).toBe(false);
  });

  it("détecte un vrai fichier HEIC même sans type MIME déclaré", async () => {
    const heicFile = new File([makeFtypHeader("heic")], "IMG_1234.HEIC", { type: "" });
    const inspection = await detectImageFormat(heicFile);
    expect(inspection.format).toBe("heic");
    expect(inspection.isSupported).toBe(true);
    expect(inspection.needsHeicConversion).toBe(true);
  });

  it("vérifie strictement la signature binaire WebP", () => {
    const validWebP = new Uint8Array([
      ...strToBytes("RIFF"),
      0x10,
      0x00,
      0x00,
      0x00,
      ...strToBytes("WEBP"),
    ]);
    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(isValidWebPBytes(validWebP)).toBe(true);
    expect(isValidWebPBytes(fakePng)).toBe(false);
  });
});

describe("Dimensions, compression et formatage", () => {
  it("redimensionne en conservant le ratio sans jamais agrandir", () => {
    expect(computeTargetDimensions(4000, 3000, 1920, 1920)).toEqual({
      width: 1920,
      height: 1440,
      resized: true,
    });
    expect(computeTargetDimensions(2400, 4800, 1920, 1920)).toEqual({
      width: 960,
      height: 1920,
      resized: true,
    });
    expect(computeTargetDimensions(1200, 800, 1920, 1920)).toEqual({
      width: 1200,
      height: 800,
      resized: false,
    });
  });

  it("calcule fidèlement le pourcentage d'économie", () => {
    // 5.2 Mo -> 420 Ko = ~92.1%
    const stats = computeCompressionStats(5.2 * 1024 * 1024, 420 * 1024);
    expect(stats.savedPercent).toBeGreaterThan(91);
    expect(stats.savedPercent).toBeLessThan(93);
    expect(formatBytesCompact(5.2 * 1024 * 1024)).toBe("5.2 Mo");
    expect(formatBytesCompact(420 * 1024)).toBe("420 Ko");
  });

  it("gère proprement le cas où le fichier optimisé est supérieur à 0", () => {
    expect(computeCompressionStats(0, 100).savedPercent).toBe(0);
    expect(computeCompressionStats(1000, 1200).savedBytes).toBe(0);
  });
});

describe("Chemins Supabase Storage & sécurité", () => {
  it("génère des chemins uniques .webp organisés par concession et véhicule", () => {
    const p1 = generateVehicleImageStoragePath({
      dealershipId: DEALERSHIP_ID,
      vehicleId: VEHICLE_ID,
      isPrimary: true,
    });
    const p2 = generateVehicleImageStoragePath({
      dealershipId: DEALERSHIP_ID,
      vehicleId: VEHICLE_ID,
      index: 1,
      isPrimary: false,
    });

    expect(p1).toMatch(
      new RegExp(`^vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/main_[a-z0-9]+_[a-z0-9]+\\.webp$`)
    );
    expect(p2).toMatch(
      new RegExp(`^vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/image_02_[a-z0-9]+_[a-z0-9]+\\.webp$`)
    );
    expect(p1).not.toBe(p2);
    expect(isValidVehicleImagePath(p1, DEALERSHIP_ID, VEHICLE_ID)).toBe(true);
  });

  it("bloque les chemins cross-tenant, traversal ou non-WebP", () => {
    expect(
      isValidVehicleImagePath(
        `vehicles/${OTHER_DEALERSHIP_ID}/${VEHICLE_ID}/main.webp`,
        DEALERSHIP_ID,
        VEHICLE_ID
      )
    ).toBe(false);
    expect(
      isValidVehicleImagePath(
        `vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/../secret.webp`,
        DEALERSHIP_ID,
        VEHICLE_ID
      )
    ).toBe(false);
    expect(
      isValidVehicleImagePath(
        `vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/main.jpg`,
        DEALERSHIP_ID,
        VEHICLE_ID
      )
    ).toBe(false);
  });

  it("nettoie les noms de fichiers originaux et convertit l'extension en .webp", () => {
    expect(sanitizeOriginalFilename("C:\\fakepath\\IMG_9999.HEIC")).toBe("IMG_9999.HEIC");
    expect(toWebPFilename("Peugeot 208 (GT Line).HEIC")).toBe("Peugeot_208_GT_Line.webp");
  });
});

describe("Validations Zod vehicle_images", () => {
  it("accepte des métadonnées WebP valides", () => {
    const res = vehicleImageRegisterSchema.safeParse({
      vehicle_id: VEHICLE_ID,
      storage_path: `vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/main_abc_123.webp`,
      original_filename: "IMG_4821.HEIC",
      original_size: 5_200_000,
      optimized_size: 420_000,
      mime_type: "image/webp",
      width: 1920,
      height: 1440,
      is_primary: true,
    });
    expect(res.success).toBe(true);
  });

  it("rejette un mime_type non WebP ou un fichier > 1 Mo optimisé", () => {
    const wrongMime = vehicleImageRegisterSchema.safeParse({
      vehicle_id: VEHICLE_ID,
      storage_path: `vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/main.webp`,
      original_filename: "car.jpg",
      original_size: 2_000_000,
      optimized_size: 400_000,
      mime_type: "image/jpeg",
    });
    expect(wrongMime.success).toBe(false);

    const tooLarge = vehicleImageRegisterSchema.safeParse({
      vehicle_id: VEHICLE_ID,
      storage_path: `vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/main.webp`,
      original_filename: "car.png",
      original_size: MAX_ORIGINAL_BYTES,
      optimized_size: MAX_OPTIMIZED_BYTES + 1,
      mime_type: "image/webp",
    });
    expect(tooLarge.success).toBe(false);
  });

  it("valide le schéma de réordonnancement de galerie", () => {
    expect(
      vehicleImageReorderSchema.safeParse({
        vehicle_id: VEHICLE_ID,
        image_ids: [DEALERSHIP_ID, VEHICLE_ID],
      }).success
    ).toBe(true);

    expect(
      vehicleImageReorderSchema.safeParse({
        vehicle_id: VEHICLE_ID,
        image_ids: [],
      }).success
    ).toBe(false);
  });
});
