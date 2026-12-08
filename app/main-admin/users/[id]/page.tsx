import { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import UserDetailClient from "./UserDetailClient";

type Membership = {
  _id: string;
  societyId: string;
  societyName: string;
  societySlug: string;
  role: string;
  flat: string;
  status: string;
  createdAt: string;
};

type SocietyOption = {
  _id: string;
  name: string;
  slug: string;
};

type UserDetail = {
  user: {
    _id: string;
    name: string;
    email: string;
    phone: string;
    address: string;
    role: string;
    platformAdmin: boolean;
    activeSocietyId: string | null;
    activeSociety: SocietyOption | null;
    memberships: Membership[];
    createdAt: string;
    updatedAt: string;
  };
  activeSociety: SocietyOption | null;
  memberships: Membership[];
  stats: {
    billsCount: number;
    paymentsCount: number;
    auditCount: number;
    societyCount: number;
    ownedSocieties: number;
    adminSocieties: number;
  };
};

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: `User ${id} | Website Admin` };
}

async function fetchUserDetail(userId: string): Promise<UserDetail | null> {
  const { default: User } = await import("@/app/models/User");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: Society } = await import("@/app/models/Society");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: AuditLog } = await import("@/app/models/AuditLog");

  const user = await User.findById(userId)
    .select("name email phone address role platformAdmin activeSocietyId createdAt updatedAt")
    .lean();

  if (!user) return null;

  const memberships = await Membership.find({ userId }).lean();

  const societyIds = memberships.map(m => String(m.societyId));
  const societies = await Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean();
  const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));

  const activeSociety = user.activeSocietyId ? societyMap.get(String(user.activeSocietyId)) : null;

  const [billsCount, paymentsCount, auditCount] = await Promise.all([
    Bill.countDocuments({ userId }),
    Payment.countDocuments({ userId, status: "success" }),
    AuditLog.countDocuments({ actorId: userId }),
  ]);

  return {
    user: {
      ...user,
      _id: String(user._id),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    },
    activeSociety: activeSociety ? { _id: String(user.activeSocietyId), name: activeSociety.name, slug: activeSociety.slug } : null,
    memberships: memberships.map(m => ({
      _id: String(m._id),
      societyId: String(m.societyId),
      societyName: societyMap.get(String(m.societyId))?.name || "Unknown",
      societySlug: societyMap.get(String(m.societyId))?.slug || "unknown",
      role: m.role,
      flat: m.flat ?? "",
      status: m.status ?? "active",
      createdAt: m.createdAt,
    })),
    stats: {
      billsCount,
      paymentsCount,
      auditCount,
      societyCount: memberships.length,
      ownedSocieties: memberships.filter(m => m.role === "owner").length,
      adminSocieties: memberships.filter(m => m.role === "admin").length,
    },
  };
}

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdminOrRedirect();

  const { id } = await params;
  const detail = await fetchUserDetail(id);

  if (!detail) {
    notFound();
  }

  return <UserDetailClient initialDetail={detail} userId={id} />;
}
