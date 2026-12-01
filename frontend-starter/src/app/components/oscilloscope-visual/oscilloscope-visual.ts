import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnDestroy,
  ViewChild,
} from '@angular/core';

@Component({
  selector: 'app-oscilloscope-visual',
  template: '<canvas #canvas aria-label="Forme d’onde du son en temps réel"></canvas>',
  styleUrl: './oscilloscope-visual.css',
})
export class OscilloscopeVisualComponent implements AfterViewInit, OnDestroy {
  @Input({ required: true }) analyser!: AnalyserNode;
  @ViewChild('canvas', { static: true }) private canvas!: ElementRef<HTMLCanvasElement>;

  private context: CanvasRenderingContext2D | null = null;
  private waveformData: Uint8Array<ArrayBuffer> | null = null;
  private frame = 0;
  private resizeObserver: ResizeObserver | null = null;
  private width = 0;
  private height = 0;
  private pixelRatio = 1;

  ngAfterViewInit(): void {
    this.context = this.canvas.nativeElement.getContext('2d');
    if (!this.context) {
      throw new Error('Impossible d’initialiser le rendu de l’oscilloscope.');
    }

    this.waveformData = new Uint8Array(this.analyser.fftSize);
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
    this.drawWaveform();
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

  private drawWaveform(): void {
    const context = this.context;
    const waveformData = this.waveformData;
    if (!context || !waveformData || this.width === 0 || this.height === 0) {
      return;
    }

    this.analyser.getByteTimeDomainData(waveformData);
    context.clearRect(0, 0, this.width, this.height);

    const centerY = this.height / 2;
    const horizontalPadding = Math.min(12, this.width * 0.04);
    const verticalPadding = Math.min(14, this.height * 0.08);
    const plotWidth = this.width - horizontalPadding * 2;
    const plotHeight = this.height - verticalPadding * 2;

    context.beginPath();
    for (let index = 0; index < waveformData.length; index += 1) {
      const x = horizontalPadding + (index / (waveformData.length - 1)) * plotWidth;
      const amplitude = waveformData[index] / 128 - 1;
      const y = centerY - amplitude * (plotHeight / 2);
      if (index === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    }

    context.lineJoin = 'round';
    context.lineCap = 'round';
    const gradient = context.createLinearGradient(0, this.height, this.width, 0);
    gradient.addColorStop(0, '#38bdf8');
    gradient.addColorStop(0.5, '#818cf8');
    gradient.addColorStop(1, '#e879f9');
    context.strokeStyle = gradient;
    context.shadowColor = 'rgba(129, 140, 248, 0.6)';
    context.shadowBlur = 12;
    context.lineWidth = 4;
    context.stroke();

    context.strokeStyle = '#fff';
    context.shadowBlur = 0;
    context.lineWidth = 1.5;
    context.stroke();
  }
}
