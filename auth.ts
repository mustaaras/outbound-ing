import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { authConfig } from "@/auth.config";

const hasGoogle = Boolean(
  process.env.GOOGLE_CLIENT_ID?.trim() &&
    process.env.GOOGLE_CLIENT_SECRET?.trim()
);

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    ...(hasGoogle
      ? [
          Google({
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          }),
        ]
      : []),
    Credentials({
      name: "Email & Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = String(credentials?.email || "").trim().toLowerCase();
        const password = String(credentials?.password || "");
        if (!email || !password) return null;

        const user = await db.user.findUnique({ where: { email } });
        if (!user || !user.password) return null;

        const ok = await bcrypt.compare(password, user.password);
        if (!ok) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name || user.senderName || user.email.split("@")[0],
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "google" && user.email) {
        const email = user.email.trim().toLowerCase();
        const existing = await db.user.findUnique({
          where: { email },
          select: { id: true },
        });
        if (!existing) {
          const created = await db.user.create({
            data: {
              email,
              name: user.name || email.split("@")[0],
              senderName: user.name || email.split("@")[0],
            },
            select: { id: true, name: true },
          });
          user.id = created.id;
          try {
            const { sendWelcomeEmail } = await import(
              "@/lib/transactional-email"
            );
            void sendWelcomeEmail({ to: email, name: created.name }).catch(
              (err) => console.error("[Brevo] Welcome email failed:", err)
            );
          } catch (err) {
            console.error("[Brevo] Welcome email failed:", err);
          }
        } else {
          user.id = existing.id;
        }
      }
      return true;
    },
    async jwt({ token, user, account }) {
      if (user?.id) {
        token.id = user.id;
      }
      if (user?.email) {
        token.email = user.email;
      }
      if (account?.provider === "google" && token.email) {
        const dbUser = await db.user.findUnique({
          where: { email: String(token.email).trim().toLowerCase() },
          select: { id: true },
        });
        if (dbUser?.id) {
          token.id = dbUser.id;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.id) {
        session.user.id = String(token.id);
      }
      if (session.user && token.email) {
        session.user.email = String(token.email);
      }
      return session;
    },
  },
});
