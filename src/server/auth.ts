import { maskedPhone } from "@/lib/account";
import { smsEnabled } from "@/server/aliyun-sms";
import { canLoginWithSms, loginWithSms } from "@/server/sms";
import { env } from "@/env";
import {
  releaseCredentialAttempt,
  reserveCredentialAttempt,
} from "@/server/credential-login-limiter";
import { db } from "@/server/db";
import { MAX_PASSWORD_BYTES, verifyPassword } from "@/server/password";
import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth, {
  CredentialsSignin,
  type DefaultSession,
  type NextAuthConfig,
} from "next-auth";
import { type Adapter } from "next-auth/adapters";
import Credentials from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
declare module "next-auth" {
  interface Session extends DefaultSession {
    user: {
      id: string;
      hasAccess: boolean;
      location?: string;
      role: string;
      isAdmin: boolean;
      aiEnabled: boolean;
      maskedPhone: string | null;
      locale: string;
      sessionVersion: number;
    } & DefaultSession["user"];
  }

  interface User {
    hasAccess: boolean;
    role: string;
    sessionVersion?: number;
  }
}

class CredentialLoginRateLimit extends CredentialsSignin {
  code = "rate_limited";
}

const providers: NextAuthConfig["providers"] = [];
if (
  process.env.PRESENTATION_GOOGLE_LOGIN === "1" &&
  env.GOOGLE_CLIENT_ID &&
  env.GOOGLE_CLIENT_SECRET
) {
  providers.push(
    GoogleProvider({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    }),
  );
}

if (smsEnabled()) {
  providers.push(
    Credentials({
      id: "sms",
      name: "SMS",
      credentials: { phone: {}, challenge: {}, code: {}, policy: {} },
      async authorize(input) {
        try {
          return await loginWithSms(input);
        } catch {
          // Auth.js normally logs the original exception, which may contain PII.
          console.warn("SMS sign-in failed");
          return null;
        }
      },
    }),
  );
}

if (env.PRESENTATION_PASSWORD_LOGIN === "1") {
  providers.push(
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize({ email, password }, request) {
        if (
          typeof email !== "string" ||
          typeof password !== "string" ||
          !password ||
          Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
        ) {
          return null;
        }

        const loginEmail = email.trim().toLowerCase();
        if (!loginEmail || loginEmail.length > 254 || loginEmail.includes("\0")) {
          return null;
        }

        const attempt = await reserveCredentialAttempt(request);
        if (!attempt) throw new CredentialLoginRateLimit();

        const user = await db.user.findUnique({
          where: { email: loginEmail },
          select: {
            id: true,
            email: true,
            name: true,
            image: true,
            role: true,
            hasAccess: true,
            password: true,
            closedAt: true,
            sessionVersion: true,
          },
        });

        const matches = await verifyPassword(password, user?.password);
        if (!matches || !user?.hasAccess || user.closedAt) return null;

        await releaseCredentialAttempt(attempt);
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role,
          hasAccess: user.hasAccess,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  );
}

export const { auth, handlers, signIn, signOut } = NextAuth({
  trustHost: true,
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, user, account }) {
      const id = user?.id ?? token.id;
      if (typeof id !== "string") return null;
      const current = await db.user.findUnique({
        where: { id },
        select: {
          sessionVersion: true,
          role: true,
          hasAccess: true,
          aiEnabled: true,
          phone: true,
          phoneVerifiedAt: true,
          locale: true,
          closedAt: true,
          name: true,
          image: true,
          location: true,
        },
      });
      if (!current?.hasAccess || current.closedAt) return null;
      // Tokens issued before the migration belong to version zero only.
      if ((user?.sessionVersion ?? token.sessionVersion ?? 0) !== current.sessionVersion)
        return null;
      const method = account?.provider ?? token.method;
      if (
        current.role === "ADMIN" &&
        method &&
        method !== "credentials" &&
        !(method === "sms" && smsEnabled() && canLoginWithSms({ ...current, id }))
      ) {
        return null;
      }
      token.id = id;
      token.method = method;
      token.sessionVersion = current.sessionVersion;
      token.role = current.role;
      token.aiEnabled = current.aiEnabled || current.role === "ADMIN";
      token.maskedPhone = maskedPhone(current.phone);
      token.locale = current.locale;
      token.name = current.name;
      token.picture = current.image;
      token.location = current.location;
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.id as string;
      session.user.hasAccess = true;
      session.user.location = token.location as string;
      session.user.role = token.role as string;
      session.user.isAdmin = token.role === "ADMIN";
      session.user.aiEnabled = token.aiEnabled === true;
      session.user.maskedPhone = token.maskedPhone as string | null;
      session.user.locale = token.locale as string;
      session.user.sessionVersion = token.sessionVersion as number;
      return session;
    },
    async signIn({ user, account }) {
      if (account?.provider !== "google") return true;
      const linked = await db.account.findUnique({
        where: {
          provider_providerAccountId: {
            provider: account.provider,
            providerAccountId: account.providerAccountId,
          },
        },
        select: { user: { select: { hasAccess: true, role: true, sessionVersion: true } } },
      });
      if (!linked?.user.hasAccess || linked.user.role === "ADMIN") return false;
      user.sessionVersion = linked.user.sessionVersion;
      return true;
    },
  },
  adapter: PrismaAdapter(db) as Adapter,
  providers,
});

export function aiForbidden() {
  return Response.json({ error: "AI access is disabled for this account." }, { status: 403 });
}
