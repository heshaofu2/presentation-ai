import { PresentationDashboard } from "@/components/notebook/presentation/components/PresentationDashboard";
import { env } from "@/env";
import { cloudModel } from "@/lib/ai/cloud-model";
import { connection } from "next/server";

export default async function PresentationPage() {
  await connection();
  const aliyun = cloudModel(env, "aliyun");
  return (
    <PresentationDashboard
      cloudProvider={cloudModel(env).provider}
      aliyunModel={
        aliyun.provider === "aliyun" && aliyun.apiKey ? aliyun.modelId : undefined
      }
    />
  );
}
