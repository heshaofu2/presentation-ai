"use client";

import { useTranslations } from "next-intl";
import { AccountMenu } from "@/components/account/AccountMenu";
import { ArrowLeft, Palette, Sparkles } from "lucide-react";
import * as motion from "motion/react-client";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// Import our new components
import { updatePresentation } from "@/lib/presentation/save-client";
import ProductLogo from "@/components/globals/product-logo";
import { ExportButton } from "@/components/presentation/buttons/ExportButton";
import { PresentButton } from "@/components/presentation/buttons/PresentButton";
import { ShareButton } from "@/components/presentation/buttons/ShareButton";
import { PresentationMenu } from "@/components/presentation/controls/PresentationMenu";
import { PendingCopilotRun } from "@/components/presentation/agent/PendingCopilotRun";
import { PresentationSavingIndicator } from "@/components/presentation/core/PresentationSavingIndicator";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePresentationState } from "@/states/presentation-state";

interface PresentationHeaderProps {
  title?: string;
}

export default function PresentationHeader({ title }: PresentationHeaderProps) {
  const t = useTranslations("editor");
  const currentPresentationTitle = usePresentationState(
    (s) => s.currentPresentationTitle,
  );
  const isPresenting = usePresentationState((s) => s.isPresenting);
  const currentPresentationId = usePresentationState(
    (s) => s.currentPresentationId,
  );
  const reviewing = usePresentationState((s) => !!s.onReviewExit);
  const isReadOnly = usePresentationState((s) => s.isReadOnly);
  const setActiveRightPanel = usePresentationState(
    (s) => s.setActiveRightPanel,
  );

  const { status, data: session } = useSession();

  const [presentationTitle, setPresentationTitle] = useState<string>(
    t("presentation"),
  );
  const pathname = usePathname();
  const { id } = useParams<{ id?: string }>();

  const isUtility = pathname === "/presentation/cli" || pathname === "/presentation/account";
  const isPresentationPage = !isUtility &&
    (pathname.startsWith("/presentation/") ||
      pathname.startsWith("/share/presentation/")) &&
    !pathname.includes("generate");
  const showPresentationTitle = !isUtility && pathname !== "/presentation";

  const isLoggedOut = status === "unauthenticated";
  const showBrand = isLoggedOut || pathname === "/presentation";

  // Update title when it changes in the state
  useEffect(() => {
    if (currentPresentationTitle) {
      setPresentationTitle(currentPresentationTitle);
    } else if (title) {
      setPresentationTitle(title);
    }
  }, [currentPresentationTitle, title]);

  if (pathname === "/presentation/create")
    return (
      <header
        className="notranslate flex min-h-12 w-full max-w-screen items-center justify-between gap-2 overflow-clip border-accent px-2 py-2"
        translate="no"
      >
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/presentation"
            aria-label={t("backToDashboard")}
            className="rounded-full p-2 hover:bg-accent"
          >
            <ArrowLeft className="size-5" />
          </Link>

          <motion.div
            initial={false}
            layout="position"
            transition={{ duration: 1 }}
          >
            <Link href="/" className="inline-flex transition-transform active:scale-95">
              <ProductLogo />
            </Link>
          </motion.div>
        </div>

        {/* <SideBarDropdown /> */}
      </header>
    );

  return (
    <header
      className="notranslate flex min-h-12 w-full items-center justify-between gap-3 overflow-hidden border-b border-accent bg-background px-3 py-2 sm:px-4"
      translate="no"
    >
      {/* Left section with breadcrumb navigation */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Link href="/presentation" className="inline-flex shrink-0">
          <ProductLogo compact={!showBrand} />
        </Link>
        {isPresentationPage && !isLoggedOut && (
          <PresentationMenu readOnly={isReadOnly || reviewing} />
        )}
        {isLoggedOut && showPresentationTitle ? (
          <span className="truncate text-sm font-medium text-foreground sm:hidden">
            {presentationTitle}
          </span>
        ) : !isLoggedOut && showPresentationTitle ? (
          <Input
            type="text"
            id="presentation-title-input"
            value={presentationTitle}
            onChange={(event) => {
              const title = event.target.value;
              setPresentationTitle(title);
              if (currentPresentationId && !isReadOnly) {
                usePresentationState.getState().setCurrentPresentation(currentPresentationId, title);
                void updatePresentation({id: currentPresentationId, title}, 600);
              }
            }}
            disabled={isReadOnly || reviewing}
            className="line-clamp-1 h-auto min-w-0 flex-1 cursor-text rounded-xs border-none bg-transparent p-0 font-medium text-ellipsis shadow-none outline-none sm:max-w-96"
            style={{
              appearance: "none",
            }}
          />
        ) : null}
      </div>

      {isLoggedOut && showPresentationTitle ? (
        <div className="pointer-events-none absolute top-1/2 left-1/2 w-[min(60vw,40rem)] -translate-x-1/2 -translate-y-1/2 px-3 text-center">
          <span className="line-clamp-1 text-lg font-medium text-foreground">
            {presentationTitle}
          </span>
        </div>
      ) : null}

      {/* Right section with actions */}
      <div className="scrollbar-hide flex max-w-[56vw] shrink-0 items-center gap-2 overflow-x-auto md:max-w-none md:overflow-visible">
        {/* Saving indicator - Placed right before Theme button */}
        {showPresentationTitle && !isPresenting && !isReadOnly && (
          <PresentationSavingIndicator />
        )}

        {id && id === currentPresentationId && isPresentationPage && !isPresenting && !isReadOnly && session?.user.aiEnabled && (
          <PendingCopilotRun id={id} />
        )}
        {id && isPresentationPage && !isPresenting && !isReadOnly && session?.user.aiEnabled && (
          <Button
            variant="ghost"
            className="h-9 gap-1.5"
            aria-label={t("agentOpen")}
            onClick={() => {
              const state = usePresentationState.getState();
              const slideId = state.currentSlideId ?? state.slides[0]?.id;
              if (!slideId || state.cardEditRequest || reviewing) return;
              state.setCardEditRequest({
                id: crypto.randomUUID(),
                mode: "deck",
                slideId,
                operation: "conversation",
                prompt: "",
              });
              setActiveRightPanel("agent");
            }}
          >
            <Sparkles className="size-4" /> Copilot
          </Button>
        )}

        {/* Theme button - Only in presentation page, not outline or present mode */}
        {isPresentationPage && !isPresenting && !isReadOnly && (
          <Button
            variant="ghost"
            className="h-9 gap-1.5"
            onClick={() => setActiveRightPanel("theme")}
          >
            <Palette className="size-4" />
            <span className="sr-only">
              {t("theme")}
            </span>
            <span className="hidden sm:inline">
              {t("theme")}
            </span>
          </Button>
        )}

        {/* Export button - Only in presentation page, not outline or present mode */}
        {isPresentationPage && !isPresenting && !isReadOnly && <ExportButton />}

        {id && isPresentationPage && !isPresenting && !isReadOnly && (
          <ShareButton key={id} presentationId={id} />
        )}

        {/* Present button - Only in presentation page, not outline */}
        {isPresentationPage && !reviewing && <PresentButton />}
        {!isPresenting && <AccountMenu />}

      </div>
    </header>
  );
}
