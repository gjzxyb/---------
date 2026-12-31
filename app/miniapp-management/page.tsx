import { requireRole } from "@/lib/auth/guards";
import Management from "./management";

export const dynamic = "force-dynamic";

export default async function MiniappManagementPage() {
  await requireRole(["SUPER_ADMIN", "SCHOOL_ADMIN", "TEACHER"]);
  return <Management />;
}
