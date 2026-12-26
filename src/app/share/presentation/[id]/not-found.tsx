export default function ShareUnavailable() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">分享链接不可用</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          请向文稿作者确认分享状态或索取新的链接。
        </p>
      </div>
    </main>
  );
}
