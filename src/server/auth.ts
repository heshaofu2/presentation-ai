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
  type Session,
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
    } & DefaultSession["user"];
  }

  interface User {
    hasAccess: boolean;
    role: string;
  }
}

class CredentialLoginRateLimit extends CredentialsSignin {
  code = "rate_limited";
}

const providers: NextAuthConfig["providers"] = [];
if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    GoogleProvider({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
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
          },
        });

        const matches = await verifyPassword(password, user?.password);
        if (!matches || !user?.hasAccess) return null;

        await releaseCredentialAttempt(attempt);
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role,
          hasAccess: user.hasAccess,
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
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.hasAccess = user.hasAccess;
        token.name = user.name;
        token.image = user.image;
        token.picture = user.image;
        token.location = (user as Session["user"]).location;
        token.role = user.role;
        token.isAdmin = user.role === "ADMIN";
      }

      // Handle updates
      if (trigger === "update" && (session as Session)?.user) {
        const user = await db.user.findUnique({
          where: { id: token.id as string },
          select: { hasAccess: true, role: true },
        });
        if (session) {
          token.name = (session as Session).user.name;
          token.image = (session as Session).user.image;
          token.picture = (session as Session).user.image;
          token.location = (session as Session).user.location;
          token.role = (session as Session).user.role;
          token.isAdmin = (session as Session).user.role === "ADMIN";
        }
        if (user) {
          token.hasAccess = user?.hasAccess ?? false;
          token.role = user.role;
          token.isAdmin = user.role === "ADMIN";
        }
      }

      return token;
    },
    async session({ session, token }) {
      session.user.id = token.id as string;
      session.user.hasAccess = token.hasAccess as boolean;
      session.user.location = token.location as string;
      session.user.role = token.role as string;
      session.user.isAdmin = token.role === "ADMIN";
      return session;
    },
    async signIn({ user, account }) {
      if (account?.provider === "google") {
        const dbUser = await db.user.findUnique({
          where: { email: user.email! },
          select: { id: true, hasAccess: true, role: true },
        });

        if (dbUser) {
          user.hasAccess = dbUser.hasAccess;
          user.role = dbUser.role;
        } else {
          user.hasAccess = false;
          user.role = "USER";
        }
      }

      return true;
    },
  },

  adapter: PrismaAdapter(db) as Adapter,
  providers,
});
