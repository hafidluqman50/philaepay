'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { addressHref, payeeHref, toPayeeTarget } from '@/components/pay/payees';
import { Screen } from '@/components/Screen';
import { ErrorState } from '@/components/state/ErrorState';
import { PageSkeleton, SkeletonBlock } from '@/components/state/PageSkeleton';
import { useAuthGuard } from '@/hooks/useAuth';
import { usePayees } from '@/hooks/queries';
import { usePageState } from '@/hooks/usePageState';
import { parsePaymentQr } from '@/lib/qr';

const corner = 'absolute h-[22px] w-[22px] border-red';

type ScanState = 'starting' | 'scanning' | 'error' | 'result';

export default function Scan() {
    const ready = useAuthGuard();
    const router = useRouter();
    const payees = usePayees();
    // The shop list decides which name a scanned QR resolves to, so it gets the
    // same four states as any other page; the camera is the page's own state.
    const payeesState = usePageState(payees);
    const targets = useMemo(() => (payeesState.kind === 'ready' ? payeesState.data : []).map(toPayeeTarget), [payeesState]);
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const handled = useRef(false);
    const resolveRef = useRef<(value: string) => void>(() => {});
    const [status, setStatus] = useState<ScanState>('starting');
    const [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0);

    resolveRef.current = (value: string) => {
        const parsed = parsePaymentQr(value);
        if (!parsed) {
            setError('That QR is not a PhilaePay or EIP-681 payment code.');
            setStatus('scanning');
            return;
        }
        const merchant = targets.find(
            (target) => target.kind === 'merchant'
                && (target.merchantId === parsed.merchantId || target.to.toLowerCase() === parsed.address.toLowerCase()),
        );
        const href = merchant ? payeeHref(merchant) : addressHref(parsed.address);
        const next = parsed.amount ? `${href}&amount=${encodeURIComponent(parsed.amount)}` : href;
        handled.current = true;
        setError('');
        setStatus('result');
        router.push(next);
    };

    useEffect(() => {
        let active = true;
        let frame = 0;
        let lastScan = 0;
        let stream: MediaStream | null = null;

        const start = async () => {
            try {
                if (!navigator.mediaDevices?.getUserMedia) {
                    throw new Error('This browser does not support camera scanning. Upload a QR image instead.');
                }
                if (!window.isSecureContext) {
                    throw new Error('Camera needs localhost or HTTPS. Upload a QR image instead.');
                }
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: { facingMode: { ideal: 'environment' } },
                });
                if (!active) {
                    stream.getTracks().forEach((track) => track.stop());
                    return;
                }
                const video = videoRef.current;
                if (!video) {
                    throw new Error('Camera preview is not available.');
                }
                video.srcObject = stream;
                await video.play();
                handled.current = false;
                setStatus('scanning');
                const canvas = canvasRef.current;
                const context = canvas?.getContext('2d', { willReadFrequently: true });
                if (!canvas || !context) {
                    throw new Error('Could not prepare the camera scanner.');
                }
                const tick = (timestamp: number) => {
                    if (!active || handled.current) {
                        return;
                    }
                    if (timestamp - lastScan < 180) {
                        frame = window.requestAnimationFrame(tick);
                        return;
                    }
                    lastScan = timestamp;
                    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
                        const width = Math.min(video.videoWidth, 640);
                        const height = Math.round((video.videoHeight * width) / video.videoWidth);
                        canvas.width = width;
                        canvas.height = height;
                        context.drawImage(video, 0, 0, width, height);
                        const image = context.getImageData(0, 0, width, height);
                        const result = jsQR(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' });
                        if (result?.data) {
                            resolveRef.current(result.data);
                            return;
                        }
                    }
                    frame = window.requestAnimationFrame(tick);
                };
                frame = window.requestAnimationFrame(tick);
            } catch (reason) {
                if (!active) {
                    return;
                }
                setError(reason instanceof Error ? reason.message : 'Camera could not start.');
                setStatus('error');
            }
        };

        start();

        return () => {
            active = false;
            window.cancelAnimationFrame(frame);
            stream?.getTracks().forEach((track) => track.stop());
            if (videoRef.current) {
                videoRef.current.srcObject = null;
            }
        };
    }, [attempt]);

    const upload = async (file: File) => {
        setError('');
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.src = url;
        try {
            await image.decode();
            const canvas = canvasRef.current;
            const context = canvas?.getContext('2d', { willReadFrequently: true });
            if (!canvas || !context) {
                throw new Error('Could not read that image.');
            }
            const width = Math.min(image.naturalWidth, 900);
            const height = Math.round((image.naturalHeight * width) / image.naturalWidth);
            canvas.width = width;
            canvas.height = height;
            context.drawImage(image, 0, 0, width, height);
            const data = context.getImageData(0, 0, width, height);
            const result = jsQR(data.data, data.width, data.height, { inversionAttempts: 'attemptBoth' });
            if (!result?.data) {
                setError('No QR code found in that image.');
                return;
            }
            resolveRef.current(result.data);
        } catch {
            setError('Could not read that image.');
        } finally {
            URL.revokeObjectURL(url);
            if (inputRef.current) {
                inputRef.current.value = '';
            }
        }
    };

    const retry = () => {
        setError('');
        setStatus('starting');
        setAttempt((value) => value + 1);
    };

    if (!ready) {
        return <PageSkeleton variant="scan" />;
    }

    return (
        <Screen nav={false}>
            <div className="flex h-full flex-col bg-black">
                <div className="row px-22 pt-24 pb-12">
                    <Link className="b bg" href="/app/pay" style={{ minHeight: 36, padding: '0 12px' }}>← Back</Link>
                    <span className="ey">Scan to pay</span>
                </div>

                <div className="relative mx-22 mt-4 h-[360px] overflow-hidden rounded-card bg-[#0d0d0d]">
                    {status === 'starting' ? (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-12">
                            <SkeletonBlock h={22} w={148} tone="sheet" />
                            <SkeletonBlock h={14} w={196} tone="sheet" />
                        </div>
                    ) : null}
                    <video
                        ref={videoRef}
                        autoPlay
                        className="h-full w-full object-cover"
                        muted
                        playsInline
                    />
                    {status === 'error' ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/80">
                            <ErrorState compact message={error} onRetry={retry} />
                        </div>
                    ) : null}
                    {status === 'result' ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/70 px-24 text-center text-[14px] leading-[1.45] text-soft">
                            QR found. Opening payment…
                        </div>
                    ) : null}
                    {status === 'scanning' ? (
                        <>
                            <div className={`${corner} left-[14%] top-[10%] border-l-[3px] border-t-[3px]`} />
                            <div className={`${corner} right-[14%] top-[10%] border-r-[3px] border-t-[3px]`} />
                            <div className={`${corner} bottom-[10%] left-[14%] border-b-[3px] border-l-[3px]`} />
                            <div className={`${corner} bottom-[10%] right-[14%] border-b-[3px] border-r-[3px]`} />
                            <div className="scanl top-[48%]" />
                        </>
                    ) : null}
                    <canvas ref={canvasRef} className="hidden" />
                </div>

                <div className="flex flex-1 flex-col gap-12 px-22 pt-20 pb-32">
                    <div className="text-[15px] leading-[1.5] tracking-[.14px] text-soft">
                        Scan a PhilaePay QR, a plain 0x address, or an EIP-681 ethereum payment code. The amount is filled in when the QR carries one.
                    </div>
                    {status === 'scanning' && !error ? <div className="text-[13px] leading-[normal] text-muted">Camera is live. Hold the QR steady inside the frame.</div> : null}
                    {error && status === 'scanning' ? <div className="text-[13px] leading-[normal] text-red-text">{error}</div> : null}
                    {payeesState.kind === 'loading' ? (
                        <div className="text-[13px] leading-[normal] text-muted">Reading shops…</div>
                    ) : null}
                    {payeesState.kind === 'ready' && payeesState.stale ? (
                        <div className="text-[13px] leading-[normal] text-muted">Shops could not refresh; a scanned address still works.</div>
                    ) : null}
                    {payeesState.kind === 'error' ? (
                        <div className="flex items-center justify-between gap-8 text-[13px] leading-[normal] text-red-text">
                            <span className="min-w-0 flex-1">{payeesState.message}</span>
                            <button className="shrink-0 cursor-pointer border-0 bg-transparent p-0 font-[600] text-[12px] tracking-[.4px] text-soft" onClick={payeesState.retry} type="button">
                                Retry
                            </button>
                        </div>
                    ) : null}
                    <div className="flex-1" />
                    <button className="b bg" onClick={() => inputRef.current?.click()} type="button">Upload QR image</button>
                    {status === 'error' ? (
                        <button className="b bg" onClick={retry} type="button">Retry camera</button>
                    ) : null}
                    <input
                        ref={inputRef}
                        accept="image/*"
                        className="hidden"
                        onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) {
                                void upload(file);
                            }
                        }}
                        type="file"
                    />
                </div>
            </div>
        </Screen>
    );
}
