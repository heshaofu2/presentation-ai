import { productName } from "@/config/brand";
import { policyVersion } from "@/lib/account";

export default async function Policy({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const en = (await searchParams).lang === "en";
  const contact = process.env.PRESENTATION_ACCOUNT_CONTACT;
  return (
    <article
      lang={en ? "en" : "zh-CN"}
      className="mx-auto max-w-2xl space-y-5 px-6 py-14 leading-7"
    >
      <p className="text-muted-foreground">{productName} · {policyVersion}</p>
      <h1 className="text-2xl font-semibold">{en ? "Terms of use" : "用户协议"}</h1>
      <p>
        {en
          ? `${productName} lets you create, import, edit and export presentations. Only upload materials you have the right to use. Keep verification codes and personal import keys private. Report a lost phone promptly.`
          : `「${productName}」提供演示文稿创建、导入、编辑和导出服务。请仅上传你有权使用的内容，妥善保管验证码和个人导入密钥。若手机号停用或丢失，请及时换绑或申诉。`}
      </p>
      <p>
        {en
          ? `You retain your rights to your content. ${productName} processes it to provide the service. New accounts have no paid AI access by default. Do not abuse verification, upload or generation services.`
          : `你保留对文稿的权利，并授权「${productName}」为提供服务处理文稿。新账号默认不开通付费 AI 功能。请勿滥用验证码、上传和生成服务。`}
      </p>
      <h2 id="privacy" className="pt-5 text-2xl font-semibold">
        {en ? "Privacy policy" : "隐私政策"}
      </h2>
      <p>
        {en
          ? "We use your number to sign you in, identify your account and process number changes. Alibaba Cloud receives the number to send and verify SMS codes. We keep verification status, consent version and time, plus pseudonymous network and number identifiers to limit abuse. The server does not save SMS codes."
          : "手机号用于登录、识别账号和换绑。我们向阿里云号码认证服务提供手机号以发送和核验验证码。系统记录验证状态、协议版本、同意时间，并用经过摘要处理的网络地址和号码限制滥用。服务器不保存短信验证码。"}
      </p>
      <p>
        {en
          ? "Your account, private presentations, images and revision history are stored to support editing and recovery. Drafts may remain on this device after sign-out. Avoid using a shared browser. When enabled, AI services process the content you submit for generation."
          : "账号、默认私有的文稿、图片和历史版本用于编辑和恢复。本机可能在退出后保留未保存的草稿，请避免使用公用浏览器。开通 AI 后，使用生成服务时相关内容会提供给模型服务商处理。"}
      </p>
      <p>
        {en
          ? "Use Account settings to change your phone or request closure. You can request access, correction or deletion of your data or withdraw consent through support. We retain data only for the service or as legally required."
          : "你可以在账号设置中换绑手机号或申请注销，也可联系运营方查阅、更正、删除个人信息或撤回同意。我们仅在服务所需或依法应当保留的期限内保存相关数据。"}
      </p>
      <p>
        {en ? "Operator and support" : "运营方及申诉渠道"} ·{" "}
        {contact || (en ? "Contact your site administrator" : "联系本站管理员")}
      </p>
    </article>
  );
}
