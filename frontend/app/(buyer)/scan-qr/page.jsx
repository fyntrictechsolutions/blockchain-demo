"use client";

import { BrowserQRCodeReader } from "@zxing/browser";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, CameraOff, QrCode, Search } from "lucide-react";

const UNSUPPORTED_CODE_MESSAGE =
  "This QR code is not a supported ProofMesh passport code. Scan a registered steel batch QR or enter its Batch ID manually.";

function getPassportPath(qrText) {
  const content = String(qrText || "").trim();
  if (!content) throw new Error(UNSUPPORTED_CODE_MESSAGE);

  if (/^(https?:\/\/|\/)/i.test(content)) {
    let url;
    try {
      url = new URL(content, window.location.origin);
    } catch {
      throw new Error(UNSUPPORTED_CODE_MESSAGE);
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error(UNSUPPORTED_CODE_MESSAGE);
    }

    const match = url.pathname.match(/^\/passport\/([^/]+)\/?$/);
    if (!match) throw new Error(UNSUPPORTED_CODE_MESSAGE);

    let batchId;
    try {
      batchId = decodeURIComponent(match[1]);
    } catch {
      throw new Error(UNSUPPORTED_CODE_MESSAGE);
    }

    if (!batchId.trim() || /[\/\\]/.test(batchId)) {
      throw new Error(UNSUPPORTED_CODE_MESSAGE);
    }

    return `/passport/${encodeURIComponent(batchId)}`;
  }

  const unsupportedFormat =
    /^(wifi|mecard|mailto|tel|matmsg|smsto|begin):/i.test(content) ||
    /[\/\\?#\u0000-\u001f\u007f]/.test(content) ||
    !/^[A-Za-z0-9][A-Za-z0-9 ._:-]*$/.test(content);
  if (unsupportedFormat) throw new Error(UNSUPPORTED_CODE_MESSAGE);

  return `/passport/${encodeURIComponent(content)}`;
}

function stopVideoTracks(video) {
  const stream = video?.srcObject;
  if (stream?.getTracks) {
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  }
}

function getCameraErrorMessage(error) {
  switch (error?.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Camera permission was denied. Allow camera access in your browser settings, or enter the Batch ID manually.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No camera was found. Connect a camera or enter the Batch ID manually.";
    case "NotReadableError":
    case "TrackStartError":
      return "The camera could not be started. It may be in use by another application.";
    case "SecurityError":
      return "Camera access requires a secure connection (HTTPS or localhost).";
    default:
      return `Unable to start the camera${error?.message ? `: ${error.message}` : "."}`;
  }
}

export default function ScanQrPage() {
  const router = useRouter();
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const activeRef = useRef(false);
  const stopWhenReadyRef = useRef(false);
  const mountedRef = useRef(false);
  const [batchId, setBatchId] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const video = videoRef.current;
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeRef.current = false;
      stopWhenReadyRef.current = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
      stopVideoTracks(video);
    };
  }, []);

  function stopScanner() {
    activeRef.current = false;
    stopWhenReadyRef.current = true;
    controlsRef.current?.stop();
    controlsRef.current = null;
    stopVideoTracks(videoRef.current);
    setIsScanning(false);
    setIsStarting(false);
  }

  async function startScanner() {
    if (isStarting || isScanning) return;
    setError("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera access is unavailable in this browser. Use HTTPS or localhost, or enter the Batch ID manually.",
      );
      return;
    }
    if (!videoRef.current) {
      setError("The camera preview is unavailable. Please try again.");
      return;
    }

    activeRef.current = true;
    stopWhenReadyRef.current = false;
    setIsStarting(true);

    try {
      const reader = new BrowserQRCodeReader();
      const controls = await reader.decodeFromVideoDevice(
        undefined,
        videoRef.current,
        (result) => {
          if (!result || !activeRef.current) return;

          let passportPath;
          try {
            passportPath = getPassportPath(result.getText());
          } catch (scanError) {
            setError(scanError.message);
            return;
          }

          activeRef.current = false;
          stopWhenReadyRef.current = true;
          controlsRef.current?.stop();
          controlsRef.current = null;
          stopVideoTracks(videoRef.current);
          setIsScanning(false);
          router.push(passportPath);
        },
      );

      if (!activeRef.current || stopWhenReadyRef.current) {
        controls.stop();
        return;
      }

      controlsRef.current = controls;
      setIsScanning(true);
    } catch (cameraError) {
      activeRef.current = false;
      stopWhenReadyRef.current = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
      stopVideoTracks(videoRef.current);
      if (mountedRef.current) {
        setError(getCameraErrorMessage(cameraError));
        setIsScanning(false);
      }
    } finally {
      if (mountedRef.current) setIsStarting(false);
    }
  }

  function openManualPassport(event) {
    event.preventDefault();
    const code = batchId.trim();
    if (code) router.push(`/passport/${encodeURIComponent(code)}`);
  }

  return (
    <section className="container-page py-12">
      <p className="font-bold uppercase tracking-widest text-blue-700">
        Batch passport scanner
      </p>
      <h1 className="section-title mt-2">Scan a steel batch QR code</h1>
      <p className="muted mt-2">
        Scan a registered batch QR code to open its existing material passport.
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,380px)]">
        <div className="card p-5 sm:p-6">
          <div className="relative overflow-hidden rounded-xl bg-slate-950">
            <video
              ref={videoRef}
              muted
              playsInline
              className="aspect-video w-full object-cover"
              aria-label="Camera QR scanner preview"
            />
            {!isScanning && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center text-white">
                <div>
                  {isStarting ? (
                    <Camera size={36} className="mx-auto mb-3 animate-pulse" />
                  ) : (
                    <CameraOff size={36} className="mx-auto mb-3" />
                  )}
                  <p className="text-sm font-semibold">
                    {isStarting
                      ? "Requesting camera access..."
                      : "Camera scanner is stopped"}
                  </p>
                </div>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">
              {error}
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={startScanner}
              disabled={isStarting || isScanning}
              className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Camera size={18} />
              {isStarting ? "Starting..." : "Start Scanner"}
            </button>
            <button
              type="button"
              onClick={stopScanner}
              disabled={!isStarting && !isScanning}
              className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CameraOff size={18} />
              Stop Scanner
            </button>
          </div>
          <p className="muted mt-3 text-xs">
            Camera access is requested only after you start the scanner. This
            page does not upload camera video.
          </p>
        </div>

        <form onSubmit={openManualPassport} className="card h-fit p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Search size={19} className="text-blue-700" />
            <h2 className="font-bold">Enter Batch ID manually</h2>
          </div>
          <p className="muted mt-2 text-sm">
            If camera access is unavailable, enter the Batch ID printed on the
            batch or its certificate.
          </p>
          <label
            htmlFor="manual-batch-id"
            className="mt-5 block text-sm font-bold"
          >
            Batch ID<span className="required-indicator" aria-hidden="true">*</span>
          </label>
          <input
            id="manual-batch-id"
            required
            value={batchId}
            onChange={(event) => setBatchId(event.target.value)}
            placeholder="e.g. PM-2026-004"
            className="field mt-2"
          />
          <button type="submit" className="btn-primary mt-4 w-full">
            <QrCode size={18} />
            Open Passport
          </button>
        </form>
      </div>
    </section>
  );
}
