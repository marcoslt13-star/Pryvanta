'use client';

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { aiApi } from '@/lib/ai';
import { receiptsApi, type ReceiptReading } from '@/lib/receipts';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { isTouchDevice } from '@/lib/touch-device';
import { portraitCrop } from './portrait-crop';

const logger = createLogger('ReadReceipt');

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;

interface ReadReceiptButtonProps {
  onRead: (reading: ReceiptReading, file: File) => void;
  /** The photo could not be read: an empty form with the photo attached. */
  onManual: (file: File) => void;
}

type State =
  | { step: 'closed' }
  | { step: 'choose'; provider: string | null; configured: boolean; noCamera?: boolean }
  | { step: 'camera'; provider: string | null; stream: MediaStream }
  | { step: 'preview'; provider: string | null; file: File; url: string }
  | { step: 'reading' }
  | { step: 'failed'; message: string; file: File | null };

const stopCamera = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

/** The webcam, or null when there is none or the person refused it. */
async function openWebcam(): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: 'environment' },
    });
  } catch (error) {
    logger.warn('Camera unavailable', error);
    return null;
  }
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function ReadReceiptButton({ onRead, onManual }: ReadReceiptButtonProps) {
  const t = useTranslations('transactions.receipt');
  const [state, setState] = useState<State>({ step: 'closed' });
  const input = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  // A reading that answers after the dialog was closed is dropped.
  const attempt = useRef(0);

  // The webcam and the captured picture live only as long as their step.
  const stream = state.step === 'camera' ? state.stream : null;
  useEffect(() => (stream ? () => stopCamera(stream) : undefined), [stream]);
  const previewUrl = state.step === 'preview' ? state.url : null;
  useEffect(() => (previewUrl ? () => URL.revokeObjectURL(previewUrl) : undefined), [previewUrl]);

  const attachStream = useCallback(
    (node: HTMLVideoElement | null) => {
      video.current = node;
      if (node && stream) node.srcObject = stream;
    },
    [stream],
  );

  /** A phone takes the picture with its own camera; a computer shows its webcam here. */
  const startCamera = async (provider: string | null) => {
    if (isTouchDevice()) {
      cameraInput.current?.click();
      return;
    }
    const current = ++attempt.current;
    const webcam = await openWebcam();
    if (current !== attempt.current) {
      if (webcam) stopCamera(webcam);
      return;
    }
    setState(
      webcam
        ? { step: 'camera', provider, stream: webcam }
        : { step: 'choose', provider, configured: true, noCamera: true },
    );
  };

  const open = async () => {
    // Inside the tap: a phone opens its camera only from a user gesture.
    const phone = isTouchDevice();
    if (phone) cameraInput.current?.click();
    const current = ++attempt.current;
    try {
      const [status, configs] = await Promise.all([aiApi.getStatus(), aiApi.getConfigs()]);
      if (current !== attempt.current) return;
      const active = configs
        .filter((c) => c.isActive)
        .sort((a, b) => a.priority - b.priority)[0];
      const provider = active?.displayName || active?.provider || status.systemDefaultProvider;
      setState({ step: 'choose', configured: status.configured, provider });
      if (status.configured && !phone) await startCamera(provider);
    } catch (error) {
      logger.error(error);
      setState({ step: 'failed', message: getErrorMessage(error, t('failed')), file: null });
    }
  };

  const takePhoto = (provider: string | null) => {
    const node = video.current;
    if (!node || !node.videoWidth) return;
    const canvas = document.createElement('canvas');
    const { x, y, width, height } = portraitCrop(node.videoWidth, node.videoHeight);
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(node, x, y, width, height, 0, 0, width, height);
    const current = attempt.current;
    canvas.toBlob(
      (blob) => {
        if (!blob || current !== attempt.current) return;
        const file = new File([blob], 'receipt.jpg', { type: 'image/jpeg' });
        setState({ step: 'preview', provider, file, url: URL.createObjectURL(file) });
      },
      'image/jpeg',
      0.92,
    );
  };

  const close = () => {
    attempt.current += 1;
    setState({ step: 'closed' });
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void send(file);
  };

  const send = async (file: File) => {
    if (!ACCEPTED.includes(file.type) || file.size > MAX_BYTES) {
      setState({ step: 'failed', message: t('badFile'), file: null });
      return;
    }
    const current = ++attempt.current;
    setState({ step: 'reading' });
    try {
      const response = await receiptsApi.read({
        kind: 'image',
        mediaType: file.type,
        filename: file.name,
        data: await toBase64(file),
      });
      if (current !== attempt.current) return;
      if (response.ok) {
        setState({ step: 'closed' });
        onRead(response.receipt, file);
      } else {
        setState({ step: 'failed', message: t('unreadable'), file });
      }
    } catch (error) {
      logger.error(error);
      if (current !== attempt.current) return;
      setState({ step: 'failed', message: getErrorMessage(error, t('failed')), file });
    }
  };

  const chooseFile = () => input.current?.click();

  return (
    <>
      <Button variant="outline" onClick={() => void open()}>
        {t('button')}
      </Button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED.join(',')}
        className="hidden"
        aria-label={t('choose')}
        onChange={handleFile}
      />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label={t('takePhoto')}
        onChange={handleFile}
      />
      <Modal isOpen={state.step !== 'closed'} onClose={close} maxWidth="md" title={t('title')} className="p-6">
        {state.step === 'choose' && (
          <div className="space-y-4 text-sm text-gray-700 dark:text-gray-300">
            {state.configured ? (
              <>
                {state.noCamera && <p role="alert">{t('noCamera')}</p>}
                <p>{state.provider ? t('sentTo', { provider: state.provider }) : t('sent')}</p>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" onClick={close}>{t('cancel')}</Button>
                  <Button variant="outline" onClick={chooseFile}>{t('choose')}</Button>
                  <Button onClick={() => void startCamera(state.provider)}>{t('takePhoto')}</Button>
                </div>
              </>
            ) : (
              <p>
                {t('notConfigured')}{' '}
                <Link href="/settings/ai" className="underline">{t('settingsLink')}</Link>
              </p>
            )}
          </div>
        )}
        {state.step === 'camera' && (
          <div className="space-y-4 text-sm text-gray-700 dark:text-gray-300">
            <video ref={attachStream} autoPlay muted playsInline className="mx-auto aspect-[3/4] max-h-[60vh] max-w-full rounded-md bg-black object-cover" />
            <p>{state.provider ? t('sentTo', { provider: state.provider }) : t('sent')}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={chooseFile}>{t('choose')}</Button>
              <Button onClick={() => takePhoto(state.provider)}>{t('takePhoto')}</Button>
            </div>
          </div>
        )}
        {state.step === 'preview' && (
          <div className="space-y-4">
            {/* A local object URL: next/image has nothing to optimise. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={state.url} alt={t('title')} className="mx-auto max-h-[60vh] max-w-full rounded-md" />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => void startCamera(state.provider)}>{t('again')}</Button>
              <Button onClick={() => void send(state.file)}>{t('usePhoto')}</Button>
            </div>
          </div>
        )}
        {state.step === 'reading' && (
          <p role="status" className="text-sm text-gray-700 dark:text-gray-300">{t('reading')}</p>
        )}
        {state.step === 'failed' && (
          <div className="space-y-4 text-sm text-gray-700 dark:text-gray-300">
            <p role="alert">{state.message}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={chooseFile}>{t('retry')}</Button>
              {state.file && (
                <Button
                  onClick={() => {
                    const file = state.file as File;
                    close();
                    onManual(file);
                  }}
                >
                  {t('manual')}
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
