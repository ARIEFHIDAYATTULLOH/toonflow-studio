import type {
  BackgroundId,
  PropId,
  SceneCharacter,
  StoryboardScene,
  SubtitleChunk,
  TimeOfDay,
} from './types.js';

export interface RenderContext {
  // Works with both browser CanvasRenderingContext2D and @napi-rs/canvas SKRSContext2D
  ctx: any;
  width: number;
  height: number;
  scene: StoryboardScene;
  localTimeSec: number;
  totalSceneDur: number;
  globalTimeSec: number;
  totalScenes?: number;
  totalDurationSec?: number;
  activeSubtitle?: SubtitleChunk | null;
  hookBannerText?: string;
  watermarkHandle?: string;
  aiBgImage?: any;
  voiceEnergy?: number; // 0..1
  showSafeZones?: boolean;
  isThumbnail?: boolean;
}

const LOGICAL_W = 1080;
const LOGICAL_H = 1920;

const FONT_BLACK = '"Arial Black", "Segoe UI Black", "DejaVu Sans", "Liberation Sans", "Segoe UI", Arial, sans-serif';
const FONT_BOLD = '"Segoe UI Bold", "DejaVu Sans", "Liberation Sans", "Segoe UI", Arial, sans-serif';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function drawRoundedRect(
  ctx: any,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function getSkyPalette(timeOfDay: TimeOfDay): [string, string, string] {
  switch (timeOfDay) {
    case 'pagi':
      return ['#38BDF8', '#93E2FA', '#FEF3C7'];
    case 'sore':
      return ['#EA580C', '#FB923C', '#FDE68A'];
    case 'malam':
      return ['#0F172A', '#1E3A5F', '#334155'];
    case 'siang':
    default:
      return ['#0EA5E9', '#67E8F9', '#E0F2FE'];
  }
}

function drawSkyAndClouds(ctx: any, t: number, timeOfDay: TimeOfDay): void {
  const [c1, c2, c3] = getSkyPalette(timeOfDay);
  const grad = ctx.createLinearGradient(0, 0, 0, 1080);
  grad.addColorStop(0, c1);
  grad.addColorStop(0.55, c2);
  grad.addColorStop(1, c3);
  ctx.fillStyle = grad;
  ctx.fillRect(-120, -120, LOGICAL_W + 240, LOGICAL_H + 240);

  // Sun or moon
  if (timeOfDay === 'malam') {
    ctx.save();
    ctx.fillStyle = '#F8FAFC';
    ctx.shadowColor = '#CBD5E1';
    ctx.shadowBlur = 40;
    ctx.beginPath();
    ctx.arc(820, 290, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Stars
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < 24; i++) {
      const sx = ((i * 197) % 1040) + 20;
      const sy = ((i * 89) % 520) + 40;
      const twinkle = 0.5 + 0.5 * Math.sin(t * 2.5 + i);
      ctx.globalAlpha = 0.35 + twinkle * 0.65;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else {
    const sunY = timeOfDay === 'sore' ? 560 : timeOfDay === 'pagi' ? 420 : 280;
    const sunX = timeOfDay === 'sore' ? 780 : 260;
    ctx.save();
    const sg = ctx.createRadialGradient(sunX, sunY, 30, sunX, sunY, 220);
    sg.addColorStop(0, timeOfDay === 'sore' ? '#FFF7ED' : '#FEF9C3');
    sg.addColorStop(0.4, timeOfDay === 'sore' ? 'rgba(253,186,116,0.7)' : 'rgba(254,240,138,0.65)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 220, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = timeOfDay === 'sore' ? '#FDE047' : '#FEF08A';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 64, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Fluffy drifting clouds
  const drawCloud = (cx: number, cy: number, s: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.fillStyle = timeOfDay === 'malam' ? 'rgba(148,163,184,0.35)' : timeOfDay === 'sore' ? 'rgba(255,237,213,0.9)' : 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.arc(42, -18, 52, 0, Math.PI * 2);
    ctx.arc(92, -6, 40, 0, Math.PI * 2);
    ctx.arc(125, 10, 30, 0, Math.PI * 2);
    ctx.arc(-32, 12, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  const drift1 = ((t * 14) % 1400) - 180;
  const drift2 = ((t * 9 + 520) % 1400) - 180;
  drawCloud(drift1, 240, 1.05);
  drawCloud(drift2, 380, 0.85);
}

function drawPalmTree(ctx: any, x: number, y: number, scale: number, t: number, seed = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const sway = Math.sin(t * 1.4 + seed) * 10;

  // Trunk with curved bark segments
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 26;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(22 + sway * 0.4, -150, 10 + sway, -290);
  ctx.stroke();

  ctx.strokeStyle = '#A16207';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.quadraticCurveTo(18 + sway * 0.4, -150, 6 + sway, -290);
  ctx.stroke();

  // Coconuts
  ctx.fillStyle = '#5C2D0C';
  ctx.beginPath();
  ctx.arc(2 + sway, -275, 12, 0, Math.PI * 2);
  ctx.arc(20 + sway, -272, 11, 0, Math.PI * 2);
  ctx.fill();

  // Leaves
  const topX = 10 + sway;
  const topY = -290;
  const angles = [-2.55, -2.0, -1.35, -0.7, -0.15, 0.35];
  angles.forEach((ang, i) => {
    const a = ang + Math.sin(t * 1.8 + i + seed) * 0.05;
    ctx.save();
    ctx.translate(topX, topY);
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? '#15803D' : '#22C55E';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(85, -36, 150, 18);
    ctx.quadraticCurveTo(75, -8, 0, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });

  ctx.restore();
}

function drawVillageHut(ctx: any, x: number, y: number, s: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 48, 130, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  // Walls
  ctx.fillStyle = '#F5DEB3';
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 4;
  ctx.fillRect(-95, -55, 190, 100);
  ctx.strokeRect(-95, -55, 190, 100);
  // Door
  ctx.fillStyle = '#92400E';
  ctx.fillRect(-20, -15, 42, 60);
  // Window
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(42, -32, 34, 30);
  ctx.strokeStyle = '#78350F';
  ctx.strokeRect(42, -32, 34, 30);
  // Terracotta orange roof (3D low-poly vibe)
  ctx.fillStyle = '#EA580C';
  ctx.beginPath();
  ctx.moveTo(-125, -48);
  ctx.lineTo(0, -140);
  ctx.lineTo(125, -48);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#9A3412';
  ctx.lineWidth = 5;
  ctx.stroke();
  // Roof highlight plane
  ctx.fillStyle = '#FB923C';
  ctx.beginPath();
  ctx.moveTo(-118, -50);
  ctx.lineTo(0, -134);
  ctx.lineTo(-10, -50);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBackground(
  ctx: any,
  bg: BackgroundId,
  t: number,
  timeOfDay: TimeOfDay,
  aiBgImage?: any
): void {
  if (aiBgImage) {
    // Draw AI-generated 3D-style background with cover crop & slight bottom crop to remove any corner watermark
    const imgW = aiBgImage.width || LOGICAL_W;
    const imgH = aiBgImage.height || LOGICAL_H;
    const usableH = imgH * 0.92;
    const scale = Math.max((LOGICAL_W + 140) / imgW, (LOGICAL_H + 140) / usableH);
    const dw = imgW * scale;
    const dh = imgH * scale;
    const dx = (LOGICAL_W - dw) / 2;
    const dy = (LOGICAL_H - usableH * scale) / 2;
    ctx.drawImage(aiBgImage, dx, dy, dw, dh);
    // Subtle readability tint + soft bottom vignette so characters & karaoke subtitles pop crisply
    const vig = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
    vig.addColorStop(0, 'rgba(15,23,42,0.14)');
    vig.addColorStop(0.45, 'rgba(15,23,42,0.06)');
    vig.addColorStop(0.75, 'rgba(15,23,42,0.18)');
    vig.addColorStop(1, 'rgba(15,23,42,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(-100, -100, LOGICAL_W + 200, LOGICAL_H + 200);
    return;
  }

  drawSkyAndClouds(ctx, t, timeOfDay);

  if (bg === 'sawah_desa' || bg === 'kebun_organik') {
    // Distant volcanic mountain
    ctx.fillStyle = timeOfDay === 'sore' ? '#7C2D12' : timeOfDay === 'malam' ? '#1E293B' : '#38BDF8';
    ctx.beginPath();
    ctx.moveTo(-120, 860);
    ctx.lineTo(280, 510);
    ctx.lineTo(680, 860);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = timeOfDay === 'sore' ? '#9A3412' : timeOfDay === 'malam' ? '#334155' : '#0284C7';
    ctx.beginPath();
    ctx.moveTo(460, 860);
    ctx.lineTo(860, 540);
    ctx.lineTo(1220, 860);
    ctx.closePath();
    ctx.fill();

    // Rolling bright green hills
    ctx.fillStyle = '#16A34A';
    ctx.beginPath();
    ctx.moveTo(-120, 870);
    ctx.quadraticCurveTo(260, 740, 620, 850);
    ctx.quadraticCurveTo(920, 760, 1220, 860);
    ctx.lineTo(1220, 1100);
    ctx.lineTo(-120, 1100);
    ctx.closePath();
    ctx.fill();

    drawVillageHut(ctx, 840, 850, 0.92);
    drawPalmTree(ctx, 130, 910, 1.05, t, 1);
    drawPalmTree(ctx, 995, 920, 0.92, t, 2);

    if (bg === 'sawah_desa') {
      // Flooded teal-blue paddy field (signature NutriToon look!)
      const waterGrad = ctx.createLinearGradient(0, 900, 0, 1550);
      waterGrad.addColorStop(0, '#0EA5A4');
      waterGrad.addColorStop(0.5, '#0891B2');
      waterGrad.addColorStop(1, '#0E7490');
      ctx.fillStyle = waterGrad;
      ctx.fillRect(-120, 920, LOGICAL_W + 240, 1080);

      // Animated water shimmer lines
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
      ctx.lineWidth = 4;
      for (let i = 0; i < 14; i++) {
        const wy = 960 + i * 42;
        const wx = ((t * 36 + i * 173) % 1200) - 100;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + 90 + (i % 3) * 35, wy);
        ctx.stroke();
      }

      // Perspective rows of green rice seedlings
      for (let row = 0; row < 5; row++) {
        const ry = 975 + row * 82;
        const count = 9 - Math.floor(row * 0.6);
        const bladeSway = Math.sin(t * 2.2 + row) * 6;
        for (let col = 0; col < count; col++) {
          const rx = 50 + col * ((LOGICAL_W - 60) / (count - 1)) + (row % 2) * 28;
          ctx.strokeStyle = row > 2 ? '#22C55E' : '#4ADE80';
          ctx.lineWidth = 7 + row * 1.4;
          ctx.lineCap = 'round';
          for (let b = -1; b <= 1; b++) {
            ctx.beginPath();
            ctx.moveTo(rx, ry);
            ctx.quadraticCurveTo(rx + b * 14 + bladeSway * 0.5, ry - 26 - row * 6, rx + b * 24 + bladeSway, ry - 48 - row * 10);
            ctx.stroke();
          }
        }
      }

      // Subtle swimming fish shadows inside water
      for (let f = 0; f < 4; f++) {
        const fx = ((t * (70 + f * 18) + f * 290) % 1300) - 120;
        const fy = 1040 + f * 75 + Math.sin(t * 3 + f) * 14;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.fillStyle = f % 2 === 0 ? '#FB923C' : '#FDE047';
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.ellipse(0, 0, 26, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-22, 0);
        ctx.lineTo(-38, -10);
        ctx.lineTo(-38, 10);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Foreground grassy dirt bund (pematang sawah) where characters stand
      ctx.fillStyle = '#84CC16';
      ctx.beginPath();
      ctx.moveTo(-120, 1280);
      ctx.quadraticCurveTo(540, 1215, 1220, 1295);
      ctx.lineTo(1220, 2040);
      ctx.lineTo(-120, 2040);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#A16207';
      ctx.beginPath();
      ctx.moveTo(-120, 1345);
      ctx.quadraticCurveTo(540, 1285, 1220, 1355);
      ctx.lineTo(1220, 2040);
      ctx.lineTo(-120, 2040);
      ctx.closePath();
      ctx.fill();

      // Lighter top path highlight
      ctx.fillStyle = '#D97706';
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.moveTo(-120, 1348);
      ctx.quadraticCurveTo(540, 1288, 1220, 1358);
      ctx.lineTo(1220, 1410);
      ctx.quadraticCurveTo(540, 1345, -120, 1405);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      // Subtle grass tufts & soil pebbles for diorama depth
      for (let g = 0; g < 18; g++) {
        const gx = ((g * 113 + 35) % 1020) + 30;
        const gy = 1480 + ((g * 79) % 380);
        ctx.fillStyle = g % 3 === 0 ? 'rgba(132,204,22,0.45)' : 'rgba(120,53,15,0.28)';
        ctx.beginPath();
        ctx.ellipse(gx, gy, 18 + (g % 3) * 8, 6 + (g % 2) * 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(101,163,13,0.7)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      for (let g = 0; g < 10; g++) {
        const gx = 70 + g * 102;
        const gy = 1280 + (g % 2) * 18;
        ctx.beginPath();
        ctx.moveTo(gx, gy); ctx.lineTo(gx - 8, gy - 20);
        ctx.moveTo(gx, gy); ctx.lineTo(gx + 9, gy - 24);
        ctx.stroke();
      }
    } else {
      // kebun_organik: bright green vegetable beds
      ctx.fillStyle = '#22C55E';
      ctx.fillRect(-120, 920, LOGICAL_W + 240, 1120);
      // Raised soil beds
      for (let i = 0; i < 3; i++) {
        const bx = 90 + i * 320;
        ctx.fillStyle = '#78350F';
        drawRoundedRect(ctx, bx, 1020, 240, 240, 28);
        ctx.fill();
        ctx.fillStyle = '#16A34A';
        for (let c = 0; c < 4; c++) {
          ctx.beginPath();
          ctx.arc(bx + 55 + (c % 2) * 125, 1075 + Math.floor(c / 2) * 95, 36, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = '#D9F99D';
      ctx.fillRect(-120, 1295, LOGICAL_W + 240, 740);
      ctx.fillStyle = '#A3E635';
      ctx.fillRect(-120, 1295, LOGICAL_W + 240, 24);
    }
    return;
  }

  if (bg === 'kolam_bioflok') {
    ctx.fillStyle = '#22C55E';
    ctx.fillRect(-120, 820, LOGICAL_W + 240, 1220);
    drawVillageHut(ctx, 200, 800, 0.85);
    drawPalmTree(ctx, 940, 860, 1.0, t, 3);
    drawPalmTree(ctx, 85, 910, 0.9, t, 0);

    // Round blue biofloc tarpaulin pond
    ctx.fillStyle = '#1D4ED8';
    ctx.beginPath();
    ctx.ellipse(540, 1260, 420, 130, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1E40AF';
    ctx.fillRect(120, 1110, 840, 150);
    // Rim & bright water inside
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.ellipse(540, 1110, 420, 120, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#60A5FA';
    ctx.lineWidth = 14;
    ctx.stroke();

    // Animated ripples
    for (let r = 0; r < 3; r++) {
      const rp = ((t * 0.7 + r * 0.33) % 1);
      ctx.strokeStyle = `rgba(255,255,255,${(1 - rp) * 0.7})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(540 + (r - 1) * 140, 1110, 40 + rp * 120, 14 + rp * 38, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Jumping catfish silhouette
    const jp = Math.sin(t * 2.8);
    if (jp > 0) {
      ctx.save();
      ctx.translate(560, 1100 - jp * 95);
      ctx.rotate(-0.4 + jp * 0.2);
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.ellipse(0, 0, 36, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Front concrete ground
    ctx.fillStyle = '#D6D3D1';
    ctx.fillRect(-120, 1350, LOGICAL_W + 240, 680);
    return;
  }

  if (bg === 'pos_ronda') {
    // Distant city/village backdrop
    ctx.fillStyle = '#16A34A';
    ctx.fillRect(-120, 820, LOGICAL_W + 240, 260);
    drawPalmTree(ctx, 135, 860, 1.0, t, 4);
    drawPalmTree(ctx, 975, 860, 0.95, t, 5);

    // Asphalt road
    ctx.fillStyle = '#475569';
    ctx.fillRect(-120, 1180, LOGICAL_W + 240, 860);
    ctx.fillStyle = '#E2E8F0';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(i * 220 - 40, 1520, 120, 18);
    }

    // Pos Ronda RT 05 wooden gazebo
    ctx.save();
    ctx.translate(540, 960);
    // Raised floor
    ctx.fillStyle = '#92400E';
    ctx.fillRect(-280, 160, 560, 42);
    // Pillars
    ctx.fillStyle = '#78350F';
    ctx.fillRect(-245, -130, 32, 300);
    ctx.fillRect(213, -130, 32, 300);
    // Back rail
    ctx.fillStyle = '#B45309';
    ctx.fillRect(-230, 60, 460, 22);
    // Roof
    ctx.fillStyle = '#EA580C';
    ctx.strokeStyle = '#9A3412';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-340, -110);
    ctx.lineTo(0, -295);
    ctx.lineTo(340, -110);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Signboard
    ctx.fillStyle = '#14532D';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 6;
    drawRoundedRect(ctx, -200, -165, 400, 66, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FEF08A';
    ctx.font = `900 34px ${FONT_BLACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('POS RONDA RT 05', 0, -132);
    ctx.restore();
    return;
  }

  if (bg === 'halaman_jemur') {
    ctx.fillStyle = '#16A34A';
    ctx.fillRect(-120, 810, LOGICAL_W + 240, 220);
    drawVillageHut(ctx, 250, 830, 1.0);
    drawPalmTree(ctx, 940, 870, 1.0, t, 2);
    // Wooden fence
    ctx.fillStyle = '#B45309';
    ctx.fillRect(460, 845, 580, 16);
    for (let i = 0; i < 9; i++) {
      ctx.fillRect(475 + i * 68, 795, 22, 120);
    }
    // Concrete drying yard
    ctx.fillStyle = '#E5E7EB';
    ctx.fillRect(-120, 960, LOGICAL_W + 240, 1080);
    // Golden mound of rice grain (gabah)
    ctx.fillStyle = '#EAB308';
    ctx.strokeStyle = '#A16207';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(290, 1270);
    ctx.quadraticCurveTo(540, 1030, 790, 1270);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Subtle grain sparkles
    ctx.fillStyle = '#FEF08A';
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.arc(380 + (i * 23) % 320, 1150 + (i * 37) % 100, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (bg === 'dapur_nutrisi') {
    // Clean pastel bright studio kitchen
    ctx.fillStyle = '#FEF9C3';
    ctx.fillRect(-120, -120, LOGICAL_W + 240, 1380);
    // Tile pattern
    ctx.strokeStyle = 'rgba(217,119,6,0.12)';
    ctx.lineWidth = 3;
    for (let y = 100; y < 1100; y += 90) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(LOGICAL_W, y); ctx.stroke();
    }
    // Kitchen window showing sky
    ctx.fillStyle = '#38BDF8';
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 10;
    drawRoundedRect(ctx, 300, 310, 480, 340, 20);
    ctx.fill(); ctx.stroke();
    // Countertop
    ctx.fillStyle = '#15803D';
    ctx.fillRect(-120, 1080, LOGICAL_W + 240, 240);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(-120, 1055, LOGICAL_W + 240, 40);
    // Warm wooden floor
    ctx.fillStyle = '#D97706';
    ctx.fillRect(-120, 1320, LOGICAL_W + 240, 720);
    // Stylized broccoli & fruit silhouette on counter
    ctx.fillStyle = '#22C55E';
    ctx.beginPath();
    ctx.arc(540, 995, 42, 0, Math.PI * 2);
    ctx.arc(505, 1015, 28, 0, Math.PI * 2);
    ctx.arc(575, 1015, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#86EFAC';
    ctx.fillRect(525, 1020, 30, 38);
    return;
  }

  if (bg === 'warung_umkm') {
    // Distant hills & foliage behind the warung
    ctx.fillStyle = '#15803D';
    ctx.beginPath();
    ctx.moveTo(-120, 860);
    ctx.quadraticCurveTo(220, 740, 560, 845);
    ctx.quadraticCurveTo(900, 750, 1220, 855);
    ctx.lineTo(1220, 1260);
    ctx.lineTo(-120, 1260);
    ctx.closePath();
    ctx.fill();

    // Grass strip
    ctx.fillStyle = '#10B981';
    ctx.fillRect(-120, 860, LOGICAL_W + 240, 380);
    drawPalmTree(ctx, 110, 910, 0.85, t, 2);
    drawPalmTree(ctx, 985, 920, 0.82, t, 5);

    // Warung stall with depth & products
    ctx.save();
    ctx.translate(540, 820);
    // Stall drop shadow on ground
    ctx.fillStyle = 'rgba(15,23,42,0.18)';
    ctx.beginPath();
    ctx.ellipse(0, 405, 390, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Main wall with warm gradient
    const wallGrad = ctx.createLinearGradient(0, -140, 0, 260);
    wallGrad.addColorStop(0, '#FFFBEB');
    wallGrad.addColorStop(1, '#FDE68A');
    ctx.fillStyle = wallGrad;
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 6;
    drawRoundedRect(ctx, -350, -140, 700, 460, 12);
    ctx.fill();
    ctx.stroke();

    // Interior shelves & jars/bottles
    ctx.fillStyle = '#78350F';
    ctx.fillRect(-300, -10, 600, 16);
    ctx.fillRect(-300, 95, 600, 16);
    const jarColors = ['#EF4444', '#3B82F6', '#22C55E', '#F97316', '#A855F7', '#06B6D4', '#EAB308'];
    for (let i = 0; i < 7; i++) {
      const jx = -255 + i * 82;
      // Top shelf jars
      ctx.fillStyle = jarColors[i % jarColors.length];
      drawRoundedRect(ctx, jx, -62, 42, 52, 8);
      ctx.fill();
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(jx + 4, -70, 34, 10);
      // Lower shelf coffee cups / boxes
      ctx.fillStyle = i % 2 === 0 ? '#78350F' : '#F59E0B';
      drawRoundedRect(ctx, jx + 4, 48, 36, 47, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(jx + 8, 60, 28, 12);
    }

    // Hanging sachet row just below scalloped awning
    for (let i = 0; i < 9; i++) {
      const sx = -290 + i * 70;
      const sway = Math.sin(t * 2 + i * 0.6) * 2.5;
      ctx.fillStyle = i % 2 === 0 ? '#DC2626' : '#D97706';
      drawRoundedRect(ctx, sx + sway, -86, 28, 38, 4);
      ctx.fill();
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(sx + 4 + sway, -76, 20, 10);
    }

    // Striped awning with shadow & scalloped bottom edge
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(-372, -124, 744, 16);
    for (let i = 0; i < 8; i++) {
      const ax = -380 + i * 95;
      ctx.fillStyle = i % 2 === 0 ? '#DC2626' : '#FFFFFF';
      ctx.fillRect(ax, -210, 95, 82);
      ctx.beginPath();
      ctx.arc(ax + 47.5, -128, 47.5, 0, Math.PI);
      ctx.fill();
    }

    // Sign board with border & highlight
    ctx.fillStyle = '#1E3A8A';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 5;
    drawRoundedRect(ctx, -235, -296, 470, 76, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FACC15';
    ctx.font = `900 36px ${FONT_BLACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WARUNG MAJU JAYA', 0, -258);

    // Wooden counter with top lip & vertical slats
    const counterGrad = ctx.createLinearGradient(0, 195, 0, 325);
    counterGrad.addColorStop(0, '#D97706');
    counterGrad.addColorStop(1, '#78350F');
    ctx.fillStyle = counterGrad;
    ctx.fillRect(-356, 200, 712, 125);
    ctx.fillStyle = '#FDE68A';
    ctx.fillRect(-364, 190, 728, 18);
    ctx.strokeStyle = 'rgba(69,26,3,0.35)';
    ctx.lineWidth = 4;
    for (let s = -300; s <= 300; s += 60) {
      ctx.beginPath();
      ctx.moveTo(s, 210);
      ctx.lineTo(s, 322);
      ctx.stroke();
    }

    // Two small coffee cups resting on counter
    for (const cupX of [-120, 110]) {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, cupX, 152, 34, 38, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#92400E';
      ctx.fillRect(cupX + 4, 164, 26, 14);
    }
    ctx.restore();

    // Sidewalk curb + textured paving tiles (fills bottom third cleanly)
    const paveGrad = ctx.createLinearGradient(0, 1220, 0, 1920);
    paveGrad.addColorStop(0, '#E2E8F0');
    paveGrad.addColorStop(0.45, '#CBD5E1');
    paveGrad.addColorStop(1, '#94A3B8');
    ctx.fillStyle = paveGrad;
    ctx.fillRect(-120, 1220, LOGICAL_W + 240, 820);

    // Curb edge
    ctx.fillStyle = '#64748B';
    ctx.fillRect(-120, 1214, LOGICAL_W + 240, 18);
    ctx.fillStyle = '#F8FAFC';
    for (let k = -80; k < LOGICAL_W + 120; k += 160) {
      ctx.fillRect(k, 1214, 80, 18);
    }

    // Perspective paving lines
    ctx.strokeStyle = 'rgba(71,85,105,0.22)';
    ctx.lineWidth = 3;
    for (let row = 0; row < 6; row++) {
      const py = 1280 + row * 115;
      ctx.beginPath();
      ctx.moveTo(-120, py);
      ctx.lineTo(LOGICAL_W + 120, py);
      ctx.stroke();
      const offset = (row % 2) * 90;
      for (let px = -90 + offset; px < LOGICAL_W + 120; px += 180) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + (px - 540) * 0.08, py + 115);
        ctx.stroke();
      }
    }

    // Subtle foreground greenery accents on far edges
    ctx.fillStyle = '#15803D';
    ctx.beginPath();
    ctx.arc(40, 1880, 110, 0, Math.PI * 2);
    ctx.arc(1050, 1890, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22C55E';
    ctx.beginPath();
    ctx.arc(85, 1910, 75, 0, Math.PI * 2);
    ctx.arc(990, 1920, 80, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // lab_sains
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(-120, -120, LOGICAL_W + 240, 1340);
  // Subtle blueprint grid
  ctx.strokeStyle = 'rgba(56,189,248,0.16)';
  ctx.lineWidth = 2;
  for (let x = 0; x < LOGICAL_W; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 1220); ctx.stroke();
  }
  for (let y = 0; y < 1220; y += 64) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(LOGICAL_W, y); ctx.stroke();
  }
  // Glowing cyan desk
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(-120, 1180, LOGICAL_W + 240, 860);
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(-120, 1170, LOGICAL_W + 240, 14);
  // Animated bubbling beaker
  ctx.fillStyle = 'rgba(56,189,248,0.35)';
  ctx.strokeStyle = '#BAE6FD';
  ctx.lineWidth = 6;
  drawRoundedRect(ctx, 480, 960, 120, 190, 20);
  ctx.fill(); ctx.stroke();
  for (let b = 0; b < 5; b++) {
    const bp = (t * 0.9 + b * 0.2) % 1;
    ctx.fillStyle = '#7DD3FC';
    ctx.beginPath();
    ctx.arc(510 + (b * 19) % 60, 1130 - bp * 150, 8 + (b % 3) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCharacter(
  ctx: any,
  ch: SceneCharacter,
  x: number,
  groundY: number,
  scale: number,
  t: number,
  voiceEnergy: number,
  idx: number
): void {
  const isSpeaking = ch.speaking && voiceEnergy > 0.08;
  const breath = Math.sin(t * 2.8 + idx * 1.4) * 5;
  const talkBounce = isSpeaking ? Math.abs(Math.sin(t * 14)) * 10 * voiceEnergy : 0;
  const jumpOffset = ch.pose === 'melompat' ? Math.abs(Math.sin(t * 5.2 + idx)) * 65 : 0;
  const baseY = groundY - jumpOffset;

  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(scale, scale);

  // Ground contact shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  const shadowScale = clamp(1 - jumpOffset / 180, 0.5, 1);
  ctx.beginPath();
  ctx.ellipse(0, jumpOffset + 6, 72 * shadowScale, 19 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, -talkBounce);

  // Stick legs (classic NutriToon style!)
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const legSpread = ch.pose === 'melompat' ? 38 : 26;
  const legKick = ch.pose === 'melompat' ? -18 : 0;
  ctx.beginPath();
  ctx.moveTo(-22, -135);
  ctx.lineTo(-legSpread, -62 + legKick);
  ctx.lineTo(-legSpread - 10, 0 + legKick);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(22, -135);
  ctx.lineTo(legSpread, -62 + legKick);
  ctx.lineTo(legSpread + 10, 0 + legKick);
  ctx.stroke();

  // Simple rounded shoes / sandals
  ctx.fillStyle = '#374151';
  ctx.beginPath();
  ctx.ellipse(-legSpread - 16, 4 + legKick, 22, 11, 0, 0, Math.PI * 2);
  ctx.ellipse(legSpread + 16, 4 + legKick, 22, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Torso (rounded pill/capsule)
  const torsoY = -285 + breath;
  ctx.save();
  ctx.fillStyle = ch.bodyColor || '#2563EB';
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 8;
  drawRoundedRect(ctx, -56, torsoY, 112, 165, 42);
  ctx.fill();
  ctx.stroke();

  // Outfit details
  if (ch.outfit === 'petani') {
    // Overalls straps & pocket
    ctx.fillStyle = '#1D4ED8';
    drawRoundedRect(ctx, -52, torsoY + 66, 104, 96, 30);
    ctx.fill();
    ctx.fillRect(-34, torsoY + 4, 18, 68);
    ctx.fillRect(16, torsoY + 4, 18, 68);
    ctx.fillStyle = '#FACC15';
    ctx.beginPath(); ctx.arc(-25, torsoY + 68, 6, 0, Math.PI * 2); ctx.arc(25, torsoY + 68, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1E3A8A';
    ctx.lineWidth = 4;
    ctx.strokeRect(-22, torsoY + 92, 44, 34);
  } else if (ch.outfit === 'sarung') {
    // Checkered Indonesian sarung waist
    ctx.save();
    drawRoundedRect(ctx, -52, torsoY + 86, 104, 76, 28);
    ctx.clip();
    ctx.fillStyle = '#15803D';
    ctx.fillRect(-56, torsoY + 86, 112, 82);
    ctx.fillStyle = '#FACC15';
    ctx.globalAlpha = 0.45;
    for (let i = -50; i < 60; i += 24) {
      ctx.fillRect(i, torsoY + 86, 8, 82);
    }
    ctx.fillStyle = '#14532D';
    ctx.fillRect(-56, torsoY + 114, 112, 10);
    ctx.fillRect(-56, torsoY + 138, 112, 10);
    ctx.restore();
    // Shirt buttons
    ctx.fillStyle = '#FFFFFF';
    for (let b = 0; b < 3; b++) {
      ctx.beginPath(); ctx.arc(0, torsoY + 26 + b * 22, 4, 0, Math.PI * 2); ctx.fill();
    }
  } else if (ch.outfit === 'apron') {
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, -38, torsoY + 24, 76, 134, 18);
    ctx.fill();
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 4;
    ctx.stroke();
  } else if (ch.outfit === 'jas') {
    // Lab coat / blazer lapels
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-28, torsoY); ctx.lineTo(0, torsoY + 82); ctx.lineTo(28, torsoY); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.moveTo(-7, torsoY + 16); ctx.lineTo(7, torsoY + 16); ctx.lineTo(10, torsoY + 62); ctx.lineTo(0, torsoY + 74); ctx.lineTo(-10, torsoY + 62); ctx.closePath(); ctx.fill();
  } else if (ch.outfit === 'kemeja') {
    // Crisp button-up shirt with collar, buttons, and chest pocket
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-26, torsoY + 2);
    ctx.lineTo(-8, torsoY + 34);
    ctx.lineTo(0, torsoY + 18);
    ctx.lineTo(8, torsoY + 34);
    ctx.lineTo(26, torsoY + 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(17,24,39,0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, torsoY + 22);
    ctx.lineTo(0, torsoY + 152);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    for (let b = 0; b < 4; b++) {
      ctx.beginPath();
      ctx.arc(0, torsoY + 42 + b * 28, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(17,24,39,0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, torsoY + 56, 26, 24);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(20, torsoY + 46, 5, 14);
  } else {
    // kaos: crew-neck collar + sporty chest stripe so torso never looks flat
    ctx.fillStyle = 'rgba(255,255,255,0.24)';
    ctx.fillRect(-52, torsoY + 58, 104, 22);
    ctx.fillStyle = 'rgba(15,23,42,0.16)';
    ctx.fillRect(-52, torsoY + 80, 104, 8);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, torsoY + 4, 24, 0.15, Math.PI - 0.15);
    ctx.stroke();
  }
  ctx.restore();

  // Stick Arms based on Pose
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  const armWave = Math.sin(t * 4.5 + idx) * 14;
  const dir = ch.side === 'right' ? -1 : 1;

  // Back arm
  ctx.beginPath();
  if (ch.pose === 'angkat_tangan' || ch.pose === 'melompat') {
    ctx.moveTo(-48, torsoY + 34);
    ctx.lineTo(-92, torsoY - 26 + armWave);
    ctx.lineTo(-104, torsoY - 96 + armWave);
  } else {
    ctx.moveTo(-48, torsoY + 34);
    ctx.lineTo(-82, torsoY + 95);
    ctx.lineTo(-76, torsoY + 148 + armWave * 0.3);
  }
  ctx.stroke();

  // Front expressive arm
  ctx.beginPath();
  if (ch.pose === 'menunjuk') {
    ctx.moveTo(48, torsoY + 34);
    ctx.lineTo(102 * dir, torsoY + 16);
    ctx.lineTo(148 * dir, torsoY - 12 + armWave * 0.3);
  } else if (ch.pose === 'menabur') {
    const scoop = Math.sin(t * 6.5) * 28;
    ctx.moveTo(48, torsoY + 34);
    ctx.lineTo(106 * dir, torsoY + 24 + scoop);
    ctx.lineTo(142 * dir, torsoY + 50 + scoop);
  } else if (ch.pose === 'pegang_hp') {
    ctx.moveTo(48, torsoY + 34);
    ctx.lineTo(86 * dir, torsoY + 68);
    ctx.lineTo(66 * dir, torsoY + 20);
  } else if (ch.pose === 'angkat_tangan' || ch.pose === 'melompat') {
    ctx.moveTo(48, torsoY + 34);
    ctx.lineTo(94, torsoY - 24 - armWave);
    ctx.lineTo(106, torsoY - 96 - armWave);
  } else {
    ctx.moveTo(48, torsoY + 34);
    ctx.lineTo(82, torsoY + 95);
    ctx.lineTo(76, torsoY + 148 - armWave * 0.3);
  }
  ctx.stroke();

  // Phone prop in hand
  if (ch.pose === 'pegang_hp') {
    ctx.save();
    ctx.translate(64 * dir, torsoY + 4);
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, -15, -24, 30, 48, 6);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // White round hand mittens on expressive poses
  ctx.fillStyle = '#FFFDF7';
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 5;
  if (ch.pose === 'menunjuk') {
    ctx.beginPath(); ctx.arc(148 * dir, torsoY - 12 + armWave * 0.3, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(-76, torsoY + 148 + armWave * 0.3, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (ch.pose === 'menabur') {
    const scoop = Math.sin(t * 6.5) * 28;
    ctx.beginPath(); ctx.arc(142 * dir, torsoY + 50 + scoop, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(-76, torsoY + 148 + armWave * 0.3, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (ch.pose === 'angkat_tangan' || ch.pose === 'melompat') {
    ctx.beginPath(); ctx.arc(-104, torsoY - 96 + armWave, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(106, torsoY - 96 - armWave, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (ch.pose !== 'pegang_hp') {
    ctx.beginPath(); ctx.arc(-76, torsoY + 148 + armWave * 0.3, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(76, torsoY + 148 - armWave * 0.3, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // Head (Signature oversized white pill/round cartoon head with bold black outline!)
  const headShake = ch.pose === 'menggeleng' ? Math.sin(t * 14) * 14 : 0;
  const headTilt = isSpeaking ? Math.sin(t * 8) * 0.05 : Math.sin(t * 1.5 + idx) * 0.02;
  const headY = torsoY - 82;

  ctx.save();
  ctx.translate(headShake, headY);
  ctx.rotate(headTilt);

  // Varied hair silhouette for characters without full hats
  if (ch.hat === 'none' || ch.hat === 'kacamata') {
    const hairSeed = (ch.name || '').split('').reduce((acc, c) => acc + c.charCodeAt(0), idx * 17);
    const hairColors = ['#1E293B', '#451A03', '#312E81', '#0F172A', '#7C2D12'];
    const hairColor = hairColors[hairSeed % hairColors.length];
    const hairStyle = hairSeed % 3;
    ctx.fillStyle = hairColor;
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 6;
    if (hairStyle === 0) {
      // Spiky energetic hair
      ctx.beginPath();
      ctx.moveTo(-74, -26);
      ctx.quadraticCurveTo(-82, -88, -32, -96);
      ctx.lineTo(-14, -114);
      ctx.lineTo(10, -96);
      ctx.lineTo(38, -112);
      ctx.lineTo(54, -84);
      ctx.quadraticCurveTo(86, -64, 74, -24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (hairStyle === 1) {
      // Neat side-part hair
      ctx.beginPath();
      ctx.arc(0, -18, 84, Math.PI * 1.05, Math.PI * 1.95);
      ctx.quadraticCurveTo(22, -52, -24, -46);
      ctx.quadraticCurveTo(-58, -42, -82, -28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Curly rounded puffs
      ctx.beginPath();
      ctx.arc(-44, -68, 30, 0, Math.PI * 2);
      ctx.arc(0, -82, 34, 0, Math.PI * 2);
      ctx.arc(46, -66, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Head shape
  ctx.fillStyle = '#FFFDF7';
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.ellipse(0, 0, 86, 82, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Subtle 3D shading crescent
  ctx.fillStyle = 'rgba(203,213,225,0.4)';
  ctx.beginPath();
  ctx.arc(0, 8, 72, 0.2, Math.PI - 0.2);
  ctx.fill();

  // Cheek blush for happy/proud
  if (ch.expression === 'senang' || ch.expression === 'bangga') {
    ctx.fillStyle = 'rgba(251,113,133,0.45)';
    ctx.beginPath();
    ctx.ellipse(-44, 18, 16, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(44, 18, 16, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Blinking logic
  const blinkPhase = (t + idx * 1.7) % 3.8;
  const isBlinking = blinkPhase > 3.64;

  // Eyes & Eyebrows
  const eyeOffsetX = ch.side === 'left' ? 12 : ch.side === 'right' ? -12 : 0;
  ctx.fillStyle = '#111827';
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';

  [-28, 28].forEach((exBase, eIdx) => {
    const ex = exBase + eyeOffsetX;
    if (isBlinking && ch.expression !== 'kaget') {
      ctx.beginPath();
      ctx.moveTo(ex - 11, -8);
      ctx.lineTo(ex + 11, -8);
      ctx.stroke();
    } else if (ch.expression === 'senang') {
      ctx.beginPath();
      ctx.arc(ex, -4, 11, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else if (ch.expression === 'kaget') {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex, -10, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(ex, -10, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (ch.expression === 'curiga') {
      ctx.beginPath();
      ctx.ellipse(ex, -8, 10, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.ellipse(ex, -8, 8.5, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      // White sparkle
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex - 2, -12, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111827';
    }

    // Eyebrows
    ctx.beginPath();
    if (ch.expression === 'marah') {
      ctx.moveTo(ex - 14, eIdx === 0 ? -34 : -24);
      ctx.lineTo(ex + 14, eIdx === 0 ? -24 : -34);
    } else if (ch.expression === 'kaget') {
      ctx.moveTo(ex - 13, -38);
      ctx.quadraticCurveTo(ex, -48, ex + 13, -38);
    } else if (ch.expression === 'bingung' || ch.expression === 'curiga') {
      const yShift = eIdx === 0 ? -32 : -24;
      ctx.moveTo(ex - 12, yShift);
      ctx.lineTo(ex + 12, eIdx === 0 ? -26 : -34);
    } else {
      ctx.moveTo(ex - 11, -30);
      ctx.lineTo(ex + 11, -32);
    }
    ctx.stroke();
  });

  // Glasses option
  if (ch.hat === 'kacamata') {
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 5;
    ctx.strokeRect(-48 + eyeOffsetX, -24, 38, 28);
    ctx.strokeRect(10 + eyeOffsetX, -24, 38, 28);
    ctx.beginPath();
    ctx.moveTo(-10 + eyeOffsetX, -12);
    ctx.lineTo(10 + eyeOffsetX, -12);
    ctx.stroke();
  }

  // Mouth with real-time speaking lip sync
  const mx = eyeOffsetX;
  const my = 28;
  if (isSpeaking) {
    const openH = 10 + clamp(voiceEnergy, 0, 1) * 18 * (0.65 + 0.35 * Math.sin(t * 22));
    ctx.fillStyle = '#991B1B';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(mx, my, 18, openH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Little tongue
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.ellipse(mx, my + openH * 0.4, 10, openH * 0.4, 0, 0, Math.PI);
    ctx.fill();
  } else if (ch.expression === 'kaget') {
    ctx.fillStyle = '#991B1B';
    ctx.beginPath();
    ctx.ellipse(mx, my + 2, 13, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (ch.expression === 'senang' || ch.expression === 'bangga') {
    ctx.beginPath();
    ctx.arc(mx, my - 6, 20, 0.15, Math.PI - 0.15);
    ctx.stroke();
  } else if (ch.expression === 'marah') {
    ctx.beginPath();
    ctx.arc(mx, my + 16, 16, Math.PI + 0.25, Math.PI * 2 - 0.25);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(mx - 16, my);
    ctx.quadraticCurveTo(mx, my + 8, mx + 16, my);
    ctx.stroke();
  }

  // Indonesian Signature Hats!
  if (ch.hat === 'caping') {
    // Chin strap gently hugging below the chin (never crossing mouth/eyes)
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-72, -32);
    ctx.quadraticCurveTo(-86, 56, -42, 74);
    ctx.quadraticCurveTo(0, 90, 42, 74);
    ctx.quadraticCurveTo(86, 56, 72, -32);
    ctx.stroke();
    // Conical woven straw hat
    const hatGrad = ctx.createLinearGradient(-120, -110, 120, -30);
    hatGrad.addColorStop(0, '#FDE047');
    hatGrad.addColorStop(0.55, '#EAB308');
    hatGrad.addColorStop(1, '#CA8A04');
    ctx.fillStyle = hatGrad;
    ctx.strokeStyle = '#713F12';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-132, -46);
    ctx.quadraticCurveTo(0, -158, 132, -46);
    ctx.quadraticCurveTo(0, -24, -132, -46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Woven stripes
    ctx.strokeStyle = 'rgba(113,63,18,0.35)';
    ctx.lineWidth = 3;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(0, -108);
      ctx.lineTo(i * 36, -40);
      ctx.stroke();
    }
  } else if (ch.hat === 'peci') {
    // Classic black Indonesian peci
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-72, -44);
    ctx.lineTo(-64, -106);
    ctx.quadraticCurveTo(0, -118, 64, -106);
    ctx.lineTo(72, -44);
    ctx.quadraticCurveTo(0, -30, -72, -44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Gold trim accent
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-66, -54);
    ctx.quadraticCurveTo(0, -42, 66, -54);
    ctx.stroke();
  } else if (ch.hat === 'bandana') {
    ctx.fillStyle = '#DC2626';
    ctx.strokeStyle = '#7F1D1D';
    ctx.lineWidth = 5;
    drawRoundedRect(ctx, -84, -68, 168, 28, 10);
    ctx.fill();
    ctx.stroke();
  } else if (ch.hat === 'koki') {
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(-36, -102, 34, 0, Math.PI * 2);
    ctx.arc(0, -118, 40, 0, Math.PI * 2);
    ctx.arc(36, -102, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-62, -96, 124, 42);
    ctx.strokeRect(-62, -96, 124, 42);
  }

  ctx.restore(); // end head
  ctx.restore(); // end character
}

function drawProp(ctx: any, prop: PropId, t: number): void {
  if (prop === 'none') return;
  const bob = Math.sin(t * 3.4) * 14;
  ctx.save();

  if (prop === 'ember_ikan') {
    ctx.translate(775, 1300);
    // Bucket resting cleanly beside the farmer on the bund
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 56, 58, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#EF4444';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-58, -50);
    ctx.lineTo(58, -50);
    ctx.lineTo(46, 55);
    ctx.lineTo(-46, 55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Water rim inside bucket
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.ellipse(0, -50, 56, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Splashing fish flying out
    for (let i = 0; i < 3; i++) {
      const fp = (t * 1.4 + i * 0.35) % 1;
      const fx = Math.sin(fp * Math.PI) * (i === 0 ? -170 : i === 1 ? 85 : -70);
      const fy = -70 - Math.sin(fp * Math.PI) * 185;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate((fp - 0.5) * 1.6);
      ctx.fillStyle = i % 2 === 0 ? '#FB923C' : '#FACC15';
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 28, 13, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  } else if (prop === 'koin_rp') {
    for (let i = 0; i < 5; i++) {
      const cp = (t * 0.65 + i * 0.2) % 1;
      const spread = (i - 2) * 58;
      const cx = 540 + spread + Math.sin(t * 2.4 + i) * 14;
      const cy = 795 - cp * 210;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalAlpha = Math.max(0.25, 1 - Math.abs(cp - 0.5) * 1.5);
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#A16207';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Subtle top-left glint highlight
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(-10, -12, 10, 5, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#713F12';
      ctx.font = `900 26px ${FONT_BLACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Rp', 0, 2);
      ctx.restore();
    }
  } else if (prop === 'bibit_padi') {
    ctx.translate(540, 1180 + bob * 0.4);
    for (let i = -2; i <= 2; i++) {
      ctx.strokeStyle = '#16A34A';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(i * 12, 40);
      ctx.quadraticCurveTo(i * 28, -20, i * 44, -75);
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(i * 44, -75, 11, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (prop === 'centang_hijau' || prop === 'silang_merah') {
    ctx.translate(540, 650 + bob);
    const s = 1 + Math.sin(t * 5) * 0.06;
    ctx.scale(s, s);
    ctx.fillStyle = prop === 'centang_hijau' ? '#16A34A' : '#DC2626';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (prop === 'centang_hijau') {
      ctx.beginPath(); ctx.moveTo(-30, 4); ctx.lineTo(-6, 30); ctx.lineTo(36, -24); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(-28, -28); ctx.lineTo(28, 28); ctx.moveTo(28, -28); ctx.lineTo(-28, 28); ctx.stroke();
    }
  } else if (prop === 'tanda_tanya') {
    ctx.translate(540, 620 + bob);
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 14;
    ctx.font = `900 180px ${FONT_BLACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText('?', 0, 0);
    ctx.fillText('?', 0, 0);
  } else if (prop === 'lampu_ide') {
    ctx.translate(540, 610 + bob);
    ctx.fillStyle = 'rgba(250,204,21,0.3)';
    ctx.beginPath(); ctx.arc(0, 0, 105, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(0, -10, 56, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#64748B';
    drawRoundedRect(ctx, -26, 38, 52, 34, 8);
    ctx.fill(); ctx.stroke();
  } else if (prop === 'vitamin') {
    ctx.translate(540, 660 + bob);
    ctx.rotate(Math.sin(t * 2.5) * 0.14);
    ctx.fillStyle = '#22C55E';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 8;
    drawRoundedRect(ctx, -82, -38, 164, 76, 38);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#FACC15';
    drawRoundedRect(ctx, 0, -34, 78, 68, 34);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 40px ${FONT_BLACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VIT+', 0, 2);
  } else if (prop === 'grafik_naik') {
    ctx.translate(540, 680);
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.strokeStyle = '#22C55E';
    ctx.lineWidth = 8;
    drawRoundedRect(ctx, -180, -120, 360, 240, 28);
    ctx.fill(); ctx.stroke();
    const bars = [0.35, 0.55, 0.78, 1.0];
    bars.forEach((h, i) => {
      const anim = clamp((t % 3) * 0.9, 0.2, 1);
      const bh = 160 * h * anim;
      ctx.fillStyle = i === 3 ? '#FACC15' : '#22C55E';
      drawRoundedRect(ctx, -135 + i * 74, 82 - bh, 50, bh, 8);
      ctx.fill();
    });
  } else if (prop === 'papan_info') {
    ctx.translate(540, 650 + bob * 0.5);
    ctx.fillStyle = '#14532D';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 10;
    drawRoundedRect(ctx, -210, -82, 420, 164, 24);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 44px ${FONT_BLACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TIPS PRAKTIS!', 0, 0);
  }

  ctx.restore();
}

function drawHighlightPill(ctx: any, text: string, localTime: number): void {
  const enter = easeOutBack(clamp(localTime / 0.35, 0, 1));
  ctx.save();
  ctx.translate(540, 420);
  ctx.scale(enter, enter);
  ctx.font = `900 42px ${FONT_BLACK}`;
  const metrics = ctx.measureText(text);
  const pw = clamp(metrics.width + 76, 280, 920);
  ctx.fillStyle = '#FACC15';
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 9;
  drawRoundedRect(ctx, -pw / 2, -46, pw, 92, 46);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 2);
  ctx.restore();
}

function drawHookBanner(ctx: any, hookText: string, globalTime: number, isThumbnail: boolean): void {
  if (!hookText) return;
  if (!isThumbnail && globalTime > 3.8) return;
  const fadeOut = !isThumbnail && globalTime > 3.1 ? clamp(1 - (globalTime - 3.1) / 0.7, 0, 1) : 1;
  const pop = isThumbnail ? 1 : easeOutBack(clamp(globalTime / 0.35, 0, 1));

  ctx.save();
  ctx.globalAlpha = fadeOut;
  ctx.translate(540, isThumbnail ? 400 : 340);
  ctx.scale(pop, pop);

  // Word wrap hook text to max 2-3 lines
  ctx.font = `900 ${isThumbnail ? 64 : 52}px ${FONT_BLACK}`;
  const words = hookText.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 860 && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);

  const lineH = isThumbnail ? 78 : 64;
  const boxH = lines.length * lineH + 46;

  ctx.fillStyle = 'rgba(15,23,42,0.88)';
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 9;
  drawRoundedRect(ctx, -470, -boxH / 2, 940, boxH, 32);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((ln, i) => {
    const ly = -boxH / 2 + 23 + lineH * i + lineH / 2;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.strokeText(ln, 0, ly);
    ctx.fillStyle = i === 0 ? '#FEF08A' : '#FFFFFF';
    ctx.fillText(ln, 0, ly);
  });

  ctx.restore();
}

function drawSubtitle(ctx: any, sub: SubtitleChunk, globalTime: number): void {
  const local = Math.max(0, globalTime - sub.startSec);
  const chunkDur = Math.max(0.25, sub.endSec - sub.startSec);
  const progress = clamp(local / chunkDur, 0, 0.999);
  const pop = local < 0.12 ? lerp(0.86, 1.07, local / 0.12) : local < 0.2 ? lerp(1.07, 1.0, (local - 0.12) / 0.08) : 1.0;

  ctx.save();
  // Safe-zone sweet spot: clearly above TikTok/Shorts bottom captions & description UI
  ctx.translate(540, 1275);
  ctx.scale(pop, pop);

  ctx.font = `900 72px ${FONT_BLACK}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const words = sub.text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    ctx.restore();
    return;
  }
  const activeIdx = Math.min(words.length - 1, Math.floor(progress * words.length));
  const spaceW = ctx.measureText(' ').width + 6;
  const widths = words.map((w) => ctx.measureText(w).width);
  const totalW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, words.length - 1);

  // Subtle dark readable backdrop pill behind the active karaoke word
  let x = -totalW / 2;
  words.forEach((_w, i) => {
    if (i === activeIdx) {
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 5;
      drawRoundedRect(ctx, x - 16, -46, widths[i] + 32, 92, 22);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    x += widths[i] + spaceW;
  });

  // Drop shadow pass
  x = -totalW / 2;
  words.forEach((w, i) => {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(w, x + 4, 8);
    x += widths[i] + spaceW;
  });

  // Outline + vibrant active-word karaoke highlight pass
  x = -totalW / 2;
  words.forEach((w, i) => {
    const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
    const isEmph =
      sub.emphasisWord && clean === sub.emphasisWord.toLowerCase().replace(/[^a-z0-9]/g, '');
    const isActive = i === activeIdx;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 17;
    ctx.strokeText(w, x, 0);
    ctx.fillStyle = isActive ? '#FFE44D' : isEmph ? '#4ADE80' : '#FFFFFF';
    ctx.fillText(w, x, 0);
    x += widths[i] + spaceW;
  });

  ctx.restore();
}

function drawReactionBubble(
  ctx: any,
  expr: SceneCharacter['expression'],
  x: number,
  y: number,
  t: number
): void {
  if (expr === 'normal') return;
  const bob = Math.sin(t * 6.5) * 8;
  ctx.save();
  ctx.translate(x, y + bob);

  if (expr === 'kaget') {
    ctx.fillStyle = '#FEF08A';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#DC2626';
    ctx.font = `900 36px ${FONT_BLACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!?', 0, 2);
  } else if (expr === 'bingung' || expr === 'curiga') {
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0284C7';
    ctx.font = `900 38px ${FONT_BLACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 2);
  } else if (expr === 'marah') {
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-10, -10, 12, 0, Math.PI * 0.65);
    ctx.moveTo(22, -10);
    ctx.arc(10, -10, 12, Math.PI * 0.35, Math.PI);
    ctx.moveTo(-10, 22);
    ctx.arc(-10, 10, 12, Math.PI * 1.35, Math.PI * 2);
    ctx.moveTo(22, 10);
    ctx.arc(10, 10, 12, Math.PI, Math.PI * 1.65);
    ctx.stroke();
  } else if (expr === 'bangga' || expr === 'senang') {
    // Twinkling golden sparkle
    const s = 0.85 + Math.sin(t * 8) * 0.18;
    ctx.scale(s, s);
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? 24 : 9;
      const a = (i * Math.PI) / 4;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawProgressBar(ctx: any, globalTime: number, totalDuration: number): void {
  if (!totalDuration || totalDuration <= 0) return;
  const pct = clamp(globalTime / totalDuration, 0, 1);
  ctx.save();
  ctx.fillStyle = 'rgba(15,23,42,0.45)';
  drawRoundedRect(ctx, 28, 22, LOGICAL_W - 56, 16, 8);
  ctx.fill();
  const fillW = Math.max(16, (LOGICAL_W - 56) * pct);
  const g = ctx.createLinearGradient(28, 0, LOGICAL_W - 28, 0);
  g.addColorStop(0, '#10B981');
  g.addColorStop(0.55, '#34D399');
  g.addColorStop(1, '#FACC15');
  ctx.fillStyle = g;
  drawRoundedRect(ctx, 28, 22, fillW, 16, 8);
  ctx.fill();
  ctx.restore();
}

function drawStepCounterBadge(ctx: any, sceneIndex: number, totalScenes: number): void {
  if (!totalScenes || totalScenes <= 1) return;
  const label = `BAGIAN ${sceneIndex + 1}/${totalScenes}`;
  ctx.save();
  ctx.font = `900 26px ${FONT_BLACK}`;
  const w = ctx.measureText(label).width + 36;
  const x = LOGICAL_W - 44 - w;
  ctx.fillStyle = 'rgba(15,23,42,0.72)';
  ctx.strokeStyle = 'rgba(250,204,21,0.75)';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, x, 118, w, 52, 26);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FEF08A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, 144);
  ctx.restore();
}

function drawMidLikeNudge(ctx: any, localTime: number): void {
  if (localTime > 3.2) return;
  const enter = easeOutBack(clamp(localTime / 0.35, 0, 1));
  const fade = localTime > 2.6 ? clamp(1 - (localTime - 2.6) / 0.6, 0, 1) : 1;
  const pulse = 1 + Math.sin(localTime * 8) * 0.04;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(540, 232);
  ctx.scale(enter * pulse, enter * pulse);

  ctx.fillStyle = 'rgba(225, 29, 72, 0.94)';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 6;
  drawRoundedRect(ctx, -290, -34, 580, 68, 34);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 29px ${FONT_BLACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TAP LIKE KALAU BARU TAHU!', 0, 2);
  ctx.restore();
}

function drawEndingCtaOverlay(ctx: any, localTime: number): void {
  const enter = easeOutBack(clamp(localTime / 0.45, 0, 1));
  const pulse = 1 + Math.sin(localTime * 7) * 0.04;
  ctx.save();
  ctx.translate(540, 295);
  ctx.scale(enter * pulse, enter * pulse);

  ctx.fillStyle = 'rgba(15,23,42,0.94)';
  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = 9;
  drawRoundedRect(ctx, -435, -104, 870, 208, 36);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 42px ${FONT_BLACK}`;
  ctx.fillStyle = '#FEF08A';
  ctx.fillText('SUKA CERITA INI? IKUTI BESOK!', 0, -40);

  ctx.fillStyle = '#EF4444';
  drawRoundedRect(ctx, -400, 10, 800, 70, 35);
  ctx.fill();
  ctx.font = `900 28px ${FONT_BLACK}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('LIKE  •  KOMEN  •  SUBSCRIBE & FOLLOW  >>>', 0, 46);
  ctx.restore();
}

function drawSafeZonesOverlay(ctx: any): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(244,63,94,0.75)';
  ctx.fillStyle = 'rgba(244,63,94,0.14)';
  ctx.lineWidth = 4;
  ctx.setLineDash([16, 12]);
  // Top platform header area
  ctx.fillRect(0, 0, LOGICAL_W, 140);
  // Bottom TikTok/Reels caption & progress bar area
  ctx.fillRect(0, 1520, LOGICAL_W, 400);
  // Right side action buttons
  ctx.fillRect(900, 960, 180, 560);
  ctx.strokeRect(40, 140, 860, 1380);
  ctx.fillStyle = '#FECDD3';
  ctx.font = `700 28px ${FONT_BOLD}`;
  ctx.textAlign = 'center';
  ctx.fillText('SAFE ZONE (TikTok / Shorts / Reels)', 470, 180);
  ctx.restore();
}

export function renderFrame(params: RenderContext): void {
  const {
    ctx,
    width,
    height,
    scene,
    localTimeSec,
    totalSceneDur,
    globalTimeSec,
    totalScenes,
    totalDurationSec,
    activeSubtitle,
    hookBannerText,
    watermarkHandle,
    aiBgImage,
    voiceEnergy = 0.7,
    showSafeZones = false,
    isThumbnail = false,
  } = params;

  ctx.save();
  const sx = width / LOGICAL_W;
  const sy = height / LOGICAL_H;
  ctx.scale(sx, sy);

  // Kinetic camera motion transform (keeps every second visually dynamic for retention)
  const p = clamp(totalSceneDur > 0 ? localTimeSec / totalSceneDur : 0, 0, 1);
  let camScale = 1.02;
  let camX = 0;
  let camY = Math.sin(globalTimeSec * 1.4) * 5;
  if (scene.cameraMotion === 'zoom_in') {
    camScale = lerp(1.0, 1.12, p);
  } else if (scene.cameraMotion === 'zoom_out') {
    camScale = lerp(1.12, 1.0, p);
  } else if (scene.cameraMotion === 'pan_left') {
    camScale = 1.08;
    camX = lerp(34, -34, p);
  } else if (scene.cameraMotion === 'pan_right') {
    camScale = 1.08;
    camX = lerp(-34, 34, p);
  } else {
    camScale = lerp(1.01, 1.06, p);
  }

  ctx.save();
  ctx.translate(LOGICAL_W / 2 + camX, LOGICAL_H / 2 + camY);
  ctx.scale(camScale, camScale);
  ctx.translate(-LOGICAL_W / 2, -LOGICAL_H / 2);

  // 1. Background
  drawBackground(ctx, scene.background, globalTimeSec, scene.timeOfDay, aiBgImage);

  // 2. Characters (with snappy entrance pop on scene transitions + reaction bubbles)
  const groundY = scene.background === 'pos_ronda' ? 1315 : scene.background === 'kolam_bioflok' ? 1380 : 1365;
  const entrance = isThumbnail ? 1 : easeOutBack(clamp(localTimeSec / 0.32, 0, 1));
  scene.characters.forEach((ch, idx) => {
    let cx = 540;
    let cScale = 1.18;
    if (ch.side === 'left') {
      cx = scene.characters.length === 1 ? 470 : 285;
      cScale = 1.12;
    } else if (ch.side === 'right') {
      cx = scene.characters.length === 1 ? 610 : 795;
      cScale = 1.12;
    }
    const slideOffset =
      isThumbnail || scene.index === 0
        ? 0
        : (1 - clamp(localTimeSec / 0.32, 0, 1)) * (ch.side === 'left' ? -68 : ch.side === 'right' ? 68 : 44);
    drawCharacter(ctx, ch, cx + slideOffset, groundY, cScale * (0.9 + 0.1 * entrance), globalTimeSec, voiceEnergy, idx);
    if (!isThumbnail && ch.expression !== 'normal' && localTimeSec > 0.18) {
      const bubbleX = cx + slideOffset + (ch.side === 'right' ? -105 : 105);
      drawReactionBubble(ctx, ch.expression, bubbleX, groundY - 505, globalTimeSec + idx);
    }
  });

  // 3. Animated Storytelling Prop
  drawProp(ctx, scene.prop, globalTimeSec);

  ctx.restore(); // end camera transform

  // 4. Watermark badge (top-left safe zone, well above hook banner)
  if (watermarkHandle) {
    ctx.save();
    ctx.font = `700 30px ${FONT_BOLD}`;
    const wm = watermarkHandle;
    const w = ctx.measureText(wm).width + 38;
    ctx.fillStyle = 'rgba(15,23,42,0.68)';
    drawRoundedRect(ctx, 44, 118, w, 52, 26);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(wm, 63, 144);
    ctx.restore();
  }

  // 4b. Step progress pill (top-right safe zone — encourages watching until final step)
  if (!isThumbnail && totalScenes) {
    drawStepCounterBadge(ctx, scene.index, totalScenes);
  }

  // 5. Scene Highlight Pill (hidden on final scene where CTA card sits)
  const isFinalScene = Boolean(totalScenes && scene.index === totalScenes - 1);
  if (scene.highlightText && !isThumbnail && !isFinalScene && (globalTimeSec > 3.6 || scene.index > 0)) {
    drawHighlightPill(ctx, scene.highlightText, localTimeSec);
  }

  // 5b. Mid-video Like micro-CTA nudge (captures likes before ending drop-off)
  const midSceneIdx = totalScenes ? Math.floor(totalScenes * 0.55) : -1;
  if (!isThumbnail && midSceneIdx > 1 && scene.index === midSceneIdx) {
    drawMidLikeNudge(ctx, localTimeSec);
  }

  // 6. Hook Banner (first 3.8s or thumbnail)
  if (hookBannerText && (scene.index === 0 || isThumbnail)) {
    drawHookBanner(ctx, hookBannerText, globalTimeSec, isThumbnail);
  }

  // 6b. Animated Subscribe/Follow + Like/Comment CTA overlay in final scene
  if (!isThumbnail && totalScenes && scene.index === totalScenes - 1) {
    drawEndingCtaOverlay(ctx, localTimeSec);
  }

  // 6c. Top retention progress bar
  if (!isThumbnail && totalDurationSec) {
    drawProgressBar(ctx, globalTimeSec, totalDurationSec);
  }

  // 7. Short-chunk CapCut-style Karaoke Subtitles
  if (activeSubtitle && !isThumbnail) {
    drawSubtitle(ctx, activeSubtitle, globalTimeSec);
  }

  // 8. Thumbnail play badge / niche tag (auto-sized pill)
  if (isThumbnail) {
    ctx.save();
    const ctaText = 'TONTON SAMPAI HABIS!';
    ctx.font = `900 44px ${FONT_BLACK}`;
    const pillW = Math.min(920, ctx.measureText(ctaText).width + 100);
    ctx.fillStyle = '#EF4444';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 9;
    drawRoundedRect(ctx, 540 - pillW / 2, 1456, pillW, 96, 48);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ctaText, 540, 1506);
    ctx.restore();
  }

  // 9. Quick punchy flash transition at scene start
  if (!isThumbnail && scene.index > 0 && localTimeSec < 0.14) {
    ctx.fillStyle = `rgba(255,255,255,${(1 - localTimeSec / 0.14) * 0.28})`;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  }

  // 10. Optional Safe Zones Guide (for preview editor)
  if (showSafeZones) {
    drawSafeZonesOverlay(ctx);
  }

  ctx.restore();
}
