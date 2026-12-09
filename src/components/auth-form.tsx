"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import { doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { z } from "zod";
import { auth, db } from "@/lib/firebase";
import { formatFirebaseError } from "@/lib/firebase-errors";
import { MonoLogo } from "./mono-logo";

type Mode = "login" | "register" | "reset";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

const registerSchema = loginSchema.extend({
  name: z
    .string()
    .trim()
    .min(1, "Display name is required.")
    .max(80, "Display name must be 80 characters or fewer."),
});

const resetSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);

    const values = new FormData(event.currentTarget);
    const email = String(values.get("email") || "").trim();
    const password = String(values.get("password") || "");
    const name = String(values.get("name") || "").trim();

    try {
      if (mode === "reset") {
        const parsed = resetSchema.safeParse({ email });
        if (!parsed.success) {
          throw new Error(parsed.error.issues[0]?.message || "Invalid email.");
        }
        await sendPasswordResetEmail(auth, parsed.data.email);
        setMessage("If an account exists for that email, a reset link is on its way.");
        return;
      }

      if (mode === "login") {
        const parsed = loginSchema.safeParse({ email, password });
        if (!parsed.success) {
          throw new Error(parsed.error.issues[0]?.message || "Invalid credentials.");
        }
        await signInWithEmailAndPassword(auth, parsed.data.email, parsed.data.password);
        router.replace("/overview");
        return;
      }

      const parsed = registerSchema.safeParse({ name, email, password });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || "Check your registration fields.");
      }

      const credential = await createUserWithEmailAndPassword(
        auth,
        parsed.data.email,
        parsed.data.password
      );
      await updateProfile(credential.user, { displayName: parsed.data.name });

      const batch = writeBatch(db);
      const userRef = doc(db, "users", credential.user.uid);
      batch.set(userRef, {
        displayName: parsed.data.name,
        email: parsed.data.email,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(userRef, "spaces", "personal"), {
        name: "Personal",
        position: 0,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(userRef, "spaces", "work"), {
        name: "Work",
        position: 1,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      try {
        await sendEmailVerification(credential.user);
      } catch {
        // Non-blocking: user can resend verification inside the dashboard.
      }

      router.replace("/overview");
    } catch (reason) {
      setError(formatFirebaseError(reason));
    } finally {
      setBusy(false);
    }
  };

  const title =
    mode === "login"
      ? "Welcome back."
      : mode === "register"
        ? "Create your system."
        : "Reset your password.";

  const subtitle =
    mode === "login"
      ? "A quieter place to organize your tasks, priorities, and spaces."
      : mode === "register"
        ? "Start with Personal & Work spaces ready out of the box."
        : "Enter your account email and we'll send a secure reset link.";

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="brand-row">
          <MonoLogo size={42} />
          <span className="brand">MONO</span>
        </div>

        <p className="eyebrow">YOUR LIFE. ONE SYSTEM.</p>
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>

        <form onSubmit={submit} noValidate>
          {mode === "register" && (
            <div className="field">
              <label htmlFor="name">Display name</label>
              <input
                id="name"
                name="name"
                placeholder="Alex Rivera"
                required
                maxLength={80}
                autoComplete="name"
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              name="email"
              type="email"
              placeholder="you@example.com"
              required
              autoComplete="email"
            />
          </div>

          {mode !== "reset" && (
            <div className="field">
              <label htmlFor="password">Password</label>
              <div className="password-wrap">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder={mode === "register" ? "At least 8 characters" : "••••••••"}
                  required
                  minLength={8}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          )}

          <button className="button" type="submit" disabled={busy}>
            {busy && <Loader2 size={16} className="spin" />}
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : mode === "register"
                  ? "Create account"
                  : "Send reset link"}
          </button>
        </form>

        {error && (
          <div className="error-banner" role="alert">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {message && (
          <div className="success-banner" role="status">
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{message}</span>
          </div>
        )}

        <div className="auth-footer">
          <p className="muted">
            {mode === "login" ? (
              <>
                New to MONO?{" "}
                <Link className="text-link" href="/register">
                  Create an account
                </Link>
              </>
            ) : (
              <Link className="text-link" href="/login">
                Back to sign in
              </Link>
            )}
          </p>
          {mode === "login" && (
            <p className="muted">
              <Link className="text-link" href="/forgot-password">
                Forgot password?
              </Link>
            </p>
          )}
          <p className="muted" style={{ fontSize: 11.5, marginTop: 6 }}>
            <Link className="text-link" href="/privacy">
              Privacy Policy
            </Link>{" "}
            ·{" "}
            <Link className="text-link" href="/terms">
              Terms of Service
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
