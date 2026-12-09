import { isValidObjectId } from "@/app/lib/auth";
import Building from "@/app/models/Building";
import Wing from "@/app/models/Wing";
import Flat from "@/app/models/Flat";

export function validId(value: unknown): value is string {
  return typeof value === "string" && isValidObjectId(value);
}

export async function getBuildingInSociety(id: string, societyId: string) {
  return Building.findOne({ _id: id, societyId });
}

export async function getWingInSociety(id: string, societyId: string) {
  return Wing.findOne({ _id: id, societyId });
}

export async function getFlatInSociety(id: string, societyId: string) {
  return Flat.findOne({ _id: id, societyId });
}

export function serializeFlat(flat: Record<string, unknown>) {
  return { ...flat, _id: String(flat._id), societyId: String(flat.societyId), buildingId: String(flat.buildingId), wingId: String(flat.wingId) };
}

export function serializeHierarchy(buildings: Array<Record<string, unknown>>, wings: Array<Record<string, unknown>>, flats: Array<Record<string, unknown>>) {
  return buildings.map((building) => ({
    ...building,
    _id: String(building._id),
    societyId: String(building.societyId),
    wings: wings.filter((wing) => String(wing.buildingId) === String(building._id)).map((wing) => ({
      ...wing,
      _id: String(wing._id),
      societyId: String(wing.societyId),
      buildingId: String(wing.buildingId),
      flats: flats.filter((flat) => String(flat.wingId) === String(wing._id)).map(serializeFlat),
    })),
  }));
}
