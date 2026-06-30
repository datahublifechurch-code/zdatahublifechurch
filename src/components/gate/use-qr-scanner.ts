"use client";

import * as React from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";

/**
 * ZXing-based continuous QR scanner. Lightweight wrapper that starts the
 * camera, decodes QRs, and reports each unique code via onDecode. Built as an
 * imperative hook so the Gate Keeper UI owns the display logic.
 */

export interface ScanResult {
  text: string;
  at: number;
}

export function useQrScanner(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  onDecode: (text: string) => void,
  enabled: boolean,
) {
  const readerRef = React.useRef<BrowserMultiFormatReader | null>(null);
  const controlsRef = React.useRef<{ stop: () => void } | null>(null);
  const lastCodeRef = React.useRef<{ text: string; at: number } | null>(null);
  const callbackRef = React.useRef(onDecode);
  callbackRef.current = onDecode;

  React.useEffect(() => {
    if (!enabled) {
      controlsRef.current?.stop();
      controlsRef.current = null;
      return;
    }
    let cancelled = false;
    const reader = new BrowserMultiFormatReader();
    readerRef.current = reader;

    BrowserMultiFormatReader.listVideoInputDevices()
      .then((devices) => {
        if (cancelled || !videoRef.current) return;
        // Prefer a back-facing camera if available.
        const back =
          devices.find((d) => /back|rear|environment/i.test(d.label)) ?? devices[devices.length - 1];
        const constraints = back
          ? { deviceId: back.deviceId }
          : { facingMode: "environment" };
        reader
          .decodeFromVideoDevice(constraints.deviceId ?? undefined, videoRef.current, (result) => {
            if (!result) return;
            const text = result.getText();
            const now = Date.now();
            // Debounce the same code for 4s so a held-up QR doesn't spam.
            const last = lastCodeRef.current;
            if (last && last.text === text && now - last.at < 4000) return;
            lastCodeRef.current = { text, at: now };
            callbackRef.current(text);
          })
          .then((controls) => {
            if (cancelled) controls.stop();
            else controlsRef.current = controls;
          })
          .catch((err) => console.warn("Scanner start failed:", err?.message ?? err));
      })
      .catch((err) => console.warn("No camera devices:", err?.message ?? err));

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [enabled, videoRef]);

  return {
    stop: () => controlsRef.current?.stop(),
  };
}
