"use client";

import { useMemo } from "react";
import QRCode from "qrcode";

/**
 * A QR code drawn as one SVG path from the library's module matrix (no HTML strings, no canvas), so it is sharp when
 * printed and works under the strict CSP. Error correction "M" survives a scuffed print. Doc: docs/modules/trust.md
 */
export function QrCode({ value, size = 128, className = "", label }: { value: string; size?: number; className?: string; label?: string }) {
  const { path, count } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    let d = "";
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        // BitMatrix.get(row, col): row = y, column = x (swapping them would draw a mirrored, unscannable code)
        if (qr.modules.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
      }
    }
    return { path: d, count: n };
  }, [value]);
  const quiet = 2; // white border the scanner needs
  const box = count + quiet * 2;

  return (
    <svg
      aria-label={label ?? `QR code for ${value}`}
      className={className}
      height={size}
      role="img"
      shapeRendering="crispEdges"
      viewBox={`${-quiet} ${-quiet} ${box} ${box}`}
      width={size}
    >
      <rect fill="#FFFFFF" height={box} width={box} x={-quiet} y={-quiet} />
      <path d={path} fill="#30343B" />
    </svg>
  );
}
