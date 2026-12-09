'use client';

import { useEffect, useRef, useState } from 'react';
import { X, Camera, AlertCircle } from 'lucide-react';
import { useFocusTrap } from '@/app/hooks/useFocusTrap';

/**
 * Reads a QR code with the device camera (laptop webcam, tablet or phone).
 * Calls `onResult(text)` once with the first code it sees, then stops.
 * The browser asks for camera permission the first time; it only works on
 * https (or localhost).
 */
export default function QrCameraScanner({ onResult, onClose, title = 'Scan the QR code' }) {
  const modalRef = useFocusTrap(true, onClose);
  const videoRef = useRef(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stream = null;
    let frame = 0;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const stopStream = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('This browser cannot use the camera here. Open the dashboard over https, or type the member number instead.');
        return;
      }
      try {
        const { default: jsQR } = await import('jsqr');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        // Closed while the browser was still starting the camera: turn it off again
        if (stopped) { stopStream(); return; }
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        setReady(true);
        const tick = () => {
          if (stopped) return;
          if (video.readyState >= 2 && video.videoWidth) {
            // A smaller frame is enough for a phone screen held up to the camera, and faster
            const scale = Math.min(1, 640 / video.videoWidth);
            canvas.width = Math.round(video.videoWidth * scale);
            canvas.height = Math.round(video.videoHeight * scale);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
            if (code?.data) {
              stopped = true;
              stopStream();
              onResult(code.data.trim());
              return;
            }
          }
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      } catch (err) {
        stopStream();
        if (stopped) return;
        setError(err?.name === 'NotAllowedError'
          ? 'Camera permission was refused. Allow the camera for this site in the browser settings and try again.'
          : err?.name === 'NotFoundError'
            ? 'No camera found on this device.'
            : 'Could not start the camera.');
      }
    };
    start();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stopStream();
    };
  }, [onResult]);

  return (
    <div className="fixed inset-0 bg-black/60 modal-backdrop z-[60] flex items-center justify-center p-4">
      <div ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="qr-cam-title" className="bg-white shadow-xl w-full max-w-md animate-fade-in-scale">
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
          <h2 id="qr-cam-title" className="flex items-center gap-2 text-base font-semibold text-gray-900">
            <Camera className="w-5 h-5 text-[var(--primary)]" aria-hidden="true" /> {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon p-1.5 hover:bg-gray-100 text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          {error ? (
            <div className="flex items-start gap-2 px-3 py-2 text-sm bg-red-50 border border-red-200 text-red-700" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /><span>{error}</span>
            </div>
          ) : (
            <>
              <div className="relative bg-black aspect-square overflow-hidden">
                <video ref={videoRef} muted playsInline className="w-full h-full object-cover" />
                <div className="pointer-events-none absolute inset-[18%] border-4 border-white/80 rounded-xl" aria-hidden="true" />
                {!ready && <p className="absolute inset-0 flex items-center justify-center text-sm text-white/80">Starting the camera…</p>}
              </div>
              <p className="text-xs text-gray-500 text-center">Ask the customer to open their card in the app and hold the QR code inside the square.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
