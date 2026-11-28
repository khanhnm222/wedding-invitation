import { useEffect } from "react";

interface CursorSettings {
  debug: boolean;
  friction: number;
  trails: number;
  size: number;
  dampening: number;
  tension: number;
}

interface OscillatorConfig {
  phase: number;
  offset: number;
  frequency: number;
  amplitude: number;
}

interface LineConfig {
  spring: number;
}

interface CursorPosition {
  x: number;
  y: number;
}

interface RunningCanvasContext extends CanvasRenderingContext2D {
  running: boolean;
  frame: number;
}

const CURSOR_SETTINGS: CursorSettings = {
  debug: true,
  friction: 0.5,
  trails: 20,
  size: 50,
  dampening: 0.25,
  tension: 0.98,
};

class Oscillator {
  private phase: number;
  private offset: number;
  private frequency: number;
  private amplitude: number;
  private currentValue: number;

  constructor(config: Partial<OscillatorConfig> = {}) {
    this.phase = config.phase ?? 0;
    this.offset = config.offset ?? 0;
    this.frequency = config.frequency ?? 0.001;
    this.amplitude = config.amplitude ?? 1;
    this.currentValue = 0;
  }

  update(): number {
    this.phase += this.frequency;
    this.currentValue = this.offset + Math.sin(this.phase) * this.amplitude;
    return this.currentValue;
  }
}

class PointNode {
  x = 0;
  y = 0;
  vy = 0;
  vx = 0;
}

class TrailLine {
  private spring: number;
  private friction: number;
  private nodes: PointNode[];

  constructor(config: LineConfig, pos: CursorPosition, settings: CursorSettings) {
    this.spring = config.spring + 0.1 * Math.random() - 0.02;
    this.friction = settings.friction + 0.01 * Math.random() - 0.002;
    this.nodes = [];

    for (let index = 0; index < settings.size; index++) {
      const node = new PointNode();
      node.x = pos.x;
      node.y = pos.y;
      this.nodes.push(node);
    }
  }

  update(pos: CursorPosition, settings: CursorSettings): void {
    let spring = this.spring;
    let node = this.nodes[0];

    node.vx += (pos.x - node.x) * spring;
    node.vy += (pos.y - node.y) * spring;

    for (let index = 0; index < this.nodes.length; index++) {
      node = this.nodes[index];

      if (index > 0) {
        const previous = this.nodes[index - 1];
        node.vx += (previous.x - node.x) * spring;
        node.vy += (previous.y - node.y) * spring;
        node.vx += previous.vx * settings.dampening;
        node.vy += previous.vy * settings.dampening;
      }

      node.vx *= this.friction;
      node.vy *= this.friction;
      node.x += node.vx;
      node.y += node.vy;
      spring *= settings.tension;
    }
  }

  draw(context: CanvasRenderingContext2D): void {
    if (this.nodes.length < 2) {
      return;
    }

    let firstNode = this.nodes[0];
    let x = firstNode.x;
    let y = firstNode.y;

    context.beginPath();
    context.moveTo(x, y);

    let index = 1;
    const end = this.nodes.length - 2;

    for (; index < end; index++) {
      const node = this.nodes[index];
      const nextNode = this.nodes[index + 1];
      x = 0.5 * (node.x + nextNode.x);
      y = 0.5 * (node.y + nextNode.y);
      context.quadraticCurveTo(node.x, node.y, x, y);
    }

    firstNode = this.nodes[index];
    const lastNode = this.nodes[index + 1];
    context.quadraticCurveTo(firstNode.x, firstNode.y, lastNode.x, lastNode.y);
    context.stroke();
    context.closePath();
  }
}

const useCanvasCursor = () => {
  useEffect(() => {
    let ctx: RunningCanvasContext | null = null;
    let oscillator: Oscillator | null = null;
    let lines: TrailLine[] = [];
    const pos: CursorPosition = { x: 0, y: 0 };

    const initializeLines = () => {
      lines = [];

      for (let index = 0; index < CURSOR_SETTINGS.trails; index++) {
        lines.push(
          new TrailLine({ spring: 0.4 + (index / CURSOR_SETTINGS.trails) * 0.025 }, pos, CURSOR_SETTINGS),
        );
      }
    };

    const updatePosition = (event: MouseEvent | TouchEvent) => {
      if (event instanceof TouchEvent) {
        if (event.touches.length > 0) {
          pos.x = event.touches[0].pageX;
          pos.y = event.touches[0].pageY;
        }
      } else {
        pos.x = event.clientX;
        pos.y = event.clientY;
      }

      event.preventDefault();
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length === 1) {
        pos.x = event.touches[0].pageX;
        pos.y = event.touches[0].pageY;
      }
    };

    const render = () => {
      if (!ctx || !oscillator || !ctx.running) {
        return;
      }

      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = `hsla(${Math.round(oscillator.update())},50%,50%,0.2)`;
      ctx.lineWidth = 1;

      for (let index = 0; index < CURSOR_SETTINGS.trails; index++) {
        const line = lines[index];
        line.update(pos, CURSOR_SETTINGS);
        line.draw(ctx);
      }

      ctx.frame += 1;
      window.requestAnimationFrame(render);
    };

    const resizeCanvas = () => {
      if (!ctx) {
        return;
      }

      ctx.canvas.width = window.innerWidth - 20;
      ctx.canvas.height = window.innerHeight;
    };

    const onFirstInteraction = (event: MouseEvent | TouchEvent) => {
      document.removeEventListener("mousemove", onFirstInteraction);
      document.removeEventListener("touchstart", onFirstInteraction);
      document.addEventListener("mousemove", updatePosition);
      document.addEventListener("touchmove", updatePosition, { passive: false });
      document.addEventListener("touchstart", handleTouchStart);

      updatePosition(event);
      initializeLines();
      render();
    };

    const onFocus = () => {
      if (ctx && !ctx.running) {
        ctx.running = true;
        render();
      }
    };

    const onBlur = () => {
      if (ctx) {
        ctx.running = true;
      }
    };

    const canvasElement = document.getElementById("canvas");

    if (!(canvasElement instanceof HTMLCanvasElement)) {
      return;
    }

    const context = canvasElement.getContext("2d");

    if (!context) {
      return;
    }

    ctx = context as RunningCanvasContext;
    ctx.running = true;
    ctx.frame = 1;

    oscillator = new Oscillator({
      phase: Math.random() * 2 * Math.PI,
      amplitude: 85,
      frequency: 0.0015,
      offset: 285,
    });

    document.addEventListener("mousemove", onFirstInteraction);
    document.addEventListener("touchstart", onFirstInteraction);
    document.body.addEventListener("orientationchange", resizeCanvas);
    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("focus", onFocus);
    window.addEventListener("blur", onBlur);
    resizeCanvas();

    return () => {
      if (ctx) {
        ctx.running = false;
      }

      document.removeEventListener("mousemove", onFirstInteraction);
      document.removeEventListener("touchstart", onFirstInteraction);
      document.removeEventListener("mousemove", updatePosition);
      document.removeEventListener("touchmove", updatePosition);
      document.removeEventListener("touchstart", handleTouchStart);
      document.body.removeEventListener("orientationchange", resizeCanvas);
      window.removeEventListener("resize", resizeCanvas);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
};

export default useCanvasCursor;
