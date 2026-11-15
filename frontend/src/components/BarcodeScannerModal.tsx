import React, { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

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
              onDetected(results[0].rawValue);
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
  }, [onDetected]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-sm rounded border border-slate-300 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Camera className="h-4 w-4" /> Shtrix-kod skaneri
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3 p-4">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-48 w-full rounded bg-slate-900 object-cover"
          />
          <p className="text-xs text-slate-600">{statusMsg}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) onDetected(manualCode.trim());
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Yoki shtrix-kodni kiriting..."
              className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="rounded bg-[#F5C242] px-3 py-1.5 text-xs font-semibold text-slate-900"
            >
              Qo&apos;shish
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

