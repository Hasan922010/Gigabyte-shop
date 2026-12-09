import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { usersApi } from "../../api/endpoints";
import { DataGrid } from "../../components/DataGrid";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { Modal } from "../../components/ui/Modal";
import { QueryErrorBanner } from "../../components/ui/primitives";
import { toast } from "../../store/useToastStore";
import type { TabKey, User, UserRole } from "../../types";
import { ALL_TAB_OPTIONS, DEFAULT_ROLE_TABS, getAllowedTabs } from "../../utils/permissions";

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Administrator",
  WAREHOUSE: "Omborchi",
  CASHIER: "Kassir / Sotuvchi",
};

export const UsersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<UserRole>("CASHIER");
  const [allowedTabs, setAllowedTabs] = useState<TabKey[]>(DEFAULT_ROLE_TABS.CASHIER);
  const [isActive, setIsActive] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [deleteUser, setDeleteUser] = useState<User | null>(null);

  const {
    data: users = [],
    isLoading: usersLoading,
    isError: usersError,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ["users"],
    queryFn: usersApi.list,
  });

  const openCreate = () => {
    setEditing(null);
    setUsername("");
    setPassword("");
    setFirstName("");
    setLastName("");
    setPhone("");
    setRole("CASHIER");
    setAllowedTabs(DEFAULT_ROLE_TABS.CASHIER);
    setIsActive(true);
    setErrorMsg("");
    setModalOpen(true);
  };

  const openEdit = (u: User) => {
    setEditing(u);
    setUsername(u.username);
    setPassword("");
    setFirstName(u.first_name);
    setLastName(u.last_name);
    setPhone(u.phone);
    setRole(u.role);
    setAllowedTabs(getAllowedTabs(u));
    setIsActive(u.is_active);
    setErrorMsg("");
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const tabsPayload = role === "ADMIN" ? [] : allowedTabs;
      if (editing) {
        return usersApi.update(editing.id, {
          username,
          first_name: firstName,
          last_name: lastName,
          phone,
          role,
          allowed_tabs: tabsPayload,
          is_active: isActive,
        });
      }
      return usersApi.create({
        username,
        password,
        first_name: firstName,
        last_name: lastName,
        phone,
        role,
        allowed_tabs: tabsPayload,
        is_active: isActive,
      });
    },
    onSuccess: () => {
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: () => setErrorMsg("Saqlashda xatolik yuz berdi (login band yoki parol 8 belgidan kam)."),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => usersApi.remove(id),
    onSuccess: () => {
      toast.success("Xodim o'chirildi");
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: () => toast.error("Xodimni o'chirishda xatolik"),
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <h2 className="hidden text-base font-bold text-slate-900 md:block">Xodimlar boshqaruvi (Admin)</h2>
        <button
          type="button"
          onClick={openCreate}
          className="flex w-full items-center justify-center gap-1 rounded-xl bg-[#1E40AF] px-3 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 sm:w-auto md:rounded md:py-1.5"
        >
          <Plus className="h-3.5 w-3.5" /> Yangi xodim
        </button>
      </div>

      {usersError && <QueryErrorBanner onRetry={() => refetchUsers()} />}
      <DataGrid<User>
        rows={users}
        getRowKey={(u) => u.id}
        isLoading={usersLoading}
        columns={[
          { key: "username", header: "Login", render: (u) => u.username },
          {
            key: "name",
            header: "Ism-familiya",
            render: (u) => `${u.first_name} ${u.last_name}`.trim() || "—",
          },
          { key: "phone", header: "Telefon", render: (u) => u.phone || "—" },
          {
            key: "role",
            header: "Rol",
            render: (u) => (u.is_superuser ? "Superuser / Admin" : ROLE_LABELS[u.role]),
          },
          {
            key: "active",
            header: "Holat",
            align: "center",
            render: (u) => (u.is_active ? "Faol" : "Nofaol"),
          },
          {
            key: "actions",
            header: "Amallar",
            align: "center",
            render: (u) => (
              <div className="flex items-center justify-center gap-1.5">
                <button
                  onClick={() => openEdit(u)}
                  className="rounded p-1 text-slate-600 hover:bg-slate-200 hover:text-[#1E40AF]"
                  title="Tahrirlash"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                {!u.is_superuser && (
                  <button
                    onClick={() => setDeleteUser(u)}
                    className="rounded p-1 text-slate-600 hover:bg-red-100 hover:text-red-600"
                    title="O'chirish"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />

      {modalOpen && (
        <Modal
          onClose={() => setModalOpen(false)}
          title={editing ? `Tahrirlash: ${editing.username}` : "Yangi xodim qo'shish"}
          maxWidthClass="max-w-md"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2 sm:gap-2">
              <div>
                <label htmlFor="user-username" className="mb-1 block font-medium">Login *</label>
                <input
                  id="user-username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              {!editing && (
                <div>
                  <label htmlFor="user-password" className="mb-1 block font-medium">Parol (min 8) *</label>
                  <input
                    id="user-password"
                    required
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
              )}
              <div>
                <label htmlFor="user-first-name" className="mb-1 block font-medium">Ism</label>
                <input
                  id="user-first-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="user-last-name" className="mb-1 block font-medium">Familiya</label>
                <input
                  id="user-last-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="user-phone" className="mb-1 block font-medium">Telefon</label>
                <input
                  id="user-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="user-role" className="mb-1 block font-medium">Rol</label>
                <select
                  id="user-role"
                  value={role}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRole;
                    setRole(nextRole);
                    setAllowedTabs(DEFAULT_ROLE_TABS[nextRole]);
                  }}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                >
                  <option value="ADMIN">Administrator</option>
                  <option value="WAREHOUSE">Omborchi</option>
                  <option value="CASHIER">Kassir / Sotuvchi</option>
                </select>
              </div>
            </div>
            {role !== "ADMIN" && (
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                <p className="mb-1.5 text-[11px] font-semibold text-slate-700">
                  Ruxsat etilgan bo&apos;limlar:
                </p>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  {ALL_TAB_OPTIONS.map((opt) => {
                    const checked = allowedTabs.includes(opt.key);
                    return (
                      <label key={opt.key} className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setAllowedTabs((prev) =>
                                prev.includes(opt.key) ? prev : [...prev, opt.key]
                              );
                            } else {
                              setAllowedTabs((prev) => prev.filter((k) => k !== opt.key));
                            }
                          }}
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              Faol foydalanuvchi
            </label>
            {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs"
              >
                Bekor
              </button>
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="rounded bg-[#1E40AF] px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Saqlash
              </button>
            </div>
          </form>
        </Modal>
      )}
      {deleteUser && (
        <ConfirmModal
          open
          message={`${deleteUser.username} o'chirilsinmi?`}
          onCancel={() => setDeleteUser(null)}
          onConfirm={() => {
            deleteMutation.mutate(deleteUser.id);
            setDeleteUser(null);
          }}
        />
      )}
    </div>
  );
};

export default UsersPage;

