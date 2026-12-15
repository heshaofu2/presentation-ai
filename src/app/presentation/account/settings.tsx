"use client";

import { useState, type FormEvent } from "react";
import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SmsFields, accountPost, accountMessage } from "@/components/account/SmsFields";

export function AccountSettings({
  phone,
  admin,
  email,
  pending,
  enabled,
  contact,
}: {
  phone: string | null;
  admin: boolean;
  email?: string | null;
  pending: boolean;
  enabled: boolean;
  contact?: string;
}) {
  const [requested, setRequested] = useState(pending);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const { update } = useSession();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const result = await accountPost(
      "phone",
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (result.error) {
      setMessage(accountMessage(result.error));
      setBusy(false);
    } else if (result.changed) {
      await signOut({ redirectTo: "/auth/signin" });
    } else {
      await update();
      window.location.reload();
    }
  }

  async function toggleClosure() {
    if (
      !requested &&
      !window.confirm("提交注销申请？通过人工审核后，账号将关闭，文稿将无法访问。请提前导出。")
    )
      return;
    setBusy(true);
    const result = await accountPost("closure", { requestClosure: !requested });
    setMessage(
      result.error
        ? accountMessage(result.error)
        : requested
          ? "已撤回申请"
          : "已提交，等待人工审核",
    );
    if (!result.error) setRequested(!requested);
    setBusy(false);
  }

  return (
    <main className="mx-auto grid max-w-lg gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold">账号设置</h1>
      <section className="grid gap-4 rounded-xl border p-5">
        {email && <p className="break-all text-sm">邮箱 · {email}</p>}
        <div className="flex items-center justify-between gap-2 text-sm">
          <span>手机 · {phone || "未绑定"}</span>
          {enabled && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                setEditing(!editing);
                setMessage("");
              }}
            >
              {editing ? "取消" : phone ? "换绑手机号" : "绑定手机号"}
            </Button>
          )}
        </div>
        {admin && <p className="text-sm text-muted-foreground">管理员仍需使用邮箱密码登录。</p>}
        {editing && (
          <form className="grid gap-4 border-t pt-4" onSubmit={submit}>
            {(!phone || admin) && (
              <label className="grid gap-2 text-sm">
                原账号密码
                <Input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                />
              </label>
            )}
            {phone && <SmsFields purpose="old" currentPhone={phone} />}
            <SmsFields purpose={phone ? "new" : "bind"} />
            <p className="text-sm text-muted-foreground">
              {phone
                ? "换绑后所有设备需重新登录，原导入密钥失效。请先确认其他页面的文稿已保存。"
                : "请使用尚未注册的号码。绑定后可继续访问本账号的全部文稿。"}
            </p>
            <Button type="submit" disabled={busy}>
              {phone ? "确认换绑并退出" : "确认绑定"}
            </Button>
          </form>
        )}
        <p className="text-sm text-muted-foreground">
          原手机号无法使用时，请联系{contact || "本站管理员"}人工申诉。
        </p>
      </section>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-4 text-sm underline">
        <Link href="/presentation/cli">Skill 导入密钥</Link>
        <Link href="/auth/policy">用户协议与隐私政策</Link>
      </div>
      <div className="flex items-center justify-between border-t pt-4">
        <Button
          variant="ghost"
          className="text-destructive"
          disabled={busy}
          onClick={toggleClosure}
        >
          {requested ? "撤回注销申请" : "申请注销账号"}
        </Button>
        <Button variant="outline" onClick={() => signOut({ redirectTo: "/auth/signin" })}>
          退出登录
        </Button>
      </div>
    </main>
  );
}
