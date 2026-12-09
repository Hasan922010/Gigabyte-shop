import React, { useEffect, useRef, useState } from "react";
import { Modal } from "./ui/Modal";

interface BarcodeScannerModalProps {
  onDetected: (code: string) => void;
  onClose: () => void;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  onDetected,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const [manualCode, setManualCode] = useState("");
  const [statusMsg, setStatusMsg] = useState("Kamera ishga tushirilmoqda...");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let rafId = 0;
    let active = true;

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (!active || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const DetectorCtor = (
          window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike }
        ).BarcodeDetector;

        if (!DetectorCtor) {
          setStatusMsg("Brauzer avtomatik skanerni qo'llamaydi — kodni qo'lda kiriting.");
          return;
        }

        const detector = new DetectorCtor({
          formats: ["ean_13", "ean_8", "code_128", "code_39", "qr_code"],
        });
        setStatusMsg("Shtrix-kodni kameraga qarating...");

        const scanFrame = async () => {
          if (!active || !videoRef.current) return;
          try {
            const results = await detector.detect(videoRef.current);
            if (results.length > 0 && results[0].rawValue) {
              onDetectedRef.current(results[0].rawValue);
              return;
            }
          } catch {
            // ignore transient frame errors
          }
          rafId = requestAnimationFrame(scanFrame);
        };
        rafId = requestAnimationFrame(scanFrame);
      } catch {
        setStatusMsg("Kameraga ruxsat berilmadi yoki kamera topilmadi.");
      }
    };

    start();
    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <Modal title="Shtrix-kod skaneri" onClose={onClose} maxWidthClass="max-w-sm">
      <div className="space-y-3">
        <video
          ref={videoRef}
          playsInline
          muted
          className="h-48 w-full rounded-xl bg-slate-900 object-cover md:rounded"
        />
        <p className="text-xs text-slate-600">{statusMsg}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualCode.trim()) onDetectedRef.current(manualCode.trim());
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Yoki shtrix-kodni kiriting..."
            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs md:rounded md:px-2.5 md:py-1.5"
          />
          <button
            type="submit"
            className="shrink-0 rounded-xl bg-[#1E40AF] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 md:rounded md:px-3 md:py-1.5"
          >
            Qo&apos;shish
          </button>
        </form>
      </div>
    </Modal>
  );
};
