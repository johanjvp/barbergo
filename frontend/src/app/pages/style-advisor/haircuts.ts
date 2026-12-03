/** Recomendaciones generales de barbería según la forma del rostro. */

import { FaceAnalysis, FaceShape } from './face-analysis';


export interface Haircut {
  name: string;
  why: string;
  ask: string;
}

export interface ShapeGuide {
  label: string;
  description: string;
  cuts: Haircut[];
  beard: string;
  avoid: string;
}


export const SHAPES: Record<FaceShape, ShapeGuide> = {

  oval: {
    label: 'Ovalado',
    description: 'Proporciones equilibradas: casi cualquier estilo funciona.',
    cuts: [
      { name: 'Pompadour clásico', why: 'Aporta volumen sin romper el equilibrio.', ask: 'Largo arriba (8–10 cm) y laterales en degradado medio.' },
      { name: 'Quiff texturizado', why: 'Moderno y fácil de adaptar.', ask: 'Flequillo hacia arriba con textura y degradado bajo.' },
      { name: 'Crew cut', why: 'Limpio y de poco mantenimiento.', ask: 'Corto arriba, un poco más largo al frente.' }
    ],
    beard: 'Barba corta o de tres días, bien perfilada.',
    avoid: 'Flequillos pesados que tapen la frente.'
  },

  redondo: {
    label: 'Redondo',
    description: 'Ancho y largo parecidos: conviene ganar altura y marcar ángulos.',
    cuts: [
      { name: 'Pompadour con fade alto', why: 'La altura alarga el rostro.', ask: 'Volumen arriba y laterales muy cortos (fade alto).' },
      { name: 'Faux hawk', why: 'Dirige la mirada hacia arriba.', ask: 'Centro más largo y laterales en degradado.' },
      { name: 'Side part angular', why: 'La raya marcada crea líneas rectas.', ask: 'Raya lateral definida y degradado medio.' }
    ],
    beard: 'Más larga en el mentón y corta en las mejillas.',
    avoid: 'Cortes redondeados o con volumen a los lados.'
  },

  cuadrado: {
    label: 'Cuadrado',
    description: 'Mandíbula marcada y ancha: luce con cortes definidos.',
    cuts: [
      { name: 'Undercut peinado atrás', why: 'Resalta la mandíbula.', ask: 'Laterales rapados y largo arriba peinado hacia atrás.' },
      { name: 'Buzz cut', why: 'Las facciones fuertes lo sostienen bien.', ask: 'Máquina uniforme arriba con degradado bajo.' },
      { name: 'Crop francés', why: 'Textura que suaviza los ángulos.', ask: 'Flequillo corto con textura y degradado medio.' }
    ],
    beard: 'Barba corta y redondeada, para suavizar la mandíbula.',
    avoid: 'Líneas demasiado rectas en la barba.'
  },

  alargado: {
    label: 'Alargado',
    description: 'Más largo que ancho: conviene no sumar altura.',
    cuts: [
      { name: 'Crop con flequillo', why: 'El flequillo acorta visualmente la cara.', ask: 'Flequillo hacia delante y degradado bajo.' },
      { name: 'Side swept', why: 'Aporta ancho en lugar de altura.', ask: 'Peinado de lado, laterales con algo de largo.' },
      { name: 'Caesar', why: 'Corto y horizontal, equilibra el largo.', ask: 'Corto parejo con flequillo recto.' }
    ],
    beard: 'Más llena a los lados y corta en el mentón.',
    avoid: 'Pompadour muy alto y laterales al ras.'
  },

  corazon: {
    label: 'Corazón',
    description: 'Frente ancha y mentón fino: hay que equilibrar arriba y abajo.',
    cuts: [
      { name: 'Flequillo texturizado', why: 'Reduce el ancho de la frente.', ask: 'Textura hacia delante y degradado suave.' },
      { name: 'Medio largo hacia un lado', why: 'Suaviza la parte superior.', ask: 'Largo medio con movimiento y laterales sin rapar.' },
      { name: 'Side part clásico', why: 'Ordenado y sin exceso de volumen.', ask: 'Raya lateral y degradado bajo.' }
    ],
    beard: 'Barba completa o media: da cuerpo al mentón.',
    avoid: 'Mucho volumen arriba con laterales al ras.'
  },

  diamante: {
    label: 'Diamante',
    description: 'Pómulos anchos con frente y mentón angostos.',
    cuts: [
      { name: 'Flecos con textura', why: 'Dan anchura a la frente.', ask: 'Flequillo suelto y degradado bajo.' },
      { name: 'Quiff suave', why: 'Volumen que equilibra los pómulos.', ask: 'Volumen moderado y laterales sin rapar.' },
      { name: 'Medio largo peinado atrás', why: 'Enmarca el rostro.', ask: 'Largo en capas, peinado hacia atrás.' }
    ],
    beard: 'Barba llena en el mentón y la mandíbula.',
    avoid: 'Laterales rapados que resalten los pómulos.'
  }
};


/** Consejos para compensar las diferencias entre un lado y otro. */
export function balanceTips(analysis: FaceAnalysis): string[] {

  if (analysis.symmetry === 'alta') {
    return ['Tus dos lados son muy parecidos: puedes usar cortes simétricos sin problema.'];
  }

  const wider = analysis.zones
    .filter(zone => zone.wider)
    .sort((a, b) => b.difference - a.difference)[0];

  const tips = ['Casi todos los rostros tienen diferencias entre un lado y otro; el corte puede disimularlas.'];

  if (wider) {
    const other = wider.wider === 'izquierdo' ? 'derecho' : 'izquierdo';
    tips.push(
      `La ${wider.name === 'Pómulos' ? 'zona de los pómulos' : wider.name.toLowerCase()} se ve más ancha en el lado ${wider.wider} de la foto: deja un poco más de volumen en el lado ${other} y ajusta más el ${wider.wider}.`
    );
  }

  tips.push('Prefiere peinados con raya lateral o con movimiento; los muy simétricos resaltan la diferencia.');
  return tips;
}
