"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { BrowserMultiFormatReader, IScannerControls } from "@zxing/browser";
import { DecodeHintType, BarcodeFormat } from "@zxing/library";
import { Camera, ScanLine, RefreshCw, AlertCircle } from "lucide-react";

interface BarcodeScannerProps {
  /** Appelée à chaque scan réussi. Le scanner reste actif. */
  onDetected: (code: string) => void;
  /** Délai en ms après un scan avant de pouvoir en accepter un autre du même code (anti-rebond). */
  cooldownMs?: number;
  /** Démarrer automatiquement la caméra au montage. Default: true. */
  autoStart?: boolean;
}

const HINTS = new Map<DecodeHintType, unknown>([
  [
    DecodeHintType.POSSIBLE_FORMATS,
    [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.QR_CODE,
      BarcodeFormat.DATA_MATRIX,
    ],
  ],
  [DecodeHintType.TRY_HARDER, true],
]);

export function BarcodeScanner({ onDetected, cooldownMs = 1500, autoStart = true }: BarcodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastDetectedRef = useRef<{ code: string; ts: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setRunning(false);
  }, []);

  const start = useCallback(async () => {
    if (!videoRef.current || controlsRef.current) return;
    setError(null);

    try {
      const reader = new BrowserMultiFormatReader(HINTS);

      // Force la caméra arrière (environment) — pas de bascule possible.
      // On essaie d'abord avec exact, puis on retombe sur ideal si l'appareil
      // n'a pas de caméra arrière déclarée (ex: laptop).
      const constraintsExact: MediaStreamConstraints = {
        video: { facingMode: { exact: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      };
      const constraintsIdeal: MediaStreamConstraints = {
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      };

      const onResult = (result: { getText(): string } | undefined | null) => {
        if (!result) return;
        const code = result.getText();
        const now = Date.now();
        if (lastDetectedRef.current?.code === code && now - lastDetectedRef.current.ts < cooldownMs) return;
        lastDetectedRef.current = { code, ts: now };
        onDetected(code);
      };

      try {
        controlsRef.current = await reader.decodeFromConstraints(
          constraintsExact,
          videoRef.current,
          (result) => onResult(result)
        );
      } catch {
        controlsRef.current = await reader.decodeFromConstraints(
          constraintsIdeal,
          videoRef.current,
          (result) => onResult(result)
        );
      }
      setRunning(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erreur caméra inconnue";
      console.error("[scanner]", err);
      if (msg.toLowerCase().includes("permission") || msg.toLowerCase().includes("notallowed")) {
        setError("Autorise l'accès à la caméra dans les réglages du navigateur");
      } else if (msg.toLowerCase().includes("notfound")) {
        setError("Aucune caméra détectée sur cet appareil");
      } else {
        setError(msg);
      }
    }
  }, [onDetected, cooldownMs]);

  useEffect(() => {
    if (autoStart) start();
    return () => stop();
  }, [autoStart, start, stop]);

  return (
    <div className="relative rounded-3xl overflow-hidden" style={{ background: "#1C1612", aspectRatio: "1 / 1" }}>
      <video
        ref={videoRef}
        playsInline
        muted
        className="absolute inset-0 w-full h-full object-cover"
      />

      {/* Overlay viseur */}
      <div className="absolute inset-0 pointer-events-none">
        {/* Voile sombre autour de la zone de scan */}
        <div className="absolute inset-0" style={{
          background: "radial-gradient(circle at center, transparent 35%, rgba(28,22,18,0.55) 70%)"
        }} />

        {/* Crochets */}
        <div className="absolute inset-12">
          {[
            "top-0 left-0 border-t-2 border-l-2",
            "top-0 right-0 border-t-2 border-r-2",
            "bottom-0 left-0 border-b-2 border-l-2",
            "bottom-0 right-0 border-b-2 border-r-2",
          ].map((c, i) => (
            <div key={i} className={`absolute w-10 h-10 ${c} rounded`} style={{ borderColor: "#962B30" }} />
          ))}

          {running && (
            <div
              className="absolute left-0 right-0 h-0.5"
              style={{
                background: "linear-gradient(90deg, transparent, #962B30, transparent)",
                boxShadow: "0 0 12px #962B30",
                animation: "scan-line 2.4s ease-in-out infinite",
              }}
            />
          )}
        </div>
      </div>

      {/* États caméra */}
      {!running && !error && (
        <div className="absolute inset-0 flex items-center justify-center text-center">
          <button
            onClick={start}
            className="px-5 py-3 rounded-xl flex items-center gap-2"
            style={{ background: "#962B30", color: "#F5EFE3" }}
          >
            <Camera className="w-4 h-4" /> Activer la caméra
          </button>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex items-center justify-center text-center px-6">
          <div>
            <AlertCircle className="w-9 h-9 mx-auto mb-2" style={{ color: "#962B30" }} />
            <p className="text-sm mb-3" style={{ color: "#F5EFE3" }}>{error}</p>
            <button onClick={start} className="px-4 py-2 rounded-xl text-sm flex items-center gap-1.5 mx-auto" style={{ background: "#F5EFE3" }}>
              <RefreshCw className="w-3.5 h-3.5" /> Réessayer
            </button>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes scan-line {
          0%, 100% { transform: translateY(0); opacity: 0.8; }
          50% { transform: translateY(180px); opacity: 1; }
        }
      `}</style>
    </div>
  );
}
