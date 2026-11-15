import React, { useState } from "react";
import { authApi } from "../api/endpoints";
import { useAppStore } from "../store/useAppStore";

export const LoginScreen: React.FC = () => {
  const setAuth = useAppStore((s) => s.setAuth);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await authApi.login(username, password);
      setAuth(data.user, data.access, data.refresh);
    } catch {
      setError("Login yoki parol noto'g'ri");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-md border border-slate-300 bg-white p-6 shadow-md"
      >
        <div className="mb-5 flex items-center gap-2.5 border-b border-slate-200 pb-3.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#F5C242] font-bold text-slate-900 shadow-xs">
            G
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900">Gigabayte ERP &amp; POS</h1>
            <p className="text-xs text-slate-600">Tizimga kirish</p>
          </div>
        </div>

        <div className="space-y-3.5">
          <div>
            <label htmlFor="login-username" className="mb-1 block text-xs font-medium text-slate-700">
              Foydalanuvchi
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded border border-slate-300 px-3 py-2 text-sm transition-colors focus:border-[#1E40AF] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="mb-1 block text-xs font-medium text-slate-700">
              Parol
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded border border-slate-300 px-3 py-2 text-sm transition-colors focus:border-[#1E40AF] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            />
          </div>
          {error && (
            <p role="alert" className="rounded bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded bg-[#1E40AF] py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
          >
            {loading ? "Kirilmoqda..." : "Kirish"}
          </button>
        </div>
      </form>
    </div>
  );
};

