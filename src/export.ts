import type { Layout } from './layout';

/** Rasterizes the SVG of a diagram, at twice its size when the canvas limits allow it. */
export async function svgToPng(svg: string, layout: Layout): Promise<Uint8Array> {
  const scale = Math.min(2, 16000 / Math.max(layout.width, layout.height), Math.sqrt(120e6 / (layout.width * layout.height)));
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.round(layout.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Impossibile creare l’immagine.');
  return new Uint8Array(await blob.arrayBuffer());
}
