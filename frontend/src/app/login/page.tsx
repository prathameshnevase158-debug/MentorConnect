
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export default function LoginPage() {
  const router = useRouter();

  const [isLogin, setIsLogin] = useState(true);
  const [isForgotPassword, setIsForgotPassword] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("student");

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  // LOGIN AND REGISTER
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api"}/auth/${isLogin ? "login" : "register"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isLogin
              ? { email, password }
              : { name, email, password, role }
          ),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Something went wrong");
      }

      if (data.session?.access_token) {
        localStorage.setItem(
          "mentorconnect_token",
          data.session.access_token
        );
      }

      if (data.user) {
        localStorage.setItem(
          "mentorconnect_user",
          JSON.stringify(data.user)
        );
      }

      setMessage(data.message || "Success!");

      if (isLogin && data.session) {
        router.push("/");
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Something went wrong"
      );
    } finally {
      setLoading(false);
    }
  };

  // FORGOT PASSWORD
  const handleForgotPassword = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email,
        {
          redirectTo: `${window.location.origin}/reset-password`,
        }
      );

      if (error) throw error;

      setMessage(
        "Password recovery email sent! Please check your inbox."
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to send recovery email."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-5">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">

        <div className="mb-7 text-center">
          <h1 className="text-3xl font-bold text-indigo-600">
            MentorConnect
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Learn. Collaborate. Build your future.
          </p>
        </div>

        {/* FORGOT PASSWORD SCREEN */}
        {isForgotPassword ? (
          <>
            <h2 className="mb-2 text-xl font-bold text-slate-800">
              Forgot Password?
            </h2>

            <p className="mb-6 text-sm text-slate-500">
              Enter your registered email to receive a password
              recovery link.
            </p>

            <form
              onSubmit={handleForgotPassword}
              className="space-y-4"
            >
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email Address"
                className="w-full rounded-xl border p-3 outline-none focus:border-indigo-500"
              />

              <button
                disabled={loading}
                className="w-full rounded-xl bg-indigo-600 py-3 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {loading ? "Sending..." : "Send Recovery Link"}
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                setIsForgotPassword(false);
                setMessage("");
              }}
              className="mt-5 w-full text-sm font-semibold text-indigo-600"
            >
              Back to Login
            </button>
          </>
        ) : (
          <>
            {/* LOGIN / REGISTER TABS */}
            <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setIsLogin(true);
                  setMessage("");
                }}
                className={`rounded-lg py-3 text-sm font-semibold ${
                  isLogin
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600"
                }`}
              >
                Login
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsLogin(false);
                  setMessage("");
                }}
                className={`rounded-lg py-3 text-sm font-semibold ${
                  !isLogin
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600"
                }`}
              >
                Register
              </button>
            </div>

            {/* LOGIN / REGISTER FORM */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {!isLogin && (
                <>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full rounded-xl border p-3 outline-none focus:border-indigo-500"
                  />

                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full rounded-xl border p-3 outline-none"
                  >
                    <option value="student">Student</option>
                    <option value="mentor">Mentor</option>
                  </select>
                </>
              )}

              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email Address"
                className="w-full rounded-xl border p-3 outline-none focus:border-indigo-500"
              />

              <input
                required
                type="password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl border p-3 outline-none focus:border-indigo-500"
              />

              {isLogin && (
                <div className="text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setIsForgotPassword(true);
                      setMessage("");
                    }}
                    className="text-sm font-semibold text-indigo-600 hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>
              )}

              <button
                disabled={loading}
                className="w-full rounded-xl bg-indigo-600 py-3 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {loading
                  ? "Please wait..."
                  : isLogin
                    ? "Login"
                    : "Create Account"}
              </button>
            </form>
          </>
        )}

        {message && (
          <p className="mt-5 rounded-lg bg-slate-100 p-3 text-center text-sm text-slate-700">
            {message}
          </p>
        )}
      </div>
    </main>
  );
}
