import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { usersApi } from "../../api/endpoints";
import { DataGrid } from "../../components/DataGrid";
import type { User, UserRole } from "../../types";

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
  const [isActive, setIsActive] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const { data: users = [] } = useQuery({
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
    setIsActive(u.is_active);
    setErrorMsg("");
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editing) {
        return usersApi.update(editing.id, {
          username,
          first_name: firstName,
          last_name: lastName,
          phone,
          role,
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-slate-900">Xodimlar boshqaruvi (Admin)</h2>
        <button
          onClick={openCreate}
          className="flex items-center gap-1 rounded bg-[#F5C242] px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-amber-400"
        >
          <Plus className="h-3.5 w-3.5" /> Yangi xodim
        </button>
      </div>

      <DataGrid<User>
        rows={users}
        getRowKey={(u) => u.id}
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
                    onClick={() => {
                      if (window.confirm(`${u.username} o'chirilsinmi?`)) {
                        deleteMutation.mutate(u.id);
                      }
                    }}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="w-full max-w-md space-y-3 rounded border border-slate-300 bg-white p-4 shadow-xl"
          >
            <h3 className="border-b border-slate-200 pb-2 text-sm font-bold">
              {editing ? `Tahrirlash: ${editing.username}` : "Yangi xodim qo'shish"}
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="mb-1 block font-medium">Login *</label>
                <input
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              {!editing && (
                <div>
                  <label className="mb-1 block font-medium">Parol (min 8) *</label>
                  <input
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
                <label className="mb-1 block font-medium">Ism</label>
                <input
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Familiya</label>
                <input
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Telefon</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Rol</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                >
                  <option value="ADMIN">Administrator</option>
                  <option value="WAREHOUSE">Omborchi</option>
                  <option value="CASHIER">Kassir / Sotuvchi</option>
                </select>
              </div>
            </div>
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
                className="rounded bg-[#F5C242] px-4 py-1.5 text-xs font-semibold text-slate-900"
              >
                Saqlash
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default UsersPage;

