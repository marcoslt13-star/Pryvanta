/** Width over height of the upright frame a receipt is photographed in. */
export const RECEIPT_FRAME_RATIO = 3 / 4;

/** The centred upright part of a camera picture: what the frame on screen shows. */
export function portraitCrop(width: number, height: number) {
  const cropWidth = Math.round(Math.min(width, height * RECEIPT_FRAME_RATIO));
  const cropHeight = Math.round(Math.min(height, width / RECEIPT_FRAME_RATIO));
  return {
    x: Math.round((width - cropWidth) / 2),
    y: Math.round((height - cropHeight) / 2),
    width: cropWidth,
    height: cropHeight,
  };
}
