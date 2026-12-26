import { notFound } from "next/navigation";

import PresentationPage from "@/app/presentation/[id]/page";
import PresentationLayout from "@/app/presentation/layout";
import { SharedPresentationViewer } from "@/components/presentation/present-mode/SharedPresentationViewer";
import {
  isPublicPresentationPath,
  presentationSharePath,
} from "@/lib/presentation/share-link";
import { getSharedPresentation } from "@/server/share/presentation";

export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  if (!isPublicPresentationPath(presentationSharePath(id))) {
    const legacyView = await PresentationPage(props);
    return <PresentationLayout>{legacyView}</PresentationLayout>;
  }

  const presentation = await getSharedPresentation(id);
  if (!presentation) notFound();
  return <SharedPresentationViewer key={id} presentation={presentation} />;
}
