import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnDestroy,
  ViewChild,
} from '@angular/core';

@Component({
  selector: 'app-timbre-visual',
  template: '<canvas #canvas aria-label="Spectre des fréquences sonores"></canvas>',
  styleUrl: './timbre-visual.css',
})
export class TimbreVisualComponent implements AfterViewInit, OnDestroy {
  @Input({ required: true }) analyser!: AnalyserNode;
  @ViewChild('canvas', { static: true }) private canvas!: ElementRef<HTMLCanvasElement>;

  private context: CanvasRenderingContext2D | null = null;
  private frequencyData: Uint8Array<ArrayBuffer> | null = null;
  private frame = 0;
  private resizeObserver: ResizeObserver | null = null;
  private width = 0;
  private height = 0;
  private pixelRatio = 1;

  ngAfterViewInit(): void {
    this.context = this.canvas.nativeElement.getContext('2d');
    if (!this.context) {
      throw new Error('Impossible d’initialiser le rendu du spectre sonore.');
    }

    this.frequencyData = new Uint8Array(this.analyser.frequencyBinCount);
    this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
    this.resizeObserver.observe(this.canvas.nativeElement);
    this.resizeCanvas();
    this.frame = requestAnimationFrame(this.animate);
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObserver?.disconnect();
  }

  private readonly animate = (): void => {
    this.drawSpectrum();
    this.frame = requestAnimationFrame(this.animate);
  };

  private resizeCanvas(): void {
    const canvas = this.canvas.nativeElement;
    const bounds = canvas.getBoundingClientRect();
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.width = bounds.width;
    this.height = bounds.height;
    canvas.width = Math.round(this.width * this.pixelRatio);
    canvas.height = Math.round(this.height * this.pixelRatio);
    this.context?.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
  }

  private drawSpectrum(): void {
    const context = this.context;
    const frequencyData = this.frequencyData;
    if (!context || !frequencyData || this.width === 0 || this.height === 0) {
      return;
    }

    this.analyser.getByteFrequencyData(frequencyData);
    context.clearRect(0, 0, this.width, this.height);

    const barCount = Math.max(24, Math.floor(this.width / 4));
    const gap = Math.max(1, this.width / (barCount * 7));
    const barWidth = this.width / barCount - gap;
    const centerY = this.height / 2;
    const maxBarHeight = this.height * 0.42;
    const gradient = context.createLinearGradient(0, this.height, this.width, 0);
    gradient.addColorStop(0, '#38bdf8');
    gradient.addColorStop(0.5, '#818cf8');
    gradient.addColorStop(1, '#e879f9');

    for (let index = 0; index < barCount; index += 1) {
      const start = Math.floor((index / barCount) ** 2 * frequencyData.length);
      const end = Math.max(
        start + 1,
        Math.floor(((index + 1) / barCount) ** 2 * frequencyData.length),
      );
      let total = 0;
      for (let bin = start; bin < end; bin += 1) {
        total += frequencyData[bin];
      }

      const average = total / (end - start);
      const height = Math.max(2, (average / 255) * maxBarHeight);
      const x = index * (this.width / barCount);
      const radius = Math.min(barWidth / 2, 3);
      context.beginPath();
      context.roundRect(x, centerY - height, barWidth, height * 2, radius);
      context.lineWidth = 2;
      context.strokeStyle = gradient;
      context.shadowColor = 'rgba(129, 140, 248, 0.7)';
      context.shadowBlur = 9;
      context.stroke();
      context.shadowBlur = 0;
      context.fillStyle = '#fff';
      context.fill();
    }
  }
}
