/**
 * Medidas del rostro a partir de los puntos de MediaPipe Face Landmarker.
 * Todo ocurre en el navegador: la foto no se envía a ningún servidor.
 */

import type { FaceLandmarker } from '@mediapipe/tasks-vision';


export interface Point { x: number; y: number; z: number; }

export type FaceShape = 'oval' | 'redondo' | 'cuadrado' | 'alargado' | 'corazon' | 'diamante';

/** Lado según se ve en la foto. */
export type Side = 'izquierdo' | 'derecho' | null;

export interface Zone {
  name: string;
  /** Diferencia entre ambos lados, en porcentaje del ancho de la zona. */
  difference: number;
  wider: Side;
}

export interface FaceAnalysis {
  shape: FaceShape;
  /** Largo del rostro dividido entre su ancho. */
  length: number;
  /** Frente y mandíbula respecto de los pómulos, en porcentaje. */
  forehead: number;
  jaw: number;
  symmetry: 'alta' | 'leve' | 'marcada';
  asymmetry: number;
  zones: Zone[];
  /** La cabeza está girada: las medidas son poco fiables. */
  turned: boolean;
}


// Índices de la malla facial de MediaPipe.
export const POINTS = {
  top: 10,
  chin: 152,
  cheek: [234, 454],
  forehead: [54, 284],
  jaw: [172, 397]
} as const;

/** Diferencias menores se consideran normales y no se señala un lado. */
const NOTICEABLE = 4;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);


export function classify(length: number, forehead: number, jaw: number): FaceShape {
  if (length >= 1.43) return 'alargado';
  if (jaw >= 84) return length >= 1.33 ? 'alargado' : 'cuadrado';
  if (length <= 1.22) return 'redondo';
  if (jaw <= 75) return forehead <= 78 ? 'diamante' : 'corazon';
  return 'oval';
}


/** `points` en píxeles (x, y); z en la misma escala que x. */
export function measure(points: Point[]): FaceAnalysis {

  const top = points[POINTS.top];
  const chin = points[POINTS.chin];
  const width = (pair: readonly [number, number]) => distance(points[pair[0]], points[pair[1]]);

  const height = distance(top, chin);
  const cheek = width(POINTS.cheek);
  const length = height / cheek;
  const forehead = (width(POINTS.forehead) / cheek) * 100;
  const jaw = (width(POINTS.jaw) / cheek) * 100;

  // Eje central: de la frente al mentón. Así no influye que la foto esté inclinada.
  const axis = { x: (chin.x - top.x) / height, y: (chin.y - top.y) / height };
  const offset = (p: Point) => Math.abs((p.x - top.x) * axis.y - (p.y - top.y) * axis.x);

  const zone = (name: string, pair: readonly [number, number]): Zone => {
    // El primero de cada par queda a la izquierda de la foto.
    const left = offset(points[pair[0]]);
    const right = offset(points[pair[1]]);
    const difference = (Math.abs(left - right) / (left + right)) * 100;

    return {
      name,
      difference: Math.round(difference * 10) / 10,
      wider: difference < NOTICEABLE ? null : left > right ? 'izquierdo' : 'derecho'
    };
  };

  const zones = [
    zone('Frente', POINTS.forehead),
    zone('Pómulos', POINTS.cheek),
    zone('Mandíbula', POINTS.jaw)
  ];

  const asymmetry = Math.round(zones.reduce((sum, z) => sum + z.difference, 0) / zones.length * 10) / 10;

  // Si un pómulo está mucho más cerca de la cámara, la cabeza está girada.
  const turned = Math.abs(points[POINTS.cheek[0]].z - points[POINTS.cheek[1]].z) / cheek > 0.2;

  return {
    shape: classify(length, forehead, jaw),
    length: Math.round(length * 100) / 100,
    forehead: Math.round(forehead),
    jaw: Math.round(jaw),
    symmetry: asymmetry < NOTICEABLE ? 'alta' : asymmetry < 9 ? 'leve' : 'marcada',
    asymmetry,
    zones,
    turned
  };
}


let loader: Promise<FaceLandmarker> | null = null;

/** El modelo se descarga de este mismo sitio y solo cuando se usa. */
function landmarker(): Promise<FaceLandmarker> {
  loader ??= (async () => {
    const vision = await import('@mediapipe/tasks-vision');
    const files = await vision.FilesetResolver.forVisionTasks('/mediapipe');

    return vision.FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/models/face_landmarker.task' },
      runningMode: 'IMAGE',
      numFaces: 2
    });
  })();

  loader.catch(() => loader = null);
  return loader;
}


/** Devuelve los puntos (en píxeles) de cada rostro encontrado. */
export async function detectFaces(image: HTMLCanvasElement): Promise<Point[][]> {
  const detector = await landmarker();

  return detector.detect(image).faceLandmarks.map(face =>
    face.map(p => ({
      x: p.x * image.width,
      y: p.y * image.height,
      z: p.z * image.width
    }))
  );
}
