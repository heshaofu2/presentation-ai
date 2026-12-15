import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { smsEnabled } from "@/server/aliyun-sms";
import { db } from "@/server/db";
import { AccountSettings } from "./settings";

export default async function AccountPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/signin");
  const account = await db.user.findUnique({
    where: { id: session.user.id },
    select: { closureRequestedAt: true },
  });
  return (
    <AccountSettings
      phone={session.user.maskedPhone}
      admin={session.user.isAdmin}
      email={session.user.email}
      enabled={smsEnabled()}
      pending={!!account?.closureRequestedAt}
      contact={process.env.PRESENTATION_ACCOUNT_CONTACT}
    />
  );
}
