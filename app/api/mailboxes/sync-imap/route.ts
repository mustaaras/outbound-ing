import { NextResponse } from "next/server";
import { getAuthedUser } from "@/lib/auth-helper";
import {
  syncUserMailboxesImap,
  getImapSyncStatusForUser,
} from "@/lib/outbound/imap-sync";

export async function POST() {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await syncUserMailboxesImap(user.id, { force: true });
  return NextResponse.json({
    success: true,
    result,
    imapSync: getImapSyncStatusForUser(user.id),
  });
}
