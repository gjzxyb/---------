import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { MiniappError } from "./core";

export async function requireMiniappManager(request: Request) {
  const origin = new URL(process.env.NEXTAUTH_URL || request.url).origin;
  if (request.method !== "GET" && request.headers.get("origin") !== origin)
    throw new MiniappError(
      403,
      "INVALID_ORIGIN",
      "请求来源无效，请刷新管理页面。",
    );
  const session = await getServerSession(authOptions);
  if (!session?.user?.id)
    throw new MiniappError(401, "UNAUTHORIZED", "请先登录 WEB 管理账号。");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, status: true },
  });
  if (
    !user ||
    user.status !== "ACTIVE" ||
    !["SUPER_ADMIN", "SCHOOL_ADMIN", "TEACHER"].includes(user.role)
  )
    throw new MiniappError(403, "FORBIDDEN", "当前账号没有小程序管理权限。");
  return { ...user, canConfigure: user.role !== "TEACHER" };
}
