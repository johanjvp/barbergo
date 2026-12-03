import { ChangeDetectorRef, Component, ElementRef, inject, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Footer } from '../../components/footer/footer';
import { Navbar } from '../../components/navbar/navbar';
import { FaceAnalysis, FaceShape, POINTS, Point, detectFaces, measure } from './face-analysis';
import { SHAPES, ShapeGuide, balanceTips } from './haircuts';


const MAX_SIDE = 1024;
const MAX_BYTES = 15 * 1024 * 1024;


@Component({
  selector: 'app-style-advisor',
  imports: [Navbar, Footer, RouterLink],
  templateUrl: './style-advisor.html',
  styleUrl: './style-advisor.scss'
})
export class StyleAdvisor {

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  readonly shapes = Object.entries(SHAPES) as [FaceShape, ShapeGuide][];

  hasPhoto = false;
  loading = false;
  error = '';
  analysis: FaceAnalysis | null = null;
  /** Forma mostrada: la detectada o la que la persona elija. */
  shape: FaceShape | null = null;
  tips: string[] = [];

  get guide(): ShapeGuide | null {
    return this.shape ? SHAPES[this.shape] : null;
  }

  async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // permite elegir la misma foto otra vez

    if (!file || this.loading) {
      return;
    }

    this.clear();

    if (!file.type.startsWith('image/') || file.size > MAX_BYTES) {
      this.error = 'Elige una imagen (JPG, PNG o WEBP) de máximo 15 MB.';
      return;
    }

    this.loading = true;
    this.cdr.detectChanges();

    try {
      await this.analyze(file);
    } catch (error) {
      console.error('Error analizando la foto:', error);
      this.error = 'No pudimos leer o analizar esa imagen. Prueba con una foto JPG o PNG.';
    }

    this.loading = false;
    this.cdr.detectChanges();
  }

  choose(shape: FaceShape): void {
    this.shape = shape;
  }

  clear(): void {
    this.hasPhoto = false;
    this.analysis = null;
    this.shape = null;
    this.error = '';
    this.tips = [];

    const canvas = this.canvas().nativeElement;
    canvas.width = canvas.height = 0;
  }

  private async analyze(file: File): Promise<void> {
    // La foto vive solo en la memoria de esta página.
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));

    const canvas = this.canvas().nativeElement;
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    this.hasPhoto = true;

    const faces = await detectFaces(canvas);

    if (faces.length === 0) {
      this.error = 'No encontramos un rostro. Usa una foto de frente, con buena luz y sin gafas oscuras.';
    } else if (faces.length > 1) {
      this.error = 'Hay más de una persona en la foto. Sube una donde salgas solo tú.';
    } else {
      this.analysis = measure(faces[0]);
      this.shape = this.analysis.shape;
      this.tips = balanceTips(this.analysis);
      this.drawGuides(faces[0]);
    }
  }

  /** Dibuja el eje central y los tres anchos que se compararon. */
  private drawGuides(points: Point[]): void {
    const canvas = this.canvas().nativeElement;
    const context = canvas.getContext('2d')!;
    const size = Math.max(canvas.width, canvas.height);

    const line = (a: number, b: number, color: string) => {
      context.beginPath();
      context.moveTo(points[a].x, points[a].y);
      context.lineTo(points[b].x, points[b].y);
      context.strokeStyle = color;
      context.lineWidth = Math.max(2, size / 320);
      context.stroke();

      context.fillStyle = color;
      for (const p of [points[a], points[b]]) {
        context.beginPath();
        context.arc(p.x, p.y, Math.max(3, size / 200), 0, Math.PI * 2);
        context.fill();
      }
    };

    line(POINTS.top, POINTS.chin, '#ffffff');
    for (const pair of [POINTS.forehead, POINTS.cheek, POINTS.jaw]) {
      line(pair[0], pair[1], '#2dd4bf');
    }
  }
}
