import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test/render';
import { ReadReceiptButton } from './ReadReceiptButton';

const read = vi.fn();
vi.mock('@/lib/receipts', () => ({ receiptsApi: { read: (a: unknown) => read(a) } }));
vi.mock('@/lib/ai', () => ({
  aiApi: {
    getStatus: vi.fn().mockResolvedValue({ configured: true, systemDefaultProvider: null }),
    getConfigs: vi.fn().mockResolvedValue([]),
  },
}));
const touch = vi.fn();
vi.mock('@/lib/touch-device', () => ({ isTouchDevice: () => touch() }));

const getUserMedia = vi.fn();
const stop = vi.fn();

describe('ReadReceiptButton camera', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    touch.mockReturnValue(false);
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop }] });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  });

  const open = () => {
    render(<ReadReceiptButton onRead={vi.fn()} onManual={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Read receipt' }));
  };

  it('opens the webcam at once on a computer, sends nothing, and releases it on close', async () => {
    open();
    expect(await screen.findByRole('button', { name: 'Take photo' })).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('video')).not.toBeNull());
    expect(read).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });

  it('offers a file when the camera is refused', async () => {
    getUserMedia.mockRejectedValue(new Error('NotAllowedError'));
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('The camera could not be opened');
    expect(screen.getByRole('button', { name: 'Choose photo' })).toBeInTheDocument();
  });

  it('uses the camera of the device itself on a phone', async () => {
    touch.mockReturnValue(true);
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    open();
    expect(click).toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Choose photo' })).toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();
    click.mockRestore();
  });
});
