import { connection } from "next/server";
import { Suspense } from "react";
import { publicSignup } from "@/server/sms";
import { SignInForm } from "./form";

export default async function SignIn() {
  await connection();
  return (
    <Suspense>
      <SignInForm
        canRegister={publicSignup()}
        contact={process.env.PRESENTATION_ACCOUNT_CONTACT}
      />
    </Suspense>
  );
}
