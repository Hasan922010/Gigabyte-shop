import React from "react";
import { Modal } from "./Modal";
import { Button } from "./primitives";

interface ConfirmModalProps {
  open: boolean;
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  isPending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title = "Tasdiqlash",
  message,
  confirmText = "Tasdiqlash",
  cancelText = "Bekor",
  isPending = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;
  return (
    <Modal title={title} onClose={onCancel} maxWidthClass="max-w-sm">
      <div className="space-y-4 text-xs">
        <p className="text-slate-700">{message}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={isPending}>
            {cancelText}
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={isPending}>
            {isPending ? "Bajarilmoqda..." : confirmText}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
