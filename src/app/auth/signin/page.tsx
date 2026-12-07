"use client";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getProviders, signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useState } from "react";
import { FaGoogle } from "react-icons/fa";

export default function SignIn() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}

function SignInForm() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") ?? "/";
  const error = searchParams.get("error");
  const authenticationError = "Authentication error. Please try again.";
  const [providers, setProviders] = useState<Awaited<ReturnType<typeof getProviders>>>(null);
  const [credentialsError, setCredentialsError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void getProviders().then(setProviders);
  }, []);

  const handleCredentials = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCredentialsError(undefined);
    setSubmitting(true);
    const form = new FormData(event.currentTarget);

    try {
      const result = await signIn("credentials", {
        email: form.get("email"),
        password: form.get("password"),
        redirect: false,
        redirectTo: callbackUrl,
      });
      if (result?.ok && result.url) {
        window.location.assign(result.url);
        return;
      }
      setCredentialsError(
        result?.code === "rate_limited"
          ? "Too many failed sign-in attempts. Please try again later."
          : authenticationError,
      );
    } catch {
      setCredentialsError(authenticationError);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignIn = async (provider: string) => {
    await signIn(provider, { callbackUrl });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-slate-900 px-4">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="space-y-1 text-center">
          <CardTitle className="text-2xl font-bold">Welcome back</CardTitle>
          <CardDescription>Sign in to your account to continue</CardDescription>
          {(error || credentialsError) && (
            <div
              className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative"
              role="alert"
            >
              <span className="block sm:inline">
                {credentialsError ?? authenticationError}
              </span>
            </div>
          )}
        </CardHeader>
        <CardContent className="grid gap-4">
          {providers?.credentials && (
            <form className="grid gap-3" onSubmit={handleCredentials}>
              <label className="grid gap-1 text-sm">
                Email
                <input
                  className="rounded-md border px-3 py-2"
                  required
                  type="email"
                  name="email"
                  autoComplete="username"
                />
              </label>
              <label className="grid gap-1 text-sm">
                Password
                <input
                  className="rounded-md border px-3 py-2"
                  required
                  type="password"
                  name="password"
                  autoComplete="current-password"
                />
              </label>
              <Button type="submit" disabled={submitting}>
                Sign in
              </Button>
            </form>
          )}
          {providers?.google && (
            <Button
              variant="outline"
              className="flex items-center justify-center gap-2"
              onClick={() => handleSignIn("google")}
            >
              <FaGoogle className="h-4 w-4" />
              Sign in with Google
            </Button>
          )}
        </CardContent>
        <CardFooter className="flex flex-col items-center justify-center gap-2">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            By signing in, you agree to our Terms of Service and Privacy Policy.
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
