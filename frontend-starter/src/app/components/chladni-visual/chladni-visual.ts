import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {
  ChladniEquation,
  ChladniGrainPreset,
  ChladniQuality,
} from '../../shared/models/user.model';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phaseX: number;
  phaseY: number;
  shape: number[];
  sensitivity: number;
  temporalResponse: number;
  responseTarget: number;
  nextResponseChange: number;
  family: number;
  familyCoupling: number;
}

interface FrequencyFamily {
  minFrequency: number;
  maxFrequency: number;
  gain: number;
  previousLevel: number;
  energy: number;
  impact: number;
  modeM: number;
  modeN: number;
}

interface GrainProperties {
  size: number;
  density: number;
  roughness: number;
  vertices: number;
}

const PARTICLE_COUNTS: Record<ChladniQuality, number> = {
  minimal: 180,
  low: 420,
  high: 850,
  ultra: 1500,
};
const SIMULATION_RATES: Record<ChladniQuality, number> = {
  minimal: 60,
  low: 90,
  high: 120,
  ultra: 240,
};
const AUDIO_ANALYSIS_RATE = 240;
const DENSITY_GRID_SIZE = 48;
const MIN_GRAINS_PER_CELL = 1;
const MAX_GRAINS_PER_CELL = 8;
const FREQUENCY_FAMILIES: Array<Pick<FrequencyFamily, 'minFrequency' | 'maxFrequency' | 'gain'>> = [
  { minFrequency: 30, maxFrequency: 180, gain: 2.6 },
  { minFrequency: 180, maxFrequency: 2000, gain: 2.4 },
  { minFrequency: 2000, maxFrequency: 10000, gain: 3.2 },
];
const GRAIN_PROPERTIES: Record<ChladniGrainPreset, GrainProperties> = {
  'kitchen-salt': { size: 0.9, density: 2.16, roughness: 0.32, vertices: 6 },
  'fine-sand': { size: 0.55, density: 2.65, roughness: 0.12, vertices: 8 },
  'glass-beads': { size: 1.35, density: 2.5, roughness: 0.025, vertices: 24 },
  'crushed-salt': { size: 1.2, density: 2.16, roughness: 0.62, vertices: 5 },
};

@Component({
  selector: 'app-chladni-visual',
  template: '<canvas #canvas aria-label="Simulation des figures de Chladni"></canvas>',
  styleUrl: './chladni-visual.css',
})
export class ChladniVisualComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input({ required: true }) analyser!: AnalyserNode;
  @Input({ required: true }) quality!: ChladniQuality;
  @Input({ required: true }) grainPreset!: ChladniGrainPreset;
  @Input({ required: true }) grainDensity!: number;
  @Input({ required: true }) equation!: ChladniEquation;
  @ViewChild('canvas', { static: true }) private canvas!: ElementRef<HTMLCanvasElement>;

  private context: CanvasRenderingContext2D | null = null;
  private particles: Particle[] = [];
  private frequencyData: Uint8Array<ArrayBuffer> | null = null;
  private waveformData: Uint8Array<ArrayBuffer> | null = null;
  private frame = 0;
  private simulationTimer: ReturnType<typeof setInterval> | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private width = 0;
  private height = 0;
  private previousSimulationTime = performance.now();
  private simulationAccumulator = 0;
  private simulationTime = 0;
  private readonly frequencyFamilies: FrequencyFamily[] = FREQUENCY_FAMILIES.map(
    (family) => ({
      ...family,
      previousLevel: 0,
      energy: 0,
      impact: 0,
      modeM: 3,
      modeN: 5,
    }),
  );
  private previousWaveformLevel = 0;

  ngAfterViewInit(): void {
    this.context = this.canvas.nativeElement.getContext('2d');
    if (!this.context) {
      throw new Error('Impossible d’initialiser le rendu Canvas Chladni.');
    }

    this.frequencyData = new Uint8Array(this.analyser.frequencyBinCount);
    this.waveformData = new Uint8Array(this.analyser.fftSize);
    this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
    this.resizeObserver.observe(this.canvas.nativeElement);
    this.resizeCanvas();
    this.resetParticles();
    this.frame = requestAnimationFrame(this.animate);
    this.startSimulationTimer();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (
      (changes['quality'] ||
        changes['grainPreset'] ||
        changes['equation']) &&
      this.context
    ) {
      this.resetParticles();
    }
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
    if (this.simulationTimer !== null) {
      clearInterval(this.simulationTimer);
    }
    this.resizeObserver?.disconnect();
  }

  private sampleAudioAndAdvance(timestamp: number): void {
    const analyser = this.analyser;
    const frequencyData = this.frequencyData;
    const waveformData = this.waveformData;
    if (!analyser || !frequencyData || !waveformData) {
      return;
    }

    const elapsed = Math.min((timestamp - this.previousSimulationTime) / 1000, 0.1);
    this.previousSimulationTime = timestamp;
    this.simulationAccumulator += elapsed;

    analyser.getByteFrequencyData(frequencyData);
    analyser.getByteTimeDomainData(waveformData);
    const bandEnergy = new Float64Array(this.frequencyFamilies.length);
    const bandBins = new Uint16Array(this.frequencyFamilies.length);
    const strongestBandBin = new Int32Array(this.frequencyFamilies.length);
    let waveformEnergy = 0;
    for (let i = 0; i < frequencyData.length; i += 1) {
      const strength = frequencyData[i];
      const frequency = (i * analyser.context.sampleRate) / analyser.fftSize;
      const normalized = strength / 255;
      const bandIndex = this.frequencyFamilies.findIndex(
        (band) => frequency >= band.minFrequency && frequency < band.maxFrequency,
      );
      if (bandIndex >= 0) {
        bandEnergy[bandIndex] += normalized * normalized;
        bandBins[bandIndex] += 1;
        if (
          strength >
          frequencyData[strongestBandBin[bandIndex]]
        ) {
          strongestBandBin[bandIndex] = i;
        }
      }
    }

    for (const sample of waveformData) {
      const amplitude = (sample - 128) / 128;
      waveformEnergy += amplitude * amplitude;
    }

    const waveformLevel =
      Math.sqrt(waveformEnergy / waveformData.length) * 2.2;
    const waveformTransient = Math.max(
      0,
      waveformLevel - this.previousWaveformLevel,
    );
    this.previousWaveformLevel = waveformLevel;

    for (let bandIndex = 0; bandIndex < this.frequencyFamilies.length; bandIndex += 1) {
      const band = this.frequencyFamilies[bandIndex];
      const level = bandBins[bandIndex]
        ? Math.min(
            1,
            Math.sqrt(bandEnergy[bandIndex] / bandBins[bandIndex]) * band.gain,
          )
        : 0;
      const transient = Math.max(0, level - band.previousLevel);
      band.previousLevel = level;

      const energyTarget = Math.max(level, transient * 2.5);
      const energyBlend =
        energyTarget > band.energy
          ? 1 - Math.exp(-elapsed / 0.012)
          : 1 - Math.exp(-elapsed / 0.16);
      band.energy += (energyTarget - band.energy) * energyBlend;

      const impactTarget = Math.max(
        level * 0.65,
        transient * 4,
        waveformTransient * 1.5,
      );
      band.impact = Math.max(
        impactTarget,
        band.impact * Math.exp(-elapsed / 0.09),
      );

      const peakFrequency =
        (strongestBandBin[bandIndex] * analyser.context.sampleRate) /
        analyser.fftSize;
      const modeBlend =
        1 - Math.exp(-elapsed / (transient > 0.06 ? 0.035 : 0.18));
      const modeOffset = bandIndex * 2;
      band.modeM +=
        (2 + modeOffset + Math.floor(peakFrequency / 73) % 8 - band.modeM) *
        modeBlend;
      band.modeN +=
        (2 + modeOffset + Math.floor(peakFrequency / 109 + 2) % 8 - band.modeN) *
        modeBlend;
    }

    const simulationStep = 1 / SIMULATION_RATES[this.quality];
    while (this.simulationAccumulator >= simulationStep) {
      this.simulationTime += simulationStep;
      this.advanceParticles(this.simulationTime, simulationStep);
      this.simulationAccumulator -= simulationStep;
    }
  }

  private startSimulationTimer(): void {
    if (this.simulationTimer !== null) {
      clearInterval(this.simulationTimer);
    }

    this.previousSimulationTime = performance.now();
    this.simulationAccumulator = 0;
    this.simulationTimer = setInterval(
      () => this.sampleAudioAndAdvance(performance.now()),
      1000 / AUDIO_ANALYSIS_RATE,
    );
  }

  private readonly animate = (): void => {
    const context = this.context;
    if (!context) {
      return;
    }

    const grain = GRAIN_PROPERTIES[this.grainPreset];
    context.clearRect(0, 0, this.width, this.height);
    context.fillStyle = 'rgba(191, 219, 254, 0.68)';
    for (const particle of this.particles) {
      if (this.equation === 'quarter') {
        const distanceToVerticalAxis = (1 - particle.x) * this.width * 0.5;
        const distanceToHorizontalAxis = (1 - particle.y) * this.height * 0.5;
        const innerEdgeClearance = particle.radius * 1.5;
        if (
          distanceToVerticalAxis < innerEdgeClearance ||
          distanceToHorizontalAxis < innerEdgeClearance
        ) {
          continue;
        }

        const x = this.width * (1 - particle.x * 0.5);
        const y = this.height * (1 - particle.y * 0.5);
        this.drawParticle(context, x, y, particle);
        this.drawParticle(context, this.width - x, y, particle);
        this.drawParticle(context, x, this.height - y, particle);
        this.drawParticle(context, this.width - x, this.height - y, particle);
      } else {
        this.drawParticle(
          context,
          particle.x * this.width,
          particle.y * this.height,
          particle,
        );
      }
    }

    this.frame = requestAnimationFrame(this.animate);
  };

  private advanceParticles(time: number, delta: number): void {
    const grain = GRAIN_PROPERTIES[this.grainPreset];
    const density = new Uint16Array(DENSITY_GRID_SIZE * DENSITY_GRID_SIZE);
    const familyTotals = this.frequencyFamilies.reduce(
      (totals, family) => ({
        energy: totals.energy + family.energy,
        impact: totals.impact + family.impact,
        modeM: totals.modeM + family.modeM,
        modeN: totals.modeN + family.modeN,
      }),
      { energy: 0, impact: 0, modeM: 0, modeN: 0 },
    );
    const familyCount = this.frequencyFamilies.length;
    const sharedCanvasEnergy = familyTotals.energy / familyCount;
    const sharedCanvasImpact = familyTotals.impact / familyCount;
    const sharedCanvasModeM = familyTotals.modeM / familyCount;
    const sharedCanvasModeN = familyTotals.modeN / familyCount;

    for (const particle of this.particles) {
      const cellX = this.densityCell(particle.x);
      const cellY = this.densityCell(particle.y);
      density[cellY * DENSITY_GRID_SIZE + cellX] += 1;
    }

    for (const particle of this.particles) {
      const cellX = this.densityCell(particle.x);
      const cellY = this.densityCell(particle.y);
      const cellIndex = cellY * DENSITY_GRID_SIZE + cellX;
      const crowd = this.spillDirection(density, cellX, cellY, particle);
      const grainsPerCell = Math.min(
        MAX_GRAINS_PER_CELL,
        Math.max(MIN_GRAINS_PER_CELL, Math.round(this.grainDensity)),
      );
      const overload = Math.max(0, density[cellIndex] - grainsPerCell);
      if (this.equation === 'canvas') {
        const attraction =
          1.1 + sharedCanvasEnergy * 0.5 + sharedCanvasImpact * 2.4;
        this.moveTowardNodalLine(
          particle,
          attraction,
          sharedCanvasEnergy,
          time,
          delta,
          grain,
          crowd.x * overload,
          crowd.y * overload,
          sharedCanvasImpact,
          sharedCanvasModeM,
          sharedCanvasModeN,
        );
        continue;
      }

      const family = this.frequencyFamilies[particle.family];
      const neighborCount = familyCount - 1;
      const neighborEnergy =
        (familyTotals.energy - family.energy) / neighborCount;
      const neighborImpact =
        (familyTotals.impact - family.impact) / neighborCount;
      const interaction = particle.familyCoupling;
      const energy =
        family.energy * (1 - interaction) + neighborEnergy * interaction;
      const impact =
        family.impact * (1 - interaction) + neighborImpact * interaction;
      const modeM =
        family.modeM * (1 - interaction) +
        ((familyTotals.modeM - family.modeM) / neighborCount) *
          interaction;
      const modeN =
        family.modeN * (1 - interaction) +
        ((familyTotals.modeN - family.modeN) / neighborCount) *
          interaction;
      const attraction = 1.1 + energy * 0.5 + impact * 2.4;
      this.moveTowardNodalLine(
        particle,
        attraction,
        energy,
        time,
        delta,
        grain,
        crowd.x * overload,
        crowd.y * overload,
        impact,
        modeM,
        modeN,
      );
    }
  }

  private densityCell(position: number): number {
    return Math.min(
      DENSITY_GRID_SIZE - 1,
      Math.floor(position * DENSITY_GRID_SIZE),
    );
  }

  private spillDirection(
    density: Uint16Array,
    cellX: number,
    cellY: number,
    particle: Particle,
  ): { x: number; y: number } {
    let x = 0;
    let y = 0;
    const center = density[cellY * DENSITY_GRID_SIZE + cellX];

    for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
      for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
        if (offsetX === 0 && offsetY === 0) {
          continue;
        }

        const neighborX = cellX + offsetX;
        const neighborY = cellY + offsetY;
        if (
          neighborX < 0 ||
          neighborX >= DENSITY_GRID_SIZE ||
          neighborY < 0 ||
          neighborY >= DENSITY_GRID_SIZE
        ) {
          continue;
        }

        const neighbor = density[neighborY * DENSITY_GRID_SIZE + neighborX];
        const space = Math.max(0, center - neighbor);
        x += offsetX * space;
        y += offsetY * space;
      }
    }

    const magnitude = Math.hypot(x, y);
    if (magnitude > 0) {
      return { x: x / magnitude, y: y / magnitude };
    }

    const angle = particle.phaseX + particle.phaseY;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  }

  private drawParticle(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    particle: Particle,
  ): void {
    if (particle.shape.length >= 20) {
      context.beginPath();
      context.arc(x, y, particle.radius, 0, Math.PI * 2);
      context.fill();
      return;
    }

    context.beginPath();
    for (let i = 0; i <= particle.shape.length; i += 1) {
      const vertex = i % particle.shape.length;
      const angle = (vertex / particle.shape.length) * Math.PI * 2;
      const radius = particle.radius * particle.shape[vertex];
      const vertexX = x + Math.cos(angle) * radius;
      const vertexY = y + Math.sin(angle) * radius;
      if (i === 0) {
        context.moveTo(vertexX, vertexY);
      } else {
        context.lineTo(vertexX, vertexY);
      }
    }
    context.closePath();
    context.fill();
  }

  private moveTowardNodalLine(
    particle: Particle,
    attraction: number,
    energy: number,
    time: number,
    delta: number,
    grain: GrainProperties,
    spillX: number,
    spillY: number,
    impact: number,
    modeM: number,
    modeN: number,
  ): void {
    if (time >= particle.nextResponseChange) {
      particle.responseTarget = 0.82 + Math.random() * 0.36;
      particle.nextResponseChange = time + 0.7 + Math.random() * 0.8;
    }
    const responseBlend = 1 - Math.exp(-delta / 0.45);
    particle.temporalResponse +=
      (particle.responseTarget - particle.temporalResponse) * responseBlend;

    const quadrantScale = Math.PI * 0.5;
    const coordinateScale =
      this.equation === 'quarter' ? quadrantScale : Math.PI;
    const x =
      this.equation === 'quarter'
        ? particle.x * quadrantScale
        : particle.x * Math.PI;
    const y =
      this.equation === 'quarter'
        ? particle.y * quadrantScale
        : particle.y * Math.PI;
    const m =
      this.equation === 'canvas' ? Math.max(2, Math.round(modeM)) : modeM;
    let n =
      this.equation === 'canvas' ? Math.max(2, Math.round(modeN)) : modeN;
    if (this.equation === 'canvas' && m === n) {
      n = m === 13 ? 2 : m + 1;
    }
    const sinMX = Math.sin(m * x);
    const sinNX = Math.sin(n * x);
    const cosMX = Math.cos(m * x);
    const cosNX = Math.cos(n * x);
    const sinMY = Math.sin(m * y);
    const sinNY = Math.sin(n * y);
    const cosMY = Math.cos(m * y);
    const cosNY = Math.cos(n * y);
    const field = cosMX * cosNY + cosNX * cosMY;
    const gradientX =
      coordinateScale * (-m * sinMX * cosNY - n * sinNX * cosMY);
    const gradientY =
      coordinateScale * (-n * cosMX * sinNY - m * cosNX * sinMY);
    const gradientLength = gradientX * gradientX + gradientY * gradientY;
    const individualAttraction =
      attraction * particle.sensitivity * particle.temporalResponse;
    const stepX = (-field * gradientX * individualAttraction) / (gradientLength + 4);
    const stepY = (-field * gradientY * individualAttraction) / (gradientLength + 4);

    const frameScale = delta * 60;
    const relativeMass = (grain.density / 2.65) * grain.size ** 3;
    const damping = Math.pow(0.86 - grain.roughness * 0.08, frameScale);
    particle.vx =
      (particle.vx + (stepX * 0.09 * frameScale) / relativeMass) * damping;
    particle.vy =
      (particle.vy + (stepY * 0.09 * frameScale) / relativeMass) * damping;
    const vibration =
      (0.0007 + energy * 0.004 + impact * 0.01) / Math.sqrt(relativeMass);
    const previousTime = time - delta;
    const oscillationX =
      (Math.sin(time * 5 + particle.phaseX) -
        Math.sin(previousTime * 5 + particle.phaseX)) *
      vibration;
    const oscillationY =
      (Math.sin(time * 5 + particle.phaseY) -
        Math.sin(previousTime * 5 + particle.phaseY)) *
      vibration;
    const randomDrift = (0.00045 + energy * 0.0008) * Math.sqrt(frameScale);
    const driftX = (Math.random() * 2 - 1) * randomDrift;
    const driftY = (Math.random() * 2 - 1) * randomDrift;
    const spillScale = Math.min(frameScale, 1) * 0.001;
    particle.x = Math.min(
      1,
      Math.max(
        0,
        particle.x +
          particle.vx * frameScale +
          oscillationX +
          driftX +
          spillX * spillScale,
      ),
    );
    particle.y = Math.min(
      1,
      Math.max(
        0,
        particle.y +
          particle.vy * frameScale +
          oscillationY +
          driftY +
          spillY * spillScale,
      ),
    );
  }

  private resetParticles(): void {
    const count = PARTICLE_COUNTS[this.quality];
    const grain = GRAIN_PROPERTIES[this.grainPreset];
    this.particles = Array.from({ length: count }, (_, index) => ({
      x: Math.random(),
      y: Math.random(),
      vx: 0,
      vy: 0,
      radius: (Math.random() * 0.65 + 0.55) * grain.size,
      phaseX: Math.random() * Math.PI * 2,
      phaseY: Math.random() * Math.PI * 2,
      sensitivity: 0.75 + Math.random() * 0.5,
      temporalResponse: 1,
      responseTarget: 1,
      nextResponseChange: Math.random() * 1.5,
      family: index % this.frequencyFamilies.length,
      familyCoupling: 0.28 + Math.random() * 0.2,
      shape: Array.from({ length: grain.vertices }, () =>
        1 + (Math.random() * 2 - 1) * grain.roughness,
      ),
    }));
  }

  private resizeCanvas(): void {
    const canvas = this.canvas.nativeElement;
    const bounds = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.width = bounds.width;
    this.height = bounds.height;
    canvas.width = Math.round(this.width * pixelRatio);
    canvas.height = Math.round(this.height * pixelRatio);
    this.context?.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }
}
