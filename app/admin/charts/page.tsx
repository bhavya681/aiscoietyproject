import { redirect } from "next/navigation";

export default function AdminChartsRedirect() {
  redirect("/admin/reports?tab=charts");
}
