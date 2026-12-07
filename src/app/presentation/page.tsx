import { PresentationDashboard } from "@/components/notebook/presentation/components/PresentationDashboard";
import { env } from "@/env";
import { connection } from "next/server";

export default async function PresentationPage() {
  await connection();
  return <PresentationDashboard useArkDeepSeek={Boolean(env.ARK_DEEPSEEK_MODEL)} />;
}
