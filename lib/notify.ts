import "server-only";
import { db } from "@/lib/db";
import { push } from "@/lib/push";

type NotifyInput = {
  userId: string;
  type: string;
  title: string;
  body: string;
  rideId?: string | null;
  url?: string | null;
};

export async function notify(n: NotifyInput) {
  const row = await db.notification.create({
    data: {
      userId: n.userId,
      type: n.type,
      title: n.title,
      body: n.body,
      rideId: n.rideId ?? null,
      url: n.url ?? null,
    },
  });
  push([n]);
  return row;
}

export async function notifyMany(list: NotifyInput[]) {
  if (list.length === 0) return;
  await db.notification.createMany({
    data: list.map((n) => ({
      userId: n.userId,
      type: n.type,
      title: n.title,
      body: n.body,
      rideId: n.rideId ?? null,
      url: n.url ?? null,
    })),
  });
  push(list);
}

export async function audit(adminId: string, action: string, targetType: string, targetId?: string | null, details?: string) {
  await db.auditLog.create({
    data: { adminId, action, targetType, targetId: targetId ?? null, details: details ?? null },
  });
}
