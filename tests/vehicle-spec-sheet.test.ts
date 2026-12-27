import { describe, expect, it } from "vitest";
import {
  MAX_SPEC_SHEET_BYTES,
  generateVehicleSpecSheetPath,
  isValidPdfBytes,
  isValidPdfFile,
  isValidVehicleSpecSheetPath,
  sanitizePdfOriginalFilename,
} from "@/lib/vehicles/spec-sheet";
import { vehicleSpecSheetRegisterSchema } from "@/lib/validations/schemas";

const DEALERSHIP_ID = "11111111-1111-1111-1111-111111111111";
const VEHICLE_ID = "22222222-2222-2222-2222-222222222222";
const OTHER_DEALERSHIP_ID = "33333333-3333-3333-3333-333333333333";

function toBytes(str: string): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(str.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < str.length; i++) view[i] = str.charCodeAt(i);
  return view;
}

describe("Fiches techniques PDF véhicules", () => {
  it("détecte une vraie signature binaire %PDF-", async () => {
    expect(isValidPdfBytes(toBytes("%PDF-1.7\n1 0 obj"))).toBe(true);
    expect(isValidPdfBytes(toBytes("  %PDF-1.4\n"))).toBe(true);

    const validFile = new File([toBytes("%PDF-1.7 test content")], "fiche.pdf", {
      type: "application/pdf",
    });
    expect(await isValidPdfFile(validFile)).toBe(true);
  });

  it("rejette un fichier déguisé en .pdf", async () => {
    expect(isValidPdfBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]))).toBe(false);
    expect(isValidPdfBytes(toBytes("<html>not a pdf</html>"))).toBe(false);

    const fakePdf = new File([toBytes("MZ executable payload")], "fiche.pdf", {
      type: "application/pdf",
    });
    expect(await isValidPdfFile(fakePdf)).toBe(false);
  });

  it("génère et valide les chemins Storage isolés par concession et véhicule", () => {
    const p1 = generateVehicleSpecSheetPath({
      dealershipId: DEALERSHIP_ID,
      vehicleId: VEHICLE_ID,
    });
    const p2 = generateVehicleSpecSheetPath({
      dealershipId: DEALERSHIP_ID,
      vehicleId: VEHICLE_ID,
    });

    expect(p1).toMatch(
      new RegExp(`^vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/spec_[a-z0-9]+_[a-z0-9]+\\.pdf$`)
    );
    expect(p1).not.toBe(p2);
    expect(isValidVehicleSpecSheetPath(p1, DEALERSHIP_ID, VEHICLE_ID)).toBe(true);

    expect(
      isValidVehicleSpecSheetPath(
        `vehicles/${OTHER_DEALERSHIP_ID}/${VEHICLE_ID}/spec_abc.pdf`,
        DEALERSHIP_ID,
        VEHICLE_ID
      )
    ).toBe(false);
    expect(
      isValidVehicleSpecSheetPath(
        `vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/spec_abc.jpg`,
        DEALERSHIP_ID,
        VEHICLE_ID
      )
    ).toBe(false);
    expect(
      isValidVehicleSpecSheetPath(
        `vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/../spec_abc.pdf`,
        DEALERSHIP_ID,
        VEHICLE_ID
      )
    ).toBe(false);
  });

  it("nettoie le nom original et garantit l'extension .pdf", () => {
    expect(sanitizePdfOriginalFilename("C:\\fakepath\\Fiche Clio 5.PDF")).toBe(
      "Fiche Clio 5.PDF"
    );
    expect(sanitizePdfOriginalFilename("Brochure_2026")).toBe("Brochure_2026.pdf");
  });

  it("valide le schéma Zod vehicleSpecSheetRegisterSchema", () => {
    expect(
      vehicleSpecSheetRegisterSchema.safeParse({
        vehicle_id: VEHICLE_ID,
        storage_path: `vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/spec_abc_123.pdf`,
        original_filename: "fiche-peugeot-208.pdf",
        file_size: 2_500_000,
      }).success
    ).toBe(true);

    expect(
      vehicleSpecSheetRegisterSchema.safeParse({
        vehicle_id: VEHICLE_ID,
        storage_path: `vehicles/${DEALERSHIP_ID}/${VEHICLE_ID}/spec_abc_123.pdf`,
        original_filename: "huge.pdf",
        file_size: MAX_SPEC_SHEET_BYTES + 1,
      }).success
    ).toBe(false);
  });
});
