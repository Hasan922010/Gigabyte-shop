import axios from "axios";
import { useAppStore } from "../store/useAppStore";

export const api = axios.create({
  baseURL: "/api/v1",
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const token = useAppStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string> | null = null;

export function ensureAccessToken(): Promise<string> {
  const existing = useAppStore.getState().accessToken;
  if (existing) return Promise.resolve(existing);
  if (!refreshPromise) {
    refreshPromise = axios
      .post("/api/v1/auth/refresh/", {}, { withCredentials: true })
      .then((resp) => {
        const { access } = resp.data;
        const user = useAppStore.getState().user;
        if (user) {
          useAppStore.getState().setAuth(user, access, "");
        }
        return access as string;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const url = String(original?.url ?? "");
    const isAuthEndpoint =
      url.includes("/auth/login/") ||
      url.includes("/auth/refresh/") ||
      url.includes("/auth/logout/");

    if (error.response?.status === 401 && !original?._retry && !isAuthEndpoint) {
      original._retry = true;
      try {
        const access = await ensureAccessToken();
        original.headers.Authorization = `Bearer ${access}`;
        return api(original);
      } catch {
        useAppStore.getState().logout();
      }
    }
    return Promise.reject(error);
  }
);
