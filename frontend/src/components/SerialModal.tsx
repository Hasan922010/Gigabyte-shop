import React, { useState } from "react";
import { Modal } from "./ui/Modal";

interface SerialModalProps {
  productName: string;
  requiredCount: number;
  initialSerials?: string[];
  onConfirm: (serials: string[]) => void;
  onClose: () => void;
}

export const SerialModal: React.FC<SerialModalProps> = ({
  productName,
  requiredCount,
  initialSerials = [],
  onConfirm,
  onClose,
}) => {
  const [text, setText] = useState(initialSerials.join("\n"));
  const [error, setError] = useState("");

  const handleSave = () => {
    const parsed = text
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parsed.length !== requiredCount) {
      setError(`${requiredCount} ta seriya raqami kiritilishi shart (hozir: ${parsed.length}).`);
      return;
    }
    if (new Set(parsed).size !== parsed.length) {
      setError("Takroriy seriya raqamlari mavjud.");
      return;
    }
    onConfirm(parsed);
  };

  return (
    <Modal title={`S/N / IMEI kiritish — ${productName}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-xs text-slate-700">
          Har bir qatorga bitta seriya raqamini skanerlang yoki yozing (jami{" "}
          <span className="font-semibold">{requiredCount}</span> ta):
        </p>
        <textarea
          autoFocus
          rows={Math.max(4, Math.min(10, requiredCount + 1))}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
          placeholder={"SN-0001\nSN-0002"}
          className="w-full rounded border border-slate-300 p-2 font-mono text-xs"
        />
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded bg-[#F5C242] px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-amber-400"
          >
            Tasdiqlash
          </button>
        </div>
      </div>
    </Modal>
  );
};
