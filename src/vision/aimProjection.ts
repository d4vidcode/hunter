/**
 * Proyección del aimPoint normalizado del video al espacio de pantalla.
 * Replica el object-cover: el video se escala para cubrir y se recorta el
 * sobrante, así que el punto visible puede caer fuera de [0,1].
 */
export function aimVideoAPantalla(
  aim: { x: number; y: number },
  videoWidth: number,
  videoHeight: number,
  screenWidth: number,
  screenHeight: number,
): { x: number; y: number } {
  if (videoWidth <= 0 || videoHeight <= 0 || screenWidth <= 0 || screenHeight <= 0) {
    return aim;
  }
  const escala = Math.max(screenWidth / videoWidth, screenHeight / videoHeight);
  const videoW = (videoWidth * escala) / screenWidth;
  const videoH = (videoHeight * escala) / screenHeight;
  return {
    x: (1 - videoW) / 2 + aim.x * videoW,
    y: (1 - videoH) / 2 + aim.y * videoH,
  };
}
