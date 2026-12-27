// Render the beach in an offscreen buffer. The two visible canvases let
// the pelicans pass over the sky without reprinting the entire horizon.
function createCoast(canvas, skyLayer, surfaceColor, showScene) {
  const buffer = () =>
    typeof OffscreenCanvas === "function"
      ? new OffscreenCanvas(1, 1)
      : document.createElement("canvas");
  const stage = buffer();
  let width = 0,
    height = 0,
    extraSky = 0,
    still = false;
  const tau = Math.PI * 2,
    { sin, cos, exp, pow, abs } = Math;
  const options = { period: 11.5, strength: 65, wash: 65, throwPct: 100, marks: 90, beam: 90 };
  let skyClock = 0;
  let elapsed = 12.9,
    previous = 0,
    frame = 0;

  const palette = {
    sky: ["#9dabc7", "#fdead8"],
    ridge: ["#bdbac5", "#979aae", "#958390", "#555b70"],
    sea: ["#afbbcc", "#587d9a", "#8baab9", "#c3cfd4"],
    ramp: [
      [194.732, 202.148, 213.496],
      [179.9864, 216.6536, 223.8416],
      [121.896, 177.444, 191.7832],
      [63.036, 109.368, 141.616],
      [37.288, 60.452, 92.564],
      [106.372, 140.224, 167.64],
      [161.204, 187.016, 196.288],
    ],
    light: "#fef5ee",
    foam: "#f9f7f7",
    shade: "#96aec2",
    core: "#242f4d",
    glow: "#ffe5cf",
    sun: 0.41,
    grain: 0.444,
    lit: [254, 245, 238],
    spray: [249, 247, 247],
    cool: [150, 174, 194],
    deep: [36, 47, 77],
    p: 0.4,
    middle: "#e2dee7",
    sunlight: "#ffd4b0",
    glint: "#ffd5b0",
    haze: "#fbeddf",
  };
  function random(seed) {
    let z = seed;
    return () => (z = (Math.imul(1664525, z) + 1013904223) >>> 0) / 4294967296;
  }
  function paper(c) {
    const tile = buffer();
    tile.width = tile.height = 270;
    const a = tile.getContext("2d"),
      d = a.createImageData(270, 270),
      r = random(987);
    for (let j = 0; j < d.data.length; j += 4) {
      const v = r() > 0.5 ? 255 : 0;
      d.data[j] = d.data[j + 1] = d.data[j + 2] = v;
      d.data[j + 3] = (r() + r()) * 17;
    }
    a.putImageData(d, 0, 0);
    return c.createPattern(tile, "repeat");
  }
  function gradient(c, from, to, stops) {
    const g = c.createLinearGradient(0, from, 0, to);
    for (const [pos, color] of stops) g.addColorStop(pos, color);
    return g;
  }
  function curve(c, w, y, step, fill, line, width) {
    c.beginPath();
    for (let x = -step; x < w + 2 * step; x += step) c.lineTo(x, y(x));
    if (line) {
      c.strokeStyle = line;
      c.lineWidth = width;
      c.stroke();
    }
    if (fill) {
      c.lineTo(w + step, 320);
      c.lineTo(-step, 320);
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    }
  }

  const clamp = (x) => Math.min(1, Math.max(0, x));
  function fade(x) {
    const a = clamp(x);
    return a * a * (3 - 2 * a);
  }
  function spot(c, x, y, a, b, color, alpha = 1, angle = 0) {
    c.fillStyle = color;
    c.globalAlpha = alpha;
    c.beginPath();
    c.ellipse(x, y, a, b, angle, 0, tau);
    c.fill();
    c.globalAlpha = 1;
  }
  function path(c, points, tint, weight = 1) {
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let j = 2; j < points.length; j += 2) c.lineTo(points[j], points[j + 1]);
    c.strokeStyle = tint;
    c.lineWidth = weight;
    c.stroke();
  }
  // Periodic noise gives the white water a continuous surface as it spills.
  const field = (() => {
    const data = new Float32Array(256 * 256),
      rng = random(911);
    for (let step = 64; step >= 1; step /= 2) {
      const grid = 256 / step,
        pts = Float32Array.from({ length: grid * grid }, () => rng() - 0.5);
      for (let y = 0; y < 256; y++) {
        const a = (y / step) | 0,
          b = (a + 1) % grid,
          fy = fade(y / step - a);
        for (let x = 0; x < 256; x++) {
          const l = (x / step) | 0,
            h = (l + 1) % grid,
            fx = fade(x / step - l);
          data[y * 256 + x] +=
            pow(step / 64, 0.31) *
            ((1 - fy) * (pts[a * grid + l] * (1 - fx) + pts[a * grid + h] * fx) +
              fy * (pts[b * grid + l] * (1 - fx) + pts[b * grid + h] * fx));
        }
      }
    }
    return data;
  })();
  function noise(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j;
    const a = (j & 255) * 256,
      b = ((j + 1) & 255) * 256,
      l = i & 255,
      h = (i + 1) & 255;
    return (
      (1 - v) * (field[a + l] + u * (field[a + h] - field[a + l])) +
      v * (field[b + l] + u * (field[b + h] - field[b + l]))
    );
  }
  // The camera looks offshore. Heights and distances are in scene units.
  // Each cross-shore section follows the same swell, with shoaling and spill
  // time varying along the crest. Draw the back, face, lip, then entrained foam.
  const camera = 6.2,
    focal = 1040,
    horizon = 68;
  const gaussian = (x) => exp(-x * x);
  const mix = (a, b, u) => a + (b - a) * u;
  const rgb = (color) => [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16));
  function disk(c, x, y, r, fill) {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
  }
  function bloom(c, x, y, r, ink, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, ink);
    g.addColorStop(1, ink + "00");
    c.globalAlpha = a;
    disk(c, x, y, r, g);
    c.globalAlpha = 1;
  }
  function shape(c, pts, color) {
    c.fillStyle = color;
    c.beginPath();
    for (const [x, y] of pts) c.lineTo(x, y);
    c.closePath();
    c.fill();
  }
  function pine(c, x, y, h, r, ink) {
    path(c, [x, y, x + 1, y - h * 0.52, x - h * 0.16, y - h * 0.91], ink, h * 0.076);
    for (let k = 0; k < 5; k++) {
      const dir = k % 2 ? 1 : -1;
      const a = x + (r() * 0.39 + 0.12) * dir * h - h * 0.13,
        b = y - h * (0.69 + 0.06 * k);
      path(c, [x, y - 0.42 * h, a, b], ink, h * 0.05);
      for (let j = 0; j < 6; j++)
        spot(
          c,
          a + (r() - 0.5) * h * 0.55,
          b - r() * 0.11 * h,
          h * (0.16 + r() * 0.18),
          h * (0.04 + r() * 0.066),
          ink,
          0.97,
          -0.09,
        );
    }
  }
  function headland(c, w, A, r) {
    const { ridge } = A;
    const starts = [0.21, 0.39, 0.55, 0.72];
    const heights = [36, 43, 47, 39];
    for (let j = 0; j < 4; j++) {
      const base = w * starts[j],
        L = w - base;
      function profile(x) {
        const u = clamp((x - base) / L);
        const hills =
          sin(19 * u + 2 * j) +
          0.52 * cos(31 * u - j) +
          0.36 * sin(54 * u + j) +
          0.2 * sin(149 * u + 3 * j);
        return (
          70 -
          heights[j] * pow(u, 0.72) +
          Math.min(u * 7, 1) *
            (4.3 * hills + 2.5 * noise(x * 0.17, j * 20) + 0.7 * noise(x * 1.5, 123 * j))
        );
      }
      const contour = [];
      for (let x = base; x < w + 5; x += 1.35) contour.push([x, profile(x)]);
      contour.push([w + 8, 85], [base, 85]);
      const color = gradient(c, 21, 74, [
        [0, ridge[j]],
        [0.54, ridge[j] + "cf"],
        [1, "#e0e9eae3"],
      ]);
      shape(c, contour, color);
      c.save();
      c.clip();
      if (j === 3 && A.p > 0) {
        // Broken ochre strata along the bluff, softened by a veil of mist.
        const light = random(351);
        c.globalAlpha = A.p * 0.78 * Math.min(1, L / 492);
        for (let n = 0; n < 106; n++) {
          const x = base + L * (0.07 + 0.96 * light()),
            y = profile(x) + light() * 8 - 1;
          const dx = light() * 18 + 4;
          shape(
            c,
            [
              [x, y],
              [x + dx, y - 3],
              [x + dx - 13, 67],
              [x - dx * 1.5, 69],
            ],
            ["#e6a169", "#e9b680", "#ffcfa3", "#b9987c"][n % 4],
          );
        }
        c.globalAlpha = 1;
        const g = gradient(c, 31, 67, [
          [0, "#e7edee00"],
          [1, "#e2eaedc8"],
        ]);
        c.globalAlpha = fade(A.p * 8);
        c.fillStyle = g;
        c.fillRect(base, 31, L, 39);
        c.globalAlpha = 1;
      }
      c.restore();
      if (j === 3 && A.p > 0) {
        const trees = random(336);
        for (const u of [0.27, 0.32, 0.55, 0.615, 0.79, 0.84, 0.87]) {
          const x = base + L * u;
          pine(
            c,
            x,
            profile(x) + 2.1,
            4.8 + trees() * 7,
            trees,
            "rgba(55,81,77," + A.p * 0.55 + ")",
          );
        }
      }
      {
        for (let z = 0; z < 78; z++) {
          const x = base + (r() - 0.21) * L,
            y = 43 + r() * 27;
          spot(c, x, y, 13 + 150 * r(), 1 + 4 * r(), "#f7f9f7", r() * 0.19, -0.016);
        }
      }
    }
  }
  function backdrop(c, w, A) {
    const { sun, light, sky: S } = A,
      r = random(412);
    const sx = w * sun;
    const top = (-300 * extraSky) / height;
    c.fillStyle = gradient(c, 0, 69, [
      [0, S[0]],
      [0.57, A.middle],
      [1, S[1]],
    ]);
    c.fillRect(0, top, w, 69 - top);
    if (extraSky) {
      // High banks of marine haze, on the same scale as the lower sky.
      // Keep this seed separate so changing the inset never moves the coast.
      const air = random(519);
      for (let j = 0; j < 12; j++) {
        const cx = w * air(), cy = top * air(), spread = 70 + 155 * air();
        for (let k = 0; k < 70; k++) {
          const dx = (air() * 2 - 1) * spread;
          const y = cy + 12 * noise(dx / 80, j) - air() * 28 * (1 - abs(dx) / spread);
          spot(c, cx + dx, y, 6 + 66 * air(), 1 + 7 * air(), light, 0.09, -0.025);
        }
      }
    }
    bloom(c, sx, 64, w * 0.195, A.glow, 0.53);
    for (let j = 0; j < 85; j++) {
      const x = r() * w,
        y = 8 + 56 * r();
      spot(c, x, y, 10 + r() * 114, 0.25 + r() * 1.6, light, r() * 0.33, -0.012);
    }
    {
      for (let [cx, cy, sz] of [
        [0.065, 44, 19],
        [0.18, 52, 11],
        [0.41, 35, 11],
        [0.54, 48, 15],
        [0.85, 20, 13],
      ]) {
        const m = sz * 1.35;
        for (let j = 0; j < 100; j++) {
          const dx = (r() - 0.5) * m * 11,
            y = cy - (1 - abs(dx) / (6 * m)) * r() * m;
          spot(c, w * cx + dx, y, 2 + m * r() * 1.42, r() * m * 0.33, light, 0.045);
        }
        spot(c, w * cx, cy, 5.6 * m, 1.5, light, 0.63);
      }
    }
    bloom(c, 0.31 * w, 61, Math.min(0.27 * w, 365), A.sunlight, A.p * 1.96);
    if (extraSky) {
      c.fillStyle = gradient(c, top, 0, [
        [0, surfaceColor],
        [0.45, surfaceColor + "b0"],
        [1, surfaceColor + "00"],
      ]);
      c.fillRect(0, top, w, -top);
    }
    headland(c, w, A, r);
    {
      c.fillStyle = gradient(c, 46, 68, [
        [0, "#f8e8ce00"],
        [1, A.haze + "91"],
      ]);
      c.fillRect(0, 46, w, 22);
    }
  }
  const scene = buffer(),
    surface = scene.getContext("2d");
  let raster, profile;
  // All crests share one transparent layer, cleared once per frame.
  function startLayer(ctx, width) {
    const scale = Math.min(0.53, Math.max(0.25, ctx.getTransform().a * 0.82));
    const W = Math.ceil(width * scale),
      H = Math.ceil(241 * scale);
    if (!raster || scene.width !== W || scene.height !== H) {
      scene.width = W;
      scene.height = H;
      raster = surface.createImageData(W, H);
      profile = new Uint8ClampedArray(4 * H * 3);
    } else raster.data.fill(0);
    return scale;
  }
  const N = 50;
  const section = Array.from({ length: N + 1 }, (_, j) => {
    const u = (j - 12) / 27,
      a = u * Math.PI;
    return {
      u,
      cs: cos(a),
      sn: sin(a),
      q: gaussian(u * 3.5),
      lift: (0.5 + 0.5 * cos(a)) * fade((1.18 - u) / 0.25) - 0.093 * fade((u - 0.28) / 0.49),
      alpha: fade((u + 0.43) / 0.32) * (1 - fade((u - 0.7) / 0.67)),
      lip: gaussian((u - 0.29) * 5),
      spark: gaussian((u - 0.004) * 27),
      col:
        (u < 0
          ? mix(3.4, 1.2, fade(1 + u * 3.2))
          : 1.08 + 1.88 * fade(u * 2.12) + 0.69 * fade((u - 0.31) * 3.4)) +
        3.04 * fade((u - 0.58) / 0.58) -
        0.1 * gaussian((u - 0.22) * 4),
    };
  });
  function ocean(c, w, t, v) {
    const A = v.palette,
      { sea: S, light, core } = A,
      r = random(109);
    if (!v.back || v.back.width !== width || v.back.height !== height + extraSky) {
      const bg = (v.back = buffer());
      bg.width = width;
      bg.height = height + extraSky;
      const b = bg.getContext("2d");
      b.setTransform(height / 300, 0, 0, height / 300, 0, extraSky);
      backdrop(b, w, A);
    }
    c.drawImage(v.back, 0, extraSky, width, height, 0, 0, w, 300);
    c.fillStyle = gradient(c, 68, 245, [
      [0, S[0]],
      [0.17, S[1]],
      [0.45, S[1]],
      [0.79, S[2]],
      [1, S[3]],
    ]);
    c.fillRect(0, 68, w, 233);
    const sun = A.sun * w,
      clock = t * 0.47,
      pat = options.marks / 100;
    const levels = 19;
    // Receding ribbons follow the surface slope; marks become broader closer in.
    for (let k = 0; k < levels; k++) {
      const z = k / (levels - 1),
        h = 0.24 + z * 3.5;
      const base = 69 + z * z * 154;
      const a = k * 8.83 + clock * 0.72;
      const y = (x) =>
        base +
        h * (sin(x / (48 + 49 * z) + a) + 0.45 * cos(x / 41 - 0.65 * a) + 0.16 * sin(x / 16 - a));
      const ink = k % 3 === 0 ? core : S[2];
      const tint = gradient(c, base - h, base + 8 + 2 * h, [
        [0, ink + "00"],
        [0.44, ink + "2b"],
        [1, ink + "00"],
      ]);
      c.globalAlpha = 0.93 * pat;
      curve(c, w, y, 9, tint, light + "52", 0.73);
      c.globalAlpha = 1;
      for (let j = 0; j < 11; j++) {
        const x = r() * w + sin(clock + j * 48) * 6;
        const l = (4 + 22 * r()) * (0.54 + 1.05 * z);
        const b = y(x) + r() * (2 + 6 * z),
          slope = (y(x + 5) - y(x - 5)) * 0.1;
        const ink = j % 4 === 0 ? core : light;
        const f = (0.25 + 0.75 * r()) * (0.71 + 0.29 * sin(0.85 * t + 18 * j + k * 2)) * pat;
        spot(c, x, b, l * 1.9, 1.7, ink, 0.25 * f, slope);
      }
    }

    c.save();
    c.beginPath();
    c.rect(0, 68, w, 200);
    c.clip();
    const brightness = options.beam / 100;
    c.translate(sun, 110);
    c.scale(2.7, 1);
    bloom(c, 0, 0, 115, A.glow, brightness * 0.24);
    c.restore();
    {
      for (let k = 0; k < 65; k++) {
        const x = r() * w,
          y = 68 + r() * 45;
        spot(c, x, y, 20 + r() * 108, r() * 2.1, "#f0f4f6", 0.14 * r(), 0.006 * cos(k));
      }
    }
    for (let j = 0; j < 123; j++) {
      const f = r(),
        d = f * f;
      const amp = 0.5 + 0.5 * sin(j * 47 + 0.91 * t + f * 4.2);
      const l = (0.93 + 12 * r()) * (0.37 + d * 1.24 + 0.8 * amp);
      const spread = (22 + d * 139) * 2.3;
      const x = sun + (r() + r() + r() - 1.5) * spread + 5 * cos(j * 12 + t * 0.5);
      const y = 69 + 146 * d + d * 3.5 * sin(x / 26 + clock + 8 * f);
      const opacity = brightness * (0.19 + 0.79 * amp * amp) * 0.56;
      const color = j % 3 ? light : A.glow;
      spot(c, x, y, l, 0.49 + amp * (0.45 + d * 0.9), color, opacity, 0.056 * d * sin(j));
    }
    // Isolated glints follow the rolling water, still visible through fog.
    const rng = random(29);
    for (let j = 0; j < 122; j++) {
      const d = rng() ** 1.65;
      const x = 0.31 * w + (rng() + rng() + rng() - 1.5) * (63 + d * 192) + 4 * sin(t * 0.45 + j);
      const y = 69 + 139 * d + 2.5 * d * sin(x / 36 - clock);
      const a = 0.55 + 0.45 * sin(0.77 * t + 31 * j);
      const len = (2 + rng() * 13) * (0.6 + a);
      spot(c, x, y, len, 0.6 + a * d, A.glint, A.p * 2.12 * brightness * (0.3 + 0.7 * a));
      spot(c, x, y - 0.55, len * 0.72, 0.53, "#fffce9", A.p * 1.96 * brightness * a);
    }
  }
  // Each set keeps its heading. Successive crests pick up different
  // patches of sand. Their focus stays put as the lip pitches forward.
  const banks = [0.115, 0.214, 0.332, 0.462, 0.593, 0.722, 0.812, 0.899];
  const packets = [
    [0.78, 0.94, [1, 5, 3, 7, 2]],
    [-0.62, 0.89, [6, 4, 0, 2, 5]],
    [0.47, 1.01, [3, 1, 6, 4, 0]],
    [-0.72, 0.94, [2, 7, 5, 1, 4]],
    [0.73, 0.96, [5, 0, 3, 6, 2]],
  ];
  const columns = 224;
  const shelf = (u) =>
    202 + 2.8 * sin(14 * u) + 2.1 * sin(33 * u + 1) + 1.18 * sin(83 * u) + 0.85 * sin(162 * u);
  const energy = [0.81, 1.04, 0.96, 0.74, 0.37];
  const memory = new Map();
  const sample = (a, u) => {
    const v = clamp(u) * columns,
      k = Math.min(columns - 1, Math.floor(v));
    return mix(a[k], a[k + 1], v - k);
  };
  function wavePlan(n, amp) {
    const set = Math.floor(n / 5),
      rank = n - 5 * set;
    const [bearing, size, order] = packets[((set % 5) + 5) % 5];
    const jit = random(9153 + n * 8161);
    const dt = 8.5 + 0.44 * sin(set * 1.82 + 0.44),
      onset = set * 44 + rank * dt + 0.14 * sin(n * 2.31);
    const skew = bearing + 0.08 * (jit() - 0.5),
      tide = set * 2.4 + 0.37 * rank;
    const magnitude = energy[rank] * size * (1 + 0.06 * sin(n * 3.81));
    const cycle = Math.floor(set / 5);
    const bank = order[(rank + (((cycle % 5) + 5) % 5)) % 5];
    const bar = banks[cycle % 2 ? 7 - bank : bank];
    const center = bar + 0.031 * sin(n * 2.37 - 1.4) + 0.024 * (jit() - 0.5);
    const radius =
      (0.185 + 0.042 * jit() - 0.028 * Math.abs(2 * center - 1)) * (0.94 + 0.1 * magnitude);
    // A secondary peak can catch the same crest on another bank.
    const nearby = banks.filter((x) => abs(x - center) > 0.3 && abs(x - center) < 0.62);
    const other = nearby[Math.floor(jit() * nearby.length)] + 0.019 * sin(2.78 * n);
    const r2 = 0.115 + 0.045 * jit();
    const twin = clamp(0.46 + 0.35 * sin(rank * 1.81 + set * 0.73 - 0.32) + 0.23 * (jit() - 0.5));
    const split = fade((twin - 0.2) / 0.72),
      sizeH = (3.47 + 0.09 * split) * amp * magnitude;
    // Decide once per set, independent of frame rate and viewport. Only
    // the amount of air under the sheet varies. Every breaker has a lip.
    const pick = random(Math.imul(set, 0x9e3779b1) ^ 0x7435a9);
    const barrel = rank === (set === 0 ? 1 : pick() < 0.5 ? 1 : 2);
    const opening = barrel ? (n === 1 ? 1 : 0.8 + 0.2 * jit()) : 0.15 + 0.23 * jit();
    const shoulder = 0.1 + 0.16 * jit();
    const dir = Math.sign(skew),
      jet = options.throwPct / 100;
    const contact = new Float32Array(columns + 1),
      landing = new Float32Array(columns + 1);
    const hollow = new Float32Array(columns + 1),
      force = new Float32Array(columns + 1);
    const footprint = new Float32Array(columns + 1),
      delay = new Float32Array(columns + 1);
    const eta = new Float32Array(columns + 1),
      power = new Float32Array(columns + 1);
    const offset = new Float32Array(columns + 1),
      flow = new Float32Array(columns + 1);
    const p = {
      barrel,
      jet,
      hollow,
      contact,
      landing,
      onset,
      center,
      radius,
      other,
      r2,
      twin,
      skew,
      split,
      sizeH,
      tide,
      n,
      delay,
      eta,
      power,
      offset,
      flow,
      magnitude,
    };
    // Incident phase lag varies alongshore. A shallower bank focuses the
    // wave locally. This is the same impact time used to render the lip.
    for (let j = 0; j <= columns; j++) {
      const u = j / columns,
        d = (u - center) / radius;
      const peak = gaussian(d * (1.02 + 0.33 * split) * (1 + 0.16 * skew * Math.tanh(d)));
      const side = twin * gaussian((u - other) / r2);
      const f = clamp(
        0.06 + 0.94 * (peak + side) + 0.035 * sin(31 * u + tide) + 0.026 * sin(53 * u + 0.33 * n),
      );
      const incidence =
        (u - 0.5) * skew * 2.45 + 0.14 * sin(14 * u + tide) + 0.11 * sin(31 * u - tide);
      const relief = 0.6 * (1 - magnitude);
      power[j] = f;
      offset[j] = incidence;
      delay[j] = incidence + (3.15 - 0.49 * split) * (1 - f) + relief;
      const along = d * dir;
      const pocket = fade((along + 0.98) / 0.48) * fade((1.2 - along) / 0.54);
      const start = (center - 0.5) * skew * 2.45 - 0.6 + relief;
      const peel = start + 3.35 * (Math.hypot(along + 0.46, 0.13) - 0.13);
      delay[j] = mix(delay[j], peel, (barrel ? 1 : 0.24 + 0.55 * opening) * pocket);
      const spilling = fade((f * magnitude - (0.28 - 0.05 * split)) / 0.31);
      flow[j] = spilling;
      // Freeze the contact point in world space. Both the descending sheet
      // and the outgoing whitewater use this position and time.
      const clear = fade((along + 0.59) / 0.4) * fade((1.05 - along) / 0.69);
      hollow[j] = jet * mix(shoulder, opening, clear);
      const drop = 1.3 + 0.13 * (1 - f) + 0.07 * magnitude;
      contact[j] = delay[j] + drop - 0.54 * hollow[j];
      const depth =
        89 -
        contact[j] * 3.48 +
        (magnitude - 0.91) * 13 +
        (u - 0.5) * skew * 6 +
        0.76 * cos(12 * u + tide) -
        1.6 * peak -
        (4.7 + 2.1 * hollow[j]);
      landing[j] = horizon + (focal * camera) / depth;
      const lifting = 0.32 + 0.68 * f;
      footprint[j] = pow(magnitude * lifting, 2) * (0.09 + 0.91 * spilling);
    }
    // Lateral expansion in the surf zone. Transport a weighted average
    // of time and energy, with a small displacement in the swell direction.
    for (let j = 0; j <= columns; j++) {
      let sum = 0,
        load = 0,
        arrival = 0;
      for (let k = Math.max(0, j - 44); k <= Math.min(columns, j + 44); k++) {
        const weight = gaussian((j - k - skew * 3.7) / 17);
        const q = weight * footprint[k];
        load += q;
        sum += weight;
        arrival += q * (contact[k] + 0.017 * abs(k - j));
      }
      force[j] = Math.sqrt(load / sum);
      const travel = (shelf(j / columns) - landing[j]) / (9.7 + 3.15 * force[j]);
      eta[j] = Math.max(contact[j] + 1.65, arrival / load + travel);
    }
    p.force = force;
    return p;
  }
  function getWave(n, amp) {
    if (memory.get(n)?.amp !== amp) {
      const wave = wavePlan(n, amp);
      wave.amp = amp;
      memory.set(n, wave);
    }
    return memory.get(n);
  }
  function wetFront(waves, clock, w) {
    const edge = new Float32Array(columns + 1),
      wet = new Float32Array(columns + 1),
      rush = new Float32Array(columns + 1);
    for (let j = 0; j <= columns; j++) {
      const u = j / columns,
        beach = shelf(u);
      let head = 0,
        velocity = 0,
        lastWet = 0;
      for (const p of waves) {
        const age = clock - p.onset - p.eta[j];
        if (age < 0 || age > 18) continue;
        const strength = p.force[j] * p.amp;
        const drag = 1 / (1 + 0.22 * Math.max(0, -velocity));
        const kinetic = Math.min(42, (4.8 + 33.5 * strength) * drag);
        const up = 1.5 + 1.44 * Math.sqrt(kinetic / 36),
          down = 5.3 + 1.35 * Math.sqrt(kinetic / 36);
        const q = clamp(age / up),
          s = clamp((age - up) / down);
        const run = kinetic * (2 * q - q * q) * (1 - fade(s));
        const rate = age < up ? 2 * (1 - q) : -4 * s * (1 - s);
        const remnant =
          kinetic *
          (2 * q - q * q) *
          exp(-Math.max(0, age - up) / 8.4) *
          (1 - fade((age - 14) / 4));
        lastWet = Math.max(lastWet, remnant);
        head += run / (1 + head / 42);
        velocity += rate * clamp(kinetic / 21);
      }
      const x = w * u;
      const ripple =
        (0.4 + clamp(head / 24)) *
        (noise(x * 0.49, clock * 1.22) * 2.9 + noise(x * 1.97, clock * 2.7) * 0.97);
      edge[j] = beach + head + ripple;
      wet[j] = Math.max(beach + lastWet, edge[j]);
      rush[j] = velocity;
    }
    return { edge, wet, rush };
  }
  // Water ends at the calculated contact line. The sand below is the page.
  function shoreline(c, w, t, state, A) {
    const { edge, wet, rush } = state;
    const front = (x) =>
      sample(edge, x / w) + noise(x * 1.62, t * 1.7) * 1.36 + noise(x * 4.3, t * 2.1) * 0.51;
    const stain = (x) => sample(wet, x / w) + 1.65 * noise(x * 0.73, 13);
    const sand = surfaceColor;
    c.save();
    c.beginPath();
    for (let x = -1; x <= w + 2; x += 2) c.lineTo(x, front(x));
    c.lineTo(w + 2, 308);
    c.lineTo(-2, 308);
    c.closePath();
    c.fillStyle = sand;
    c.fill();
    c.clip();
    const film = gradient(c, 197, 260, [
      [0, A.shade + "69"],
      [0.5, "#bbd1d255"],
      [1, "#d6e4e522"],
    ]);
    c.fillStyle = film;
    c.beginPath();
    c.moveTo(0, 193);
    c.lineTo(w + 1, 193);
    for (let x = w + 1; x >= -2; x -= 2) c.lineTo(x, stain(x) + 3);
    c.closePath();
    c.fill();
    c.restore();
    const r = random(731);
    c.lineJoin = "round";
    c.lineCap = "round";
    curve(c, w, front, 2, null, A.core + "46", 3.1);
    curve(c, w, front, 2, null, A.foam, 2.05);
    // Broken filaments disperse into the edge of the wash.
    for (let j = 0; j < w * 0.23; j++) {
      const x = r() * w,
        fr = front(x),
        run = sample(rush, x / w);
      const q = r(),
        len = r(),
        alpha = r();
      const thick = 3.4 + Math.max(0, run) * 5.2 + 0.17 * (fr - shelf(x / w));
      const dy = q * q * thick;
      const slope = (front(x + 3) - front(x - 3)) / 6;
      spot(
        c,
        x,
        fr - dy,
        0.4 + len * (2.9 + q * 2.6),
        0.26 + 0.7 * alpha,
        A.foam,
        (0.12 + 0.53 * alpha) * (1 - q * 0.48),
        slope * 0.53,
      );
    }
  }
  function drawSwell(scale, clock, age, p, state, A) {
    const { width: W, height: H, data: buf } = raster;
    // Integrate three vertical samples of the face per pixel. The narrow
    // crest can be smaller than a pixel for much of its offshore approach.
    const sy = scale * 3;
    const { center, radius, other, r2, skew, twin, n: index } = p;
    const split = fade((twin - 0.2) / 0.72);
    const { ramp: P } = A,
      marks = options.marks / 100;
    // The offshore train is distant and nearly flat. Match the original
    // approach and its velocity in the surf zone, before the lip pitches.
    const offshore = Math.max(0, -age - 4);
    const eye =
        89 -
        age * 3.48 +
        0.68 * Math.min(age, 0) ** 2 +
        1.2 * offshore ** 2 +
        (p.magnitude - 0.91) * 13,
      origin = 62;

    const life = fade((age + 19) / 13) * (1 - fade((age - 8.7) / 2.1));
    const tide = p.tide;
    const waveSize = p.sizeH;
    const period = clock * 0.74;
    const white = options.wash / 70;

    for (let col = 0; col < W; col++) {
      const x = col / scale,
        U = col / W;
      const along = (U - 0.5) * clamp((eye / 89) * 0.49 + 0.51) + 0.5;
      const X =
        along + skew * 0.012 * sin(1.26 * period + 7 * along) + 0.013 * sin(21 * along + tide);
      const d = (X - center) / radius,
        d2 = (X - other) / r2;
      const high = gaussian(d * (1.02 + 0.33 * split) * (1 + 0.16 * skew * Math.tanh(d)));
      const side = gaussian(d2);
      const irregular =
        0.038 * sin(31 * X + 1.1 * tide) +
        0.032 * sin(52 * X - 0.54 * period) +
        0.015 * sin(91 * X + period);

      const wobble = noise(x * 0.4 + clock * 2, clock * 3.1 + index * 47),
        fuzz = noise(2 * x + clock * 3, clock * 9 + index * 21);
      const focus = clamp(0.24 + 0.73 * high + 0.73 * twin * side + irregular);
      const phaseLag = sample(p.offset, U);
      const shoal = age - phaseLag;
      const local = age - sample(p.delay, U);
      const rise = 0.15 * fade((shoal + 18) / 11) + 0.85 * fade((shoal + 8.5) / 7.25);
      const build = fade((shoal + 6.1) / 4.95);
      const breaksHere = sample(p.flow, U);
      const pocket = sample(p.hollow, U);
      const lipWeight = p.jet * breaksHere;
      const contact = sample(p.contact, U),
        foot = sample(p.landing, U);
      const since = age - contact;
      const curl =
        lipWeight *
        (0.78 + 0.22 * pocket) *
        fade((local + 1.4) / 1.4) *
        (1 - fade((since - 0.13 - 0.4 * pocket) / 1.38));
      const settle = fade((since + 0.07 - 0.43 * pocket) / 1.62) * breaksHere;
      const runout = fade((age - 1.5) / 6.5);
      const leftOver = (1 - 0.73 * settle) * (1 - 0.84 * runout);
      const height =
        waveSize *
        (1 + 0.085 * curl) *
        rise *
        mix(0.28 + 0.68 * focus, 0.105 + 0.895 * focus, build) *
        leftOver;
      // Below half a level of 8-bit alpha the face is invisible.
      const visibility = fade(height / 1.5) * life;
      if (visibility * 255 < 0.5 && local < -0.38) continue;
      const nearZ =
        eye +
        (along - 0.5) * skew * (6 + Math.min(17, Math.max(0, -age) * 1.72)) +
        0.76 * cos(12 * along + tide) +
        0.29 * sin(33 * along + period) +
        0.14 * wobble -
        1.6 * high * rise;

      const steep = build * (0.56 + 0.44 * focus) * (1 - 0.68 * settle);
      const tilt = steep * (0.49 + 0.36 * fade((local + 0.65) / 0.95) + 0.45 * curl);
      const pitch = breaksHere * fade((local + 0.35) / 0.91) * (1 - fade((local - 1.05) / 1.46));
      const beam =
        (gaussian((U - A.sun) / 0.17) *
          (0.71 + 0.16 * wobble + 0.13 * cos(x * 0.16 + period)) *
          options.beam) /
        100;
      const shine = clamp(0.45 + 0.27 * sin(7 * X - 1.45) + 0.13 * wobble + beam * 0.46);
      const brush =
        1.6 * sin(0.038 * x - period * 0.6) + 0.67 * cos(0.12 * x + period * 0.7) + 0.48 * wobble;
      const wash = noise(x * 0.19, period * 0.38);
      const texture = 0.04 * noise(x * 1.21 + period * 5, period * 8) + 0.055 * wobble;
      const scaleH = 1 + 0.022 * wobble + 0.008 * fuzz;
      let prevY = -1,
        pr = 0,
        pg = 0,
        pb = 0,
        pa = 0,
        top = 400,
        first = 3 * H,
        last = 0;
      // A flat distant swell has no curl or foam to resolve.
      const stride = age < -5 || age > 4.8 ? 5 : 2;
      for (let j = 0; j <= N; j += stride) {
        const { u, cs, sn, q, lift } = section[j];
        // The crest catches up to the foot. A small overhang forms at the top.
        const toward =
          (9.7 - 3.3 * steep) * (u - (tilt * sn) / Math.PI) +
          height * (0.36 * steep + 0.39 * pitch + 0.74 * curl) * q;
        const Y = height * lift * scaleH;
        const Z = nearZ - toward;
        const screen = horizon + (focal * (camera - Y)) / Z;
        if (screen < top) top = screen;

        const yp = (screen - origin) * sy - 0.5;
        const slope =
          (height * (1.57 * sn + 0.5 * q * u)) /
          Math.max(
            0.22,
            (9.7 - 3.3 * steep) * (1 - tilt * cs) -
              24.5 * u * q * height * (0.36 * steep + 0.39 * pitch + 0.74 * curl),
          );
        const facing = clamp(0.5 + Math.atan(slope) * 0.64);
        const curlShade = pitch * section[j].lip;
        const light = texture * (1 - u * 0.46) + 0.042 * sin(9 * u + period + X * 26);
        // Pale transmission at the crest, darker water on the steep lower face.
        let tone =
          section[j].col +
          (u < 0 ? 0 : 0.84 * (facing - 0.48) + 0.72 * curlShade) +
          light * 2.65 -
          0.23 * shine;
        // Pigment follows the cross-section and bends over with the pitch.
        const stroke = sin(18 * u + brush + 2 * sn);
        const cut = fade((stroke - 0.63) / 0.37);
        tone = mix(
          mix(tone, 2.75, 0.08) + 0.34 * wash,
          tone + marks * (0.13 * stroke + 0.19 * texture),
          A.p,
        );
        const mark = marks * mix(0.12 * (0.5 + 0.5 * stroke), cut * (0.08 + 0.11 * shine), A.p);
        tone = Math.max(0.05, Math.min(5.998, tone));
        const m = Math.floor(tone),
          f = tone - m,
          a = P[m],
          b = P[m + 1];
        const glint =
          (0.31 + 0.28 * shine + beam * 0.43) * section[j].spark * (0.36 + 0.64 * focus) * build;
        const flash = clamp(glint + (mark + beam * 0.23) * (1 - fade((u - 0.49) / 0.43)) * rise);
        const rr = mix(mix(a[0], b[0], f), A.lit[0], flash),
          gg = mix(mix(a[1], b[1], f), A.lit[1], flash),
          bb = mix(mix(a[2], b[2], f), A.lit[2], flash);
        const opacity = section[j].alpha * visibility;
        if (j !== 0 && yp > prevY) {
          const lo = Math.max(0, Math.ceil(prevY)),
            hi = Math.min(3 * H, Math.ceil(yp));
          first = Math.min(first, lo);
          last = Math.max(last, hi);
          const step = 1 / (yp - prevY);
          for (let row = lo; row < hi; row++) {
            const blend = (row - prevY) * step,
              at = row * 4;
            profile[at] = pr + (rr - pr) * blend;
            profile[at + 1] = pg + (gg - pg) * blend;
            profile[at + 2] = pb + (bb - pb) * blend;
            profile[at + 3] = 255 * (pa + (opacity - pa) * blend);
          }
        }
        prevY = yp;
        pr = rr;
        pg = gg;
        pb = bb;
        pa = opacity;
      }
      // Filter in premultiplied color so tiny highlights do not pulse
      // against transparent water. Only visit the rows occupied by this face.
      for (let row = Math.floor(first / 3); row * 3 < last; row++) {
        let r = 0,
          g = 0,
          b = 0,
          sum = 0;
        for (let j = Math.max(first, row * 3); j < Math.min(last, row * 3 + 3); j++) {
          const k = j * 4,
            a = profile[k + 3];
          r += a * profile[k];
          g += a * profile[k + 1];
          b += a * profile[k + 2];
          sum += a;
        }
        if (!sum) continue;
        const at = (row * W + col) * 4,
          alpha = sum / 765;
        const op = alpha + (buf[at + 3] / 255) * (1 - alpha),
          f = alpha / op;
        const grain =
          3.1 * sin(x * 0.12 + row * 0.97 + period) + 1.6 * sin(row * 1.8 + X * 14 - period * 2);
        buf[at] = mix(buf[at], r / sum + grain, f);
        buf[at + 1] = mix(buf[at + 1], g / sum + grain, f);
        buf[at + 2] = mix(buf[at + 2], b / sum + grain, f);
        buf[at + 3] = 255 * op;
        // Catch the light on the actual sloping face, before the foam covers it.
        if (marks > 0 && build > 0.06 && height > 1) {
          const y = origin + (row + 0.5) / scale;
          const v = (y - top) / Math.max(4, horizon + (focal * camera) / (nearZ - 4) - top);
          const edge = fade((1 - v) / 0.4) * build * marks;

          let glimmer = 0;
          glimmer = 0.21 * fade((0.44 + noise(0.074 * x + v * 5, y * 0.41 - clock * 0.58)) * 0.94);
          const fleck = noise(x * 0.35 + v * 4, y * 4 - clock);
          glimmer = mix(glimmer, fade((fleck - 0.05) / 0.7) * (0.16 + 0.45 * beam), A.p);
          if (glimmer > 0) {
            const tint = A.lit;
            for (let k = 0; k < 3; k++) buf[at + k] = mix(buf[at + k], tint[k], edge * glimmer);
          }
        }
      }
      if (breaksHere < 0.001 || age > 10.75) continue;
      // A falling sheet and its impact share the same clock. At the
      // bottom (v=1) the rim reaches zero exactly when since=0.
      const burst = fade((since + 0.025) / 0.2) * (1 - fade((since - 0.19) / 0.68));
      if (curl > 0.001 && foot > top) {
        const span = foot - top;
        const drop = local - since;
        const bottom = Math.min(H, Math.ceil((foot - origin) * scale));
        const bend = pocket * (0.8 + 0.2 * fade((local + 0.2) / 0.55));
        for (let row = Math.max(0, Math.floor((top - origin) * scale)); row < bottom; row++) {
          const y = origin + (row + 0.5) / scale;
          const v = clamp((y - top) / span);
          const flight = Math.sqrt(v);
          const arc = 2 * Math.sqrt(v * (1 - v));
          const throat = bend * (0.55 * arc + 0.6 * (flight - v));
          const feather = noise(x * 0.88 + v * 5, clock * 4 - v * 4);
          const spray = noise(x * 3.31 + v * 5, clock * 6 - v * 6);
          const rim =
            local -
            drop * flight -
            throat +
            0.064 * arc * feather +
            0.1 * (1 - pocket) * spray * arc;
          const drape = fade((rim + 0.095) / 0.19);
          const opening = fade((rim + 0.72 + 0.38 * arc) / 0.94) * (1 - drape);
          const hollow = opening * fade(v / 0.17) * fade((1 - v) / 0.33);
          const light = gaussian((v - 0.84 + 0.12 * opening) * 9);
          const thread =
            gaussian((rim + 0.016 * feather) * 13) * (0.51 + 0.24 * feather + 0.12 * spray);
          const lip = gaussian((v - 0.055) * 17) * fade((local + 0.5) / 0.56);
          const splash = fade((v - 0.67 - 0.19 * feather) / 0.32) * burst;
          const coating = clamp(
            0.11 +
              0.23 * v +
              0.34 * feather +
              0.19 * spray +
              0.36 * splash +
              0.19 * noise(x * 0.6 + clock, v * 3 - clock * 2),
          );
          const at = (row * W + col) * 4;
          const alpha = clamp(curl * 1.18);
          const highlight = clamp(
            thread * (0.38 + 0.4 * pocket) + lip * 0.52 + light * opening * 0.26 + splash * 0.5,
          );
          const wet = alpha * clamp(drape * 0.78 + highlight);
          const prev = buf[at + 3] / 255,
            op = wet + prev * (1 - wet);
          if (op < 0.001) continue;
          const shade = hollow * alpha * (0.36 + 0.6 * pocket);
          const sheen = alpha * highlight;
          for (let k = 0; k < 3; k++) {
            const dark = A.deep[k];
            const sheet = A.cool[k];
            const base = mix(buf[at + k], dark, shade);
            const water = mix(sheet, A.spray[k], coating);
            buf[at + k] = mix(mix(base, water, wet / op), A.spray[k], sheen);
          }
          buf[at + 3] = 255 * op;
        }
      }
      if (local < -0.38) continue;
      const spill = fade((local + 0.32) / 0.51) * breaksHere;
      const after = age - sample(p.eta, U);
      const foamAge = Math.max(0, since);
      const crossing = clamp(foamAge / Math.max(0.75, foamAge - after));
      const line = sample(state.edge, U);
      const toe = mix(shelf(U), line, fade((crossing - 0.57) / 0.43));
      const bore = mix(foot, toe, crossing * (1.22 - 0.22 * crossing));
      const fadeAtSand = 1 - fade((after - 0.45) / 2.95);
      const landed = fade((since + 0.02) / 0.28);
      const strength =
        spill *
        landed *
        life *
        fadeAtSand *
        white *
        (1 - 0.16 * crossing) *
        (0.72 + 0.28 * fade(foamAge / 0.6));
      if (strength < 0.001 && spill * burst < 0.001) continue;
      const disturbance = 1.9 * noise(x * 0.81, clock * 3.7) + 1.03 * fuzz;
      const eddy = disturbance + 3.5 * noise(x * 0.64, clock * 4) + 1.23 * fuzz;
      // The first froth wells up from the foot, rolls back over the
      // crumpling curtain, and is carried shoreward in the same bore.
      const front = bore + landed * ((1 - 0.62 * crossing) * eddy + burst * 2.21);
      const spread = fade(
        (since + 0.02 - 0.51 * pocket + disturbance * 0.051) / (0.85 + 0.19 * pocket),
      );
      const riseBack = (0.2 - 0.13 * pocket) * burst + 0.85 * spread;
      const edge = mix(foot, top, riseBack) + riseBack * (2.15 * disturbance - 1.9 * burst);
      const tail = Math.min(
        front - 1,
        mix(edge, front - 11 - 8 * noise(x * 0.2, clock * 3), fade((foamAge - 0.45) / 3.5)),
      );
      const thickness = Math.max(2, front - tail);
      const from = Math.max(0, Math.floor((tail - 8 - origin) * scale)),
        to = Math.min(H, Math.ceil((front + 10 - origin) * scale));
      for (let row = from; row < to; row++) {
        const y = origin + (row + 0.5) / scale,
          depth = y - tail;
        const V = depth / thickness;
        const advect = y - 0.74 * front - 0.26 * tail - clock * 3.1;
        const n = noise(x * 1.55 + 3 * period - 4 * V, advect * 3.65 + 12 * index);
        const r = noise(x * 5.65 + 3 * n, advect * 10.3 + 5 * wobble - 6 * clock);
        const backEdge = depth + 2 * n + 1.3 * r;
        const bottom = front - y + 2 * n + 1.6 * r;
        const fill = fade((backEdge + 2) * 0.37) * fade((bottom + 2) * 0.39);
        const aerated = clamp(0.47 + 0.7 * n + 0.38 * r - 0.17 * V);
        const lace = fade(1 - abs(0.32 + n + 0.35 * r) * 3.65);
        const cap = exp(-abs(bottom) * 0.36);
        const bright = clamp(
          0.49 +
            0.39 * aerated +
            0.36 * lace -
            0.2 * V +
            0.18 * exp(-abs(backEdge) * 0.55) +
            0.21 * r +
            0.3 * cap,
        );
        const mist = fade((backEdge + 6) * 0.19) * fade(1 - backEdge * 0.28) * 0.33;
        const trace = fade(1 - abs(bottom + 2.9 + n * 3.2 + r) * 0.62) * 0.5;
        const shadow = fade(-bottom * 0.62) * fade((bottom + 7) * 0.18) * (1 - landed) * 0.31;
        const alpha = clamp(
          strength * (fill * (0.46 + 0.43 * aerated + 0.16 * lace + 0.14 * cap) + mist + trace),
        );
        const at = (row * W + col) * 4;
        const prev = buf[at + 3] / 255,
          shade = shadow * strength * prev;
        const op = alpha + prev * (1 - alpha);
        if (op < 0.001) continue;
        const f = alpha / op;
        for (let k = 0; k < 3; k++) {
          const pigment = mix(A.cool[k], A.spray[k], bright);
          buf[at + k] = mix(buf[at + k] * (1 - shade), pigment, f);
        }
        buf[at + 3] = 255 * op;
      }
      if (spill > 0.05 && burst > 0.01) {
        const alpha = spill * burst * 0.43;
        const dy = (0.5 + 0.5 * sin(x * 15.71 + clock * 2)) * 5.2 * (1 + 0.48 * wobble);
        const row = Math.floor((tail - dy - origin) * scale);
        if (row >= 0 && row < H && noise(col * 87.75, index * 11.22) > -0.15) {
          const at = (row * W + col) * 4;
          const op = alpha + (buf[at + 3] / 255) * (1 - alpha);
          buf[at] = mix(buf[at], 249, alpha / op);
          buf[at + 1] = mix(buf[at + 1], 250, alpha / op);
          buf[at + 2] = mix(buf[at + 2], 235, alpha / op);
          buf[at + 3] = 255 * op;
        }
      }
    }
  }
  function beach(c, w, t, s, v) {
    if (
      !v.ocean ||
      v.ocean.width !== v.stage.width ||
      v.ocean.height !== v.stage.height ||
      !v.back
    ) {
      v.ocean = buffer();
      v.ocean.width = v.stage.width;
      v.ocean.height = v.stage.height;
      v.water = v.ocean.getContext("2d", { alpha: false, willReadFrequently: true });
      v.water.setTransform(v.stage.height / 300, 0, 0, v.stage.height / 300, 0, 0);
      v.lastOcean = -1;
    }
    if (t - v.lastOcean > 0.086 || t < v.lastOcean) {
      ocean(v.water, w, t, v);
      v.lastOcean = t;
    }
    c.drawImage(v.ocean, 0, 0, w, 300);
    const clock = t - 2.65,
      group = Math.floor(clock / 44),
      waves = [];
    for (const key of memory.keys()) if (Math.abs(key - group * 5) > 12) memory.delete(key);
    for (let n = group * 5 - 5; n < group * 5 + 10; n++) {
      const p = getWave(n, s / 0.65);
      if (clock - p.onset >= -19 && clock - p.onset <= 31) waves.push(p);
    }
    const state = wetFront(waves, clock, w),
      scale = startLayer(c, w);
    for (let k = waves.length - 1; k >= 0; k--) {
      const p = waves[k],
        age = clock - p.onset;
      if (age <= -19 || age > 10.8) continue;
      drawSwell(scale, clock, age, p, state, v.palette);
    }
    surface.putImageData(raster, 0, 0);
    c.drawImage(scene, 0, 62, scene.width / scale, scene.height / scale);
    return state;
  }
  // The two wave phases depend only on x+y and x-y. Use angle addition
  // to build the print screen without evaluating trig at every subpixel.
  function plate(w, h, pitch, top) {
    const count = w * h,
      raw = new Uint16Array(count),
      hist = new Uint32Array(4096);
    const n = w + h;
    const sx = new Float64Array(n),
      cx = new Float64Array(n),
      sy = new Float64Array(n),
      cy = new Float64Array(n);
    const us = new Float64Array(n),
      uc = new Float64Array(n),
      vs = new Float64Array(n),
      vc = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const sum = (k + 1 - top) / pitch,
        diff = (k - h + top) / pitch;
      const u = tau * sum * Math.SQRT1_2,
        du = tau * 0.49 * sin(-0.2 * diff);
      const v = tau * diff * Math.SQRT1_2,
        dv = tau * 0.54 * sin(0.18 * sum);
      sx[k] = sin(u);
      cx[k] = cos(u);
      sy[k] = sin(v);
      cy[k] = cos(v);
      us[k] = sin(du);
      uc[k] = cos(du);
      vs[k] = sin(dv);
      vc[k] = cos(dv);
    }
    let k = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = x + y,
          b = x - y + h;
        const grid =
          0.77 - 0.27 * (cx[a] * uc[b] - sx[a] * us[b]) - 0.105 * (cy[b] * vc[a] - sy[b] * vs[a]);
        const r = (grid * 2780) | 0;
        raw[k++] = r;
        if (y >= top) hist[r]++;
      }
    }
    const rank = new Uint8Array(hist.length);
    for (let j = 0, s = 0; j < hist.length; j++) {
      rank[j] = Math.round((255 * (s + 0.5 * hist[j])) / (w * (h - top)));
      s += hist[j];
    }
    const out = new Uint8Array(count);
    for (let j = 0; j < count; j++) out[j] = rank[raw[j]];
    return out;
  }
  // At very fine pitches the pattern can approach the screen's pixel grid.
  // Integrate four subpixel thresholds rather than sampling only the center.
  function makeScreen(v, pitch) {
    const w = v.w,
      h = v.h + 2 * extraSky;
    const scale = 2;
    const full = plate(w * scale, h * scale, pitch * scale, 2 * extraSky * scale);
    const lookup = new Uint8Array(511);
    for (let j = 0; j < 511; j++)
      lookup[j] = Math.round(255 * clamp(0.5 + ((j - 255) * (pitch * scale)) / 526));
    v.level = lookup;

    {
      const mask = (v.screen = new Uint8Array(w * h * 4));
      for (let y = 0, k = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const q = (y * 2 * w + x) * 2;
          mask[k++] = full[q];
          mask[k++] = full[q + 1];
          mask[k++] = full[q + 2 * w];
          mask[k++] = full[q + 2 * w + 1];
        }
    }
    const colors = (v.colors = new Uint32Array(256)),
      rgba = new Uint8ClampedArray(colors.buffer);
    const paper = rgb(surfaceColor);
    for (let j = 0; j < 256; j++) {
      const a = j / 255;
      rgba[4 * j] = mix(paper[0], 39, a);
      rgba[4 * j + 1] = mix(paper[1], 41, a);
      rgba[4 * j + 2] = mix(paper[2], 48, a);
      rgba[4 * j + 3] = 255;
    }
    v.print = v.ctx.createImageData(w, h);
    v.buf = new Uint32Array(v.print.data.buffer);
    v.gray = new Uint8Array((w * h) / 4);
  }
  function sampleLight(c, gray, start, rows, offset) {
    const px = c.getImageData(0, start, width, rows).data;
    let k = offset * width;
    for (let p = 0; p < px.length; k++, p += 4)
      gray[k] = (54 * px[p] + 183 * px[p + 1] + 19 * px[p + 2]) >> 8;
  }
  // Light is sampled once per CSS pixel. Print four separate ink values
  // per sample so the 2 px Dot Wave stays crisp on high-density displays.
  function halftone(v) {
    const { w, h } = v;

    const pitch = 4;
    const W = w >> 1,
      H = h >> 1;
    const key = w + ":" + h + ":" + extraSky;
    const fresh = v.key !== key;
    if (fresh) {
      makeScreen(v, pitch);
      v.key = key;
      v.printed = false;
      v.density = new Uint8Array(W * (H + extraSky));
      if (extraSky) sampleLight(v.back.getContext("2d"), v.gray, 0, extraSky, 0);
    }
    // Only the swell band changes. Sky and paper are already printed.
    const y0 = v.printed ? Math.floor(H * 0.2) : -extraSky,
      y1 = v.printed ? Math.ceil(H * 0.92) : H;
    const start = Math.max(0, y0 - 2),
      end = Math.min(H, y1 + 2);
    const { buf, gray, density, colors, screen: mask, level } = v;
    sampleLight(v.paint, gray, start, end - start, start + extraSky);
    const jump = 2 * W;
    for (let y = y0; y < y1; y++) {
      const row = y + extraSky;
      const up = row < 2 ? 0 : jump,
        down = y >= H - 2 ? 0 : jump;
      let k = row * W;
      for (let x = 0; x < W; x++, k++) {
        const L = gray[k],
          around =
            gray[k - up] + gray[k + down] + gray[x < 2 ? k : k - 2] + gray[x >= W - 2 ? k : k + 2];
        const ink = (312.75 - 2.043 * L + 0.1895 * around) | 0;
        const shade = Math.max(0, Math.min(255, ink));
        if (v.printed && density[k] === shade) continue;
        density[k] = shade;
        const pos = ((y + extraSky) * w + x) * 2;
        const a = 255 + shade;
        for (let j = 0; j < 4; j++) {
          const dst = pos + (j & 1) + (j > 1 ? w : 0),
            q = dst << 2;
          let cov =
            (level[a - mask[q]] +
              level[a - mask[q + 1]] +
              level[a - mask[q + 2]] +
              level[a - mask[q + 3]] +
              2) >>
            2;
          if (shade < 18) cov = ((cov * shade) / 18) | 0;
          buf[dst] = colors[cov];
        }
      }
    }
    v.ctx.putImageData(v.print, 0, 0, 0, 2 * (y0 + extraSky), w, 2 * (y1 - y0));
    v.printed = true;
  }
  // In the distance the wrist, outer wing and tucked body each subtend
  // just a few samples. Keep the bend at the wrist during each glide.
  function seabird(c, x, y, span, dir, t, bank, phase) {
    const b = t + phase,
      cycle = b - 4.9 * Math.floor(b / 4.9);
    const flap = fade(cycle / 0.34) * fade((1.66 - cycle) / 0.42);
    const angle = tau * (2.03 * b + 0.038 * sin(b * 1.5));
    const arm = flap * sin(angle),
      tip = flap * sin(angle - 0.72);
    const up = 0.32 + 0.47 * arm,
      feather = 0.14 + 0.76 * tip;
    c.save();
    c.translate(x, y + span * 0.036 * arm);
    c.rotate(dir * bank);
    c.scale(dir * span * 0.5, span * 0.5);
    c.fillStyle = "#161a22";
    for (const side of [-1, 1]) {
      const tipX = side * (1 - 0.15 * tip * tip) - 0.075;
      const elbow = side * 0.46;
      const tipY = -feather + side * 0.036;
      c.beginPath();
      c.moveTo(-0.13, -0.1);
      c.quadraticCurveTo(elbow, -up - 0.15, tipX, tipY);
      c.quadraticCurveTo(elbow, -up + 0.2, 0.02, 0.13);
      c.closePath();
      c.fill();
    }
    c.beginPath();
    c.moveTo(-0.38, 0.06);
    c.quadraticCurveTo(-0.05, -0.16, 0.22, -0.118);
    c.lineTo(0.54, 0.006);
    c.lineTo(0.22, 0.018);
    c.quadraticCurveTo(0.095, 0.2, -0.38, 0.06);
    c.fill();
    c.restore();
  }
  function flyover(v, time) {
    const c = v.air,
      w = v.w * 0.5,
      h = v.h * 0.5;
    const focal = Math.max(460, 0.89 * w),
      horizon = (h * 68) / 300;
    const unitScale = 3.15 + 0.69 * clamp((w - 340) / 570);
    // Start, flock size, direction, initial distance factor, offshore speed, altitude.
    const passes = [
      [0.38, 4, 1, 1, 5.7, 9.15],
      [37, 2, -1, 1.09, 4.2, 8.5],
      [75, 5, -1, 1.12, 6.6, 9.4],
      [117, 1, 1, 1.01, 3.9, 8.1],
      [151, 3, -1, 1.04, 5.3, 9.05],
    ];
    const clock = time % 192;
    c.save();
    c.setTransform(v.w / w, 0, 0, v.h / h, 0, 0);
    for (const [start, count, dir, range, speed, alt] of passes) {
      const t = clock - start;
      if (t < 0 || t > 36) continue;
      const z0 = (focal * range) / unitScale;
      const transit = Math.min(31, 10 + w / 47);
      const across = (((w + 20) / unitScale) * range) / transit;
      for (let j = count - 1; j >= 0; j--) {
        const gap = [0, 4.2, 8.95, 14.7, 18.6][j];
        const a = t - gap / across;
        const offset = [0, 3.45, -2.5, -5.9, 2.4][j];
        // The flock banks out to sea. The projection naturally slows horizontal
        // travel, closes up the formation and pulls altitude toward the horizon.
        const turn = fade((a / transit - 0.29) / 0.57);
        const z = z0 + speed * (a + 0.23 * turn * a) + offset;
        const projection = focal / z;
        const X = (-(w * 0.5 + 10) * range) / unitScale + across * a * (1 - 0.19 * turn);
        const x = w * 0.5 + dir * X * projection;
        if (x < -10 || x > w + 10) continue;
        const climb =
          0.56 * sin(0.72 * a + start) + 0.23 * sin(1.37 * a + j * 0.19) + 0.35 * sin(a * 0.33);
        const height = alt + climb + offset * 0.145 - 0.63 * turn;
        const y = horizon + (6.2 - height) * projection;
        const bank = 0.145 * sin(0.8 * a + j * 0.17) + 0.21 * sin(turn * Math.PI);
        const span = projection * 2.1 * (0.97 + 0.05 * cos(j * 3) + 0.09 * turn);
        c.globalAlpha =
          0.96 * exp(-0.43 * Math.max(0, z / z0 - 1)) * (1 - fade((a / transit - 0.69) / 0.28));
        if (c.globalAlpha > 0.01)
          seabird(c, x, y, span, dir, t, bank, start * 0.18 - gap * 0.052 + j * 0.055);
      }
    }
    c.restore();
  }
  function render(v) {
    const { canvas, stage, paint: c } = v;
    const cw = width,
      ch = height;
    if (cw * 2 !== v.w || ch * 2 !== v.h || canvas.height !== 2 * (ch + extraSky)) {
      stage.width = cw;
      stage.height = ch;
      v.back = null;
      canvas.width = v.w = 2 * cw;
      v.h = 2 * ch;
      canvas.height = v.h + 2 * extraSky;
      v.sky.width = 2 * cw;
      v.sky.height = Math.ceil(0.59 * ch);
      v.pattern = paper(c);
      v.printed = false;
    }
    const w = (300 * cw) / ch;
    c.setTransform(ch / 300, 0, 0, ch / 300, 0, 0);
    c.lineJoin = "round";
    const state = beach(c, w, elapsed, options.strength / 100, v);
    {
      c.resetTransform();
      c.globalAlpha = v.palette.grain;
      c.fillStyle = v.pattern;
      c.fillRect(0, 0, cw, ch);
      c.globalAlpha = 1;
    }
    c.setTransform(ch / 300, 0, 0, ch / 300, 0, 0);
    shoreline(c, w, elapsed - 2.65, state, v.palette);
    halftone(v);
  }
  function birds(v) {
    v.air.clearRect(0, 0, v.sky.width, v.sky.height);
    flyover(v, skyClock);
  }
  const view = {
    canvas,
    sky: skyLayer,
    stage,
    palette,
    ctx: canvas.getContext("2d", { alpha: true }),
    air: skyLayer.getContext("2d"),
    paint: stage.getContext("2d", { alpha: false, willReadFrequently: true }),
    visible: false,
    w: 0,
    h: 0,
  };
  let ready = false;
  function update() {
    render(view);
    birds(view);
    if (!ready) {
      ready = true;
      showScene(true);
    }
  }
  function run(now) {
    frame = 0;
    if (still || !view.visible) return;
    const dt = previous ? Math.min(0.25, (now - previous) / 1000) : 0;
    previous = now;
    elapsed += (dt * 8.5) / options.period;
    skyClock += dt;
    update();
    frame = requestAnimationFrame(run);
  }

  canvas.addEventListener("contextlost", () => {
    cancelAnimationFrame(frame);
    frame = previous = 0;
    ready = view.printed = false;
    showScene(false);
  });
  canvas.addEventListener("contextrestored", () => {
    if (!view.visible) return;
    if (still) update();
    else if (!frame) frame = requestAnimationFrame(run);
  });

  return function resizeOrResume(state) {
    const changed = state.width !== width || state.height !== height || state.extraSky !== extraSky;
    width = state.width;
    height = state.height;
    extraSky = state.extraSky;
    view.visible = state.visible && width > 0 && height > 0;
    still = state.still;
    if (!view.visible || still) {
      if (frame) cancelAnimationFrame(frame);
      previous = frame = 0;
      if (view.visible && (changed || !ready)) {
        if (!view.w) {
          skyClock = 6.5;
          elapsed = 13.9;
        }
        update();
      }
    } else if (!frame) {
      frame = requestAnimationFrame(run);
    }
  };
}

// Receive only the drawing surfaces and viewport settings from the page.
if (typeof document === "undefined") {
  self.onmessage = ({ data }) => {
    const render = createCoast(data.surf, data.sky, data.paper, (ready) => self.postMessage({ ready }));
    self.onmessage = (event) => render(event.data);
  };
}
